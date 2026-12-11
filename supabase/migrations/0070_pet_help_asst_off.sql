-- 0070: «Yardım et» (heyvanlar üçün kömək istəkləri), asistanı söndür/yandır, axtarış — sualın əksəriyyəti uyğun gəlməlidir

-- ═══ 1. Asistanı söndürmək (hər kəs öz profilindən) ═══
alter table profiles add column if not exists asst_off boolean not null default false;
create or replace function public.asst_toggle(p_off boolean) returns void
language sql security definer set search_path = public as $$
  update profiles set asst_off = coalesce(p_off, false), asst_morning = case when p_off then false else asst_morning end where id = auth.uid();
$$;
grant execute on function public.asst_toggle(boolean) to authenticated;

-- ═══ 2. Yardım et ═══
create table if not exists pet_help (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  complex_id int,
  kind text not null default 'other' check (kind in ('food', 'vet', 'shelter', 'foster', 'transport', 'other')),
  title text not null check (length(trim(title)) between 3 and 80),
  body text,
  photo_url text,
  status text not null default 'pending' check (status in ('pending', 'open', 'done', 'rejected')),
  helpers int not null default 0,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists pet_help_status on pet_help(status, created_at desc);
create table if not exists pet_help_helpers (
  help_id bigint not null references pet_help(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  primary key (help_id, user_id)
);
alter table pet_help enable row level security;
alter table pet_help_helpers enable row level security;
drop policy if exists pet_help_read on pet_help;
create policy pet_help_read on pet_help for select using (status in ('open', 'done') or user_id = auth.uid() or public.is_admin());

create or replace function public.pet_help_list() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.ord, x.created_at desc), '[]'::json) from (
    select h.id, h.kind, h.title, h.body, h.photo_url, h.status, h.helpers, h.created_at, h.user_id = auth.uid() mine,
           case h.status when 'pending' then 0 when 'open' then 1 else 2 end ord,
           exists (select 1 from pet_help_helpers x where x.help_id = h.id and x.user_id = auth.uid()) helped,
           json_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url,
                             'building', (select b.name from buildings b where b.id = p.building_id)) owner
      from pet_help h join profiles p on p.id = h.user_id
     where (h.status = 'open' or (h.status = 'done' and h.closed_at > now() - interval '14 days')
            or (h.status = 'pending' and (h.user_id = auth.uid() or public.is_admin())))
     limit 60) x;
$$;
grant execute on function public.pet_help_list() to authenticated;

create or replace function public.pet_help_create(p_kind text, p_title text, p_body text, p_photo text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint; adm boolean := public.is_admin();
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if (select count(*) from pet_help where user_id = auth.uid() and created_at > now() - interval '1 day') >= 3 then raise exception 'Gündə ən çoxu 3 istək'; end if;
  insert into pet_help(user_id, complex_id, kind, title, body, photo_url, status)
  values (auth.uid(), (select complex_id from profiles where id = auth.uid()), coalesce(p_kind, 'other'), trim(p_title), nullif(trim(coalesce(p_body, '')), ''), p_photo,
          case when adm then 'open' else 'pending' end)
  returning id into v;
  if not adm then perform public.notify_admins('Heyvan üçün kömək istəyi', left(trim(p_title), 100), jsonb_build_object('screen', 'pets', 'tab', 'help')); end if;
  return v;
end $$;
grant execute on function public.pet_help_create(text, text, text, text) to authenticated;

create or replace function public.pet_help_join(p_id bigint, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare h pet_help;
begin
  select * into h from pet_help where id = p_id and status = 'open';
  if h.id is null then raise exception 'Bu istək artıq aktiv deyil'; end if;
  if h.user_id = auth.uid() then raise exception 'Öz istəyinizdir'; end if;
  insert into pet_help_helpers(help_id, user_id, note) values (p_id, auth.uid(), nullif(trim(coalesce(p_note, '')), '')) on conflict do nothing;
  if found then
    update pet_help set helpers = helpers + 1 where id = p_id;
    perform public.notify_users(array[h.user_id], 'Kömək etmək istəyən var!',
      coalesce((select full_name from profiles where id = auth.uid()), 'Qonşu') || ' «' || left(h.title, 60) || '» üçün kömək edir',
      jsonb_build_object('screen', 'user', 'id', auth.uid()::text, 'cat', 'pets'));
  end if;
end $$;
grant execute on function public.pet_help_join(bigint, text) to authenticated;

-- sahibi «həll olundu» deyir; admin təsdiqləyir / rədd edir
create or replace function public.pet_help_set(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare h pet_help;
begin
  select * into h from pet_help where id = p_id;
  if h.id is null then raise exception 'Tapılmadı'; end if;
  if p_status = 'done' and (h.user_id = auth.uid() or public.is_admin()) then
    update pet_help set status = 'done', closed_at = now() where id = p_id;
  elsif p_status in ('open', 'rejected') and public.is_admin() then
    update pet_help set status = p_status where id = p_id;
    perform public.notify_users(array[h.user_id], case when p_status = 'open' then 'Kömək istəyiniz yayımlandı' else 'Kömək istəyiniz qəbul edilmədi' end,
      left(h.title, 100), jsonb_build_object('screen', 'pets', 'tab', 'help', 'cat', 'pets'));
  elsif p_status = 'deleted' and (h.user_id = auth.uid() or public.is_admin()) then
    delete from pet_help where id = p_id;
  else
    raise exception 'İcazə yoxdur';
  end if;
end $$;
grant execute on function public.pet_help_set(bigint, text) to authenticated;

-- kimlər kömək edir (yalnız sahibi və admin görür)
create or replace function public.pet_help_people(p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from pet_help where id = p_id and (user_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  return coalesce((select json_agg(json_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'note', x.note, 'at', x.created_at) order by x.created_at)
                     from pet_help_helpers x join profiles p on p.id = x.user_id where x.help_id = p_id), '[]'::json);
end $$;
grant execute on function public.pet_help_people(bigint) to authenticated;

-- ═══ 3. Axtarış: söhbət cümlələrinə təsadüfi nömrə çıxmasın ═══
create or replace function public.ai_smart_search(p_text text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare q text := ' ' || public.ai_norm(p_text) || ' '; qs text; t1 text[]; t2 text[]; v json; top int;
  stop text[] := array['salam', 'menim', 'mene', 'bize', 'bizim', 'lazimdir', 'lazim', 'var', 'yox', 'harada', 'haradadir', 'harda', 'hara',
                       'nece', 'tap', 'goster', 'zehmet', 'olmasa', 'bir', 'ucun', 'ile', 'kim', 'hansi', 'isteyirem', 'istiyirem', 'isdeyirem',
                       'isdeyrem', 'isteyrem', 'edin', 'olan', 'nomre', 'nomresi', 'kimde', 'yazmaq', 'yazim', 'yaz', 'yazin', 'demek', 'deyin',
                       'zeng', 'etmek', 'edim', 'olsun', 'men', 'sen', 'biz', 'siz', 'onu', 'bunu', 'ne', 'nedir', 'kimdir', 'lutfen', 'xahis',
                       'edirem', 'olar', 'mumkun', 'mumkundur', 'bilersiz', 'bilerem', 'bilmirem', 'telefon', 'elaqe', 'saxlamaq', 'admin', 'admine'];
begin
  select array_agg(distinct left(t, greatest(4, length(t) - 2))) into t1
    from unnest(regexp_split_to_array(trim(q), '\s+')) t where length(t) >= 3 and not (t = any(stop));
  select string_agg(distinct public.ai_norm(s.means), ' ') into qs from ai_synonyms s where position(' ' || public.ai_norm(s.word) in q) > 0;
  select array_agg(distinct left(t, greatest(4, length(t) - 2))) into t2
    from unnest(regexp_split_to_array(trim(coalesce(qs, '')), '\s+')) t where length(t) >= 3 and not (t = any(stop));
  t2 := array(select x from unnest(coalesce(t2, '{}')) x where not (x = any(coalesce(t1, '{}'))));
  if t1 is null and coalesce(array_length(t2, 1), 0) = 0 then return '[]'::json; end if;
  t1 := coalesce(t1, '{}');

  create temp table if not exists _ai_hits (type text, id text, title text, sub text, emoji text, pri int, sc int, nm text, m1 int) on commit drop;
  truncate _ai_hits;
  insert into _ai_hits
  select type, id, title, sub, emoji, pri,
         -- addakı / kateqoriyadakı uyğunluq təsvirdəkindən dəyərlidir
         (select count(*) from unnest(t1) k where nm ~ ('\m' || k))::int * 3
       + (select count(*) from unnest(t1) k where hay ~ ('\m' || k) and nm !~ ('\m' || k))::int * 2
       + (select count(*) from unnest(t2) k where hay ~ ('\m' || k))::int, nm,
         (select count(*) from unnest(t1) k where hay ~ ('\m' || k))::int
  from (
    select 'phone'::text type, b.id::text id, b.name title, b.phone sub, '📞'::text emoji, 1 pri,
           public.ai_norm(b.name || ' ' || coalesce(c.name, '') || ' ' || coalesce(sc.name, '')) nm,
           public.ai_norm(b.name || ' ' || coalesce(b.description, '') || ' ' || coalesce(c.name, '') || ' ' || coalesce(sc.name, '')) hay
      from phonebook b left join phonebook_categories c on c.id = b.category_id left join service_categories sc on sc.id = b.service_category_id
     where b.is_active
    union all
    select 'pro', p.user_id::text, coalesce(nullif(p.title, ''), pf.full_name), pf.full_name, '🛠', 2,
           public.ai_norm(coalesce(p.title, '') || ' ' || coalesce((select string_agg(s.name, ' ') from pro_categories pc join service_categories s on s.id = pc.category_id where pc.user_id = p.user_id), '')),
           public.ai_norm(coalesce(p.title, '') || ' ' || coalesce(p.bio, '') || ' ' ||
             coalesce((select string_agg(s.name, ' ') from pro_categories pc join service_categories s on s.id = pc.category_id where pc.user_id = p.user_id), ''))
      from pros p join profiles pf on pf.id = p.user_id where p.status = 'approved'
    union all
    select 'place', x.id::text, x.name, coalesce(x.discount_text, x.address, x.category, ''), '📍', 3,
           public.ai_norm(x.name || ' ' || coalesce(x.category, '')),
           public.ai_norm(x.name || ' ' || coalesce(x.category, '') || ' ' || coalesce(x.description, ''))
      from places x where x.is_active
  ) h;

  select max(sc) into top from _ai_hits;
  -- heç nə tapılmadı → hərf səhvi ola bilər: ad/kateqoriya sözlərinə oxşarlıq (pg_trgm)
  if coalesce(top, 0) = 0 then
    update _ai_hits set sc = 1, m1 = 1 where coalesce(array_length(t1, 1), 0) = 1 and exists (
      select 1 from unnest(t1) k, regexp_split_to_table(nm, '\s+') w
       where length(k) >= 4 and length(w) >= 4 and similarity(k, w) >= 0.45);
    select max(sc) into top from _ai_hits;
  end if;
  if coalesce(top, 0) = 0 then return '[]'::json; end if;

  -- yalnız ən güclü uyğunluqlara yaxın olanlar — təsadüfi adlar çıxmasın
  select coalesce(json_agg(json_build_object('type', z.type, 'id', z.id, 'title', z.title, 'sub', z.sub, 'emoji', z.emoji) order by z.sc desc, z.pri), '[]'::json) into v
  from (select * from _ai_hits where sc >= greatest(1, ceil(top * 0.6))
          -- çox sözlü sualda sözlərin ən azı yarısı uyğun gəlməlidir (yoxsa «necəsən, nə edirsən» kimi söhbətə nömrə çıxır)
          and (coalesce(array_length(t1, 1), 0) <= 1 or m1 * 2 >= array_length(t1, 1) or (m1 >= 1 and sc >= 3))
        order by sc desc, pri limit 5) z;
  return v;
end $$;
grant execute on function public.ai_smart_search(text) to authenticated;

-- ═══ 4. Xatırlatma bildirişində düymələr: «Tamamladım» / «10 dəq sonra» ═══
create or replace function public.reminder_done(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update reminders set "on" = false where id = p_id and user_id = auth.uid() and once_on is not null;
$$;
grant execute on function public.reminder_done(bigint) to authenticated;

create or replace function public.reminder_snooze(p_id bigint, p_min int default 10) returns void
language plpgsql security definer set search_path = public as $$
declare r reminders; t timestamp := (now() at time zone 'Asia/Baku') + make_interval(mins => greatest(5, least(coalesce(p_min, 10), 180)));
begin
  select * into r from reminders where id = p_id and user_id = auth.uid();
  if r.id is null then return; end if;
  insert into reminders(user_id, pet_id, care, title, emoji, h, m, days, once_on, "on")
  values (r.user_id, r.pet_id, r.care, r.title, r.emoji, extract(hour from t)::int, extract(minute from t)::int, '{}', t::date, true);
end $$;
grant execute on function public.reminder_snooze(bigint, int) to authenticated;

-- xatırlatma pushuna id və düymə kateqoriyası
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.reminders_tick()'::regprocedure) into d;
  if position('''rid''' in d) = 0 then
    n := replace(d, 'jsonb_build_object(''screen'', ''reminders'', ''cat'', ''reminder'')', 'jsonb_build_object(''screen'', ''reminders'', ''cat'', ''reminder'', ''rid'', r.id, ''act'', ''rem'')');
    if n = d then raise exception 'reminders_tick: lövbər tapılmadı'; end if;
    execute n;
  end if;
  select pg_get_functiondef('public.push_notification()'::regprocedure) into d;
  if position('''rem''' in d) = 0 then
    n := replace(d, 'case when v_cat = ''hall'' then jsonb_build_object(''categoryId'', ''hall'') else ''{}''::jsonb end',
                    'case when v_cat = ''hall'' then jsonb_build_object(''categoryId'', ''hall'') when new.data->>''act'' = ''rem'' then jsonb_build_object(''categoryId'', ''rem'') else ''{}''::jsonb end');
    if n = d then raise exception 'push_notification: lövbər tapılmadı'; end if;
    execute n;
  end if;
end $$;
