-- v1.26: Balaca sakinlər (ev heyvanları) · itən/tapılan heyvan elanı (admin təsdiqi) · tanışlıq turu

-- ═════════ Modul və bildiriş kateqoriyası ═════════
create or replace function public.module_keys() returns text[]
language sql immutable as $$
  select array['orders', 'delivery', 'voice', 'services', 'rides', 'community', 'ask', 'polls', 'discounts', 'bonus', 'assistant', 'map', 'phonebook', 'ann', 'events', 'pets']::text[];
$$;

create or replace function public.notif_cat(p_data jsonb) returns text
language sql immutable as $$
  select coalesce(p_data->>'cat', case p_data->>'screen'
    when 'elanlar' then 'elan' when 'announcement' then 'elan'
    when 'problem' then 'problem' when 'problems' then 'problem' when 'incident' then 'problem'
    when 'services' then 'service' when 'request' then 'service' when 'review' then 'service' when 'pro' then 'service'
    when 'chat' then 'message'
    when 'post' then 'community' when 'community' then 'community'
    when 'poll' then 'poll'
    when 'bq' then 'building' when 'contacts' then 'contact'
    when 'place' then 'partner' when 'points' then 'bonus' when 'partner' then 'system'
    when 'pet' then 'pets' when 'pets' then 'pets' when 'pet_alert' then 'pets'
    else 'system' end);
$$;

-- ═════════ Balaca sakinlər ═════════
create table if not exists pets (
  id          bigserial primary key,
  owner_id    uuid not null references profiles(id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 30),
  species     text not null default 'dog' check (species in ('dog', 'cat', 'bird', 'fish', 'rabbit', 'turtle', 'hamster', 'other')),
  breed       text,
  sex         text check (sex in ('m', 'f')),
  born        date,
  color       text,
  traits      text[] not null default '{}',
  story       text,
  marks       text,
  photos      text[] not null default '{}',
  chip        text,
  vaccine_at  date,
  building_id int,
  complex_id  int,
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists pets_owner_idx on pets(owner_id);
create index if not exists pets_species_idx on pets(species) where not hidden;

create table if not exists pet_likes (
  pet_id  bigint not null references pets(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (pet_id, user_id)
);

-- itən (lost) və ya sahibsiz tapılan (found) heyvan elanı — sakin verir, admin təsdiqləyir
create table if not exists pet_alerts (
  id           bigserial primary key,
  kind         text not null default 'lost' check (kind in ('lost', 'found')),
  pet_id       bigint references pets(id) on delete set null,
  created_by   uuid references profiles(id) on delete set null,
  name         text,
  species      text not null default 'dog',
  breed        text,
  color        text,
  marks        text,
  photos       text[] not null default '{}',
  body         text,
  seen_at      timestamptz,
  place_name   text,
  lat          double precision,
  lng          double precision,
  reward       numeric(8,2),
  show_phone   boolean not null default false,
  status       text not null default 'pending' check (status in ('pending', 'active', 'resolved', 'rejected', 'closed')),
  admin_note   text,
  approved_by  uuid,
  approved_at  timestamptz,
  resolved_at  timestamptz,
  finder_id    uuid references profiles(id) on delete set null,
  building_id  int,
  complex_id   int,
  created_at   timestamptz not null default now()
);
create index if not exists pet_alerts_status_idx on pet_alerts(status, created_at desc);

create table if not exists pet_sightings (
  id        bigserial primary key,
  alert_id  bigint not null references pet_alerts(id) on delete cascade,
  user_id   uuid references profiles(id) on delete set null,
  body      text,
  photo_url text,
  lat       double precision,
  lng       double precision,
  at        timestamptz not null default now()
);
create index if not exists pet_sightings_alert_idx on pet_sightings(alert_id, at desc);

alter table pets enable row level security;
alter table pet_likes enable row level security;
alter table pet_alerts enable row level security;
alter table pet_sightings enable row level security;
-- oxumaq yalnız RPC ilə (çip və peyvənd məlumatı gizli qalsın)
drop policy if exists pets_own on pets;
create policy pets_own on pets for select using (owner_id = auth.uid() or public.is_admin());
drop policy if exists pet_alerts_read on pet_alerts;
create policy pet_alerts_read on pet_alerts for select using (status in ('active', 'resolved') or created_by = auth.uid() or public.is_admin());

-- şəkillər silinəndə/dəyişəndə fayllar zibilə
do $$
declare t record;
begin
  for t in select * from (values ('pets', 'photos'), ('pet_alerts', 'photos'), ('pet_sightings', 'photo_url')) v(tbl, cols) loop
    execute format('drop trigger if exists trash_files on %I', t.tbl);
    execute format('create trigger trash_files after delete or update on %I for each row execute function public.trg_trash_files(%s)',
                   t.tbl, (select string_agg(quote_literal(c), ',') from unnest(string_to_array(t.cols, ',')) c));
  end loop;
end $$;

create or replace function public.pet_owner_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'verified', coalesce(p.verified, false),
                            'building', (select b.name from buildings b where b.id = p.building_id))
    from profiles p where p.id = p_user;
$$;

create or replace function public.pet_json(p pets, p_full boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'species', p.species, 'breed', p.breed, 'sex', p.sex, 'born', p.born, 'color', p.color,
    'traits', p.traits, 'story', p.story, 'marks', p.marks, 'photos', p.photos, 'hidden', p.hidden, 'created_at', p.created_at,
    'building', (select b.name from buildings b where b.id = p.building_id),
    'owner', public.pet_owner_json(p.owner_id),
    'mine', p.owner_id = auth.uid(),
    'likes', (select count(*) from pet_likes l where l.pet_id = p.id),
    'liked', exists (select 1 from pet_likes l where l.pet_id = p.id and l.user_id = auth.uid()),
    'alert', (select a.id from pet_alerts a where a.pet_id = p.id and a.status in ('pending', 'active') order by a.id desc limit 1))
  || case when p_full and (p.owner_id = auth.uid() or coalesce(public.is_admin(), false))
          then jsonb_build_object('chip', p.chip, 'vaccine_at', p.vaccine_at) else '{}'::jsonb end;
$$;

create or replace function public.pet_alert_json(a pet_alerts, p_full boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'kind', a.kind, 'pet_id', a.pet_id, 'name', a.name, 'species', a.species, 'breed', a.breed, 'color', a.color,
    'marks', a.marks, 'photos', a.photos, 'body', a.body, 'seen_at', a.seen_at, 'place_name', a.place_name, 'lat', a.lat, 'lng', a.lng,
    'reward', a.reward, 'status', a.status, 'admin_note', case when a.created_by = auth.uid() or coalesce(public.is_admin(), false) then a.admin_note end,
    'created_at', a.created_at, 'resolved_at', a.resolved_at,
    'building', (select b.name from buildings b where b.id = a.building_id),
    'owner', public.pet_owner_json(a.created_by),
    'mine', a.created_by = auth.uid(),
    'phone', case when a.show_phone and a.status = 'active' then (select phone from profiles where id = a.created_by) end,
    'sightings', (select count(*) from pet_sightings s where s.alert_id = a.id),
    'finder', case when a.finder_id is not null then public.pet_owner_json(a.finder_id) end)
  || case when p_full then jsonb_build_object('sightings_list', coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'body', s.body, 'photo', s.photo_url, 'lat', s.lat, 'lng', s.lng, 'at', s.at,
                                            'user', public.pet_owner_json(s.user_id)) order by s.at desc)
          from pet_sightings s where s.alert_id = a.id), '[]'::jsonb)) else '{}'::jsonb end;
$$;

-- qalereya: növə və binaya görə; yuxarıda aktiv itən/tapılanlar
create or replace function public.pets_list(p_species text default null, p_building int default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_cx int := (select complex_id from profiles where id = auth.uid());
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  return json_build_object(
    'pets', coalesce((select json_agg(public.pet_json(p) order by p.created_at desc) from (
        select * from pets p where not p.hidden and (v_cx is null or p.complex_id is null or p.complex_id = v_cx)
           and (p_species is null or p.species = p_species) and (p_building is null or p.building_id = p_building)
         order by p.created_at desc limit 300) p), '[]'::json),
    'counts', coalesce((select json_object_agg(species, n) from (select species, count(*) n from pets p
         where not p.hidden and (v_cx is null or p.complex_id is null or p.complex_id = v_cx) group by species) x), '{}'::json),
    'alerts', coalesce((select json_agg(public.pet_alert_json(a) order by a.created_at desc) from pet_alerts a
         where a.status = 'active' and (v_cx is null or a.complex_id is null or a.complex_id = v_cx)), '[]'::json),
    'star', (select public.pet_json(p) from pets p join (select pet_id, count(*) n from pet_likes
               where at > date_trunc('month', now()) group by pet_id) l on l.pet_id = p.id
              where not p.hidden order by l.n desc, p.id limit 1));
end $$;
grant execute on function public.pets_list(text, int) to authenticated;

-- ana səhifə: yalnız aktiv elanlar (yüngül)
create or replace function public.pets_home() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.pet_alert_json(a) order by a.created_at desc), '[]'::json) from (
    select * from pet_alerts a where a.status = 'active' and public.module_on('pets')
       and (a.complex_id is null or a.complex_id = (select complex_id from profiles where id = auth.uid())
            or (select complex_id from profiles where id = auth.uid()) is null)
     order by a.created_at desc limit 3) a;
$$;
grant execute on function public.pets_home() to authenticated;

create or replace function public.pets_mine(p_user uuid default null) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.pet_json(p, true) order by p.created_at), '[]'::json)
    from pets p where p.owner_id = coalesce(p_user, auth.uid()) and (not p.hidden or p.owner_id = auth.uid() or coalesce(public.is_admin(), false));
$$;
grant execute on function public.pets_mine(uuid) to authenticated;

create or replace function public.pet_get(p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare p pets;
begin
  select * into p from pets where id = p_id;
  if p.id is null or (p.hidden and p.owner_id is distinct from auth.uid() and not public.is_admin()) then raise exception 'Tapılmadı'; end if;
  return public.pet_json(p, true);
end $$;
grant execute on function public.pet_get(bigint) to authenticated;

create or replace function public.pet_save(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint; v_photos text[]; v_traits text[]; v_name text := left(trim(coalesce(p ->> 'name', '')), 30);
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if not public.module_on('pets') and not public.is_admin() then raise exception 'Bu bölmə hazırda bağlıdır'; end if;
  if length(v_name) < 1 then raise exception 'Adını yazın'; end if;
  v_photos := array(select x from jsonb_array_elements_text(coalesce(p -> 'photos', '[]')) x limit 4);
  v_traits := array(select left(x, 24) from jsonb_array_elements_text(coalesce(p -> 'traits', '[]')) x limit 6);
  if coalesce(array_length(v_photos, 1), 0) = 0 then raise exception 'Ən azı bir şəkil əlavə edin'; end if;
  if p_id is null then
    if (select count(*) from pets where owner_id = me.id) >= 12 then raise exception 'Ən çoxu 12 heyvan'; end if;
    insert into pets(owner_id, name, species, breed, sex, born, color, traits, story, marks, photos, chip, vaccine_at, building_id, complex_id)
    values (me.id, v_name, coalesce(nullif(p ->> 'species', ''), 'other'), left(nullif(trim(p ->> 'breed'), ''), 40), nullif(p ->> 'sex', ''),
            nullif(p ->> 'born', '')::date, left(nullif(trim(p ->> 'color'), ''), 30), v_traits, left(nullif(trim(p ->> 'story'), ''), 1000),
            left(nullif(trim(p ->> 'marks'), ''), 200), v_photos, left(nullif(trim(p ->> 'chip'), ''), 40), nullif(p ->> 'vaccine_at', '')::date,
            me.building_id, me.complex_id)
    returning id into v_id;
    -- binadakı qonşulara kiçik bildiriş (istəməyən «Balaca sakinlər» bildirişini söndürə bilər)
    if me.building_id is not null then
      perform public.notify_users(array(select id from profiles where status = 'active' and building_id = me.building_id and id <> me.id),
        '🐾 Binanızda yeni balaca sakin: ' || v_name,
        coalesce(public.first_name_of(me.id), 'Qonşunuz') || ' ' || case p ->> 'species' when 'dog' then 'itini' when 'cat' then 'pişiyini'
          when 'bird' then 'quşunu' else 'balaca dostunu' end || ' tanış etdi',
        jsonb_build_object('screen', 'pet', 'id', v_id, 'image', v_photos[1]));
    end if;
    return v_id;
  end if;
  if not exists (select 1 from pets where id = p_id and (owner_id = me.id or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  update pets set name = v_name, species = coalesce(nullif(p ->> 'species', ''), species), breed = left(nullif(trim(p ->> 'breed'), ''), 40),
         sex = nullif(p ->> 'sex', ''), born = nullif(p ->> 'born', '')::date, color = left(nullif(trim(p ->> 'color'), ''), 30), traits = v_traits,
         story = left(nullif(trim(p ->> 'story'), ''), 1000), marks = left(nullif(trim(p ->> 'marks'), ''), 200), photos = v_photos,
         chip = left(nullif(trim(p ->> 'chip'), ''), 40), vaccine_at = nullif(p ->> 'vaccine_at', '')::date,
         hidden = coalesce((p ->> 'hidden')::boolean, hidden), updated_at = now()
   where id = p_id;
  return p_id;
end $$;
grant execute on function public.pet_save(bigint, jsonb) to authenticated;

create or replace function public.pet_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pets where id = p_id and (owner_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  update pet_alerts set status = 'closed' where pet_id = p_id and status in ('pending', 'active');
  delete from pets where id = p_id;
  if public.is_admin() then insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'pet_delete', p_id::text, '{}'::jsonb); end if;
end $$;
grant execute on function public.pet_delete(bigint) to authenticated;

create or replace function public.pet_like(p_id bigint, p_on boolean) returns int
language plpgsql security definer set search_path = public as $$
declare o uuid; n int;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if p_on then
    insert into pet_likes(pet_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
    get diagnostics n = row_count;
    select owner_id into o from pets where id = p_id;
    -- sahibinə: ilk bəyənmə və hər 10-cu bəyənmə (bezdirməsin)
    if n > 0 and o is distinct from auth.uid() and (select count(*) from pet_likes where pet_id = p_id) in (1, 10, 25, 50, 100) then
      perform public.notify_users(array[o], '❤️ ' || (select name from pets where id = p_id) || ' qonşulara xoş gəlir',
        (select count(*) from pet_likes where pet_id = p_id) || ' qonşu bəyəndi', jsonb_build_object('screen', 'pet', 'id', p_id));
    end if;
  else
    delete from pet_likes where pet_id = p_id and user_id = auth.uid();
  end if;
  return (select count(*) from pet_likes where pet_id = p_id);
end $$;
grant execute on function public.pet_like(bigint, boolean) to authenticated;

-- ═════════ İtən / tapılan heyvan elanı ═════════
create or replace function public.pet_alert_broadcast(a pet_alerts) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_users(array(select id from profiles where status = 'active' and id is distinct from a.created_by
                                      and (a.complex_id is null or complex_id is null or complex_id = a.complex_id)),
    case a.kind when 'lost' then '🚨 MİDA-nın balaca sakini itib: ' || coalesce(a.name, 'heyvan')
                else '🐾 Sahibsiz heyvan tapılıb — sahibi kimdir?' end,
    concat_ws(' · ', nullif(concat_ws(', ', a.breed, a.color), ''), a.place_name,
              case when a.seen_at is not null then to_char(a.seen_at at time zone 'Asia/Baku', 'DD.MM HH24:MI') end,
              case when coalesce(a.reward, 0) > 0 then 'mükafat ' || a.reward::int || ' ₼' end),
    jsonb_build_object('screen', 'pet_alert', 'id', a.id, 'image', a.photos[1]));
end $$;

create or replace function public.pet_alert_save(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; pt pets; v_id bigint; v_photos text[]; v_kind text := coalesce(nullif(p ->> 'kind', ''), 'lost'); a pet_alerts;
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if not public.module_on('pets') and not public.is_admin() then raise exception 'Bu bölmə hazırda bağlıdır'; end if;
  if v_kind not in ('lost', 'found') then raise exception 'Yanlış növ'; end if;
  if nullif(p ->> 'pet_id', '') is not null then
    select * into pt from pets where id = (p ->> 'pet_id')::bigint;
    if pt.id is null or (pt.owner_id <> me.id and not public.is_admin()) then raise exception 'Heyvan tapılmadı'; end if;
    if exists (select 1 from pet_alerts where pet_id = pt.id and status in ('pending', 'active')) then raise exception 'Bu heyvan üçün elan artıq var'; end if;
  end if;
  v_photos := array(select x from jsonb_array_elements_text(coalesce(p -> 'photos', '[]')) x limit 4);
  if coalesce(array_length(v_photos, 1), 0) = 0 then v_photos := coalesce(pt.photos[1:3], '{}'); end if;
  if coalesce(array_length(v_photos, 1), 0) = 0 then raise exception 'Şəkil əlavə edin — qonşular şəkildən tanıyır'; end if;
  if nullif(trim(coalesce(p ->> 'place_name', '')), '') is null then raise exception 'Harada görüldüyünü yazın'; end if;
  if not public.is_admin() and (select count(*) from pet_alerts where created_by = me.id and status = 'pending') >= 3 then
    raise exception 'Təsdiq gözləyən 3 elanınız var';
  end if;
  insert into pet_alerts(kind, pet_id, created_by, name, species, breed, color, marks, photos, body, seen_at, place_name, lat, lng, reward, show_phone,
                         status, approved_by, approved_at, building_id, complex_id)
  values (v_kind, pt.id, me.id, left(coalesce(nullif(trim(p ->> 'name'), ''), pt.name), 30), coalesce(nullif(p ->> 'species', ''), pt.species, 'other'),
          left(coalesce(nullif(trim(p ->> 'breed'), ''), pt.breed), 40), left(coalesce(nullif(trim(p ->> 'color'), ''), pt.color), 30),
          left(coalesce(nullif(trim(p ->> 'marks'), ''), pt.marks), 200), v_photos, left(nullif(trim(p ->> 'body'), ''), 600),
          coalesce(nullif(p ->> 'seen_at', '')::timestamptz, now()), left(trim(p ->> 'place_name'), 80),
          nullif(p ->> 'lat', '')::float8, nullif(p ->> 'lng', '')::float8, nullif(p ->> 'reward', '')::numeric,
          coalesce((p ->> 'show_phone')::boolean, false),
          case when public.is_admin() then 'active' else 'pending' end, case when public.is_admin() then me.id end,
          case when public.is_admin() then now() end, me.building_id, me.complex_id)
  returning * into a;
  if a.status = 'active' then
    perform public.pet_alert_broadcast(a);
  else
    perform public.notify_admins(case v_kind when 'lost' then '🚨 İtən heyvan elanı — təsdiq gözləyir' else '🐾 Tapılan heyvan elanı — təsdiq gözləyir' end,
      coalesce(public.first_name_of(me.id), 'Sakin') || ': ' || coalesce(a.name, a.species) || ' · ' || a.place_name,
      jsonb_build_object('screen', 'pet_alert', 'id', a.id, 'cat', 'system'));
  end if;
  return a.id;
end $$;
grant execute on function public.pet_alert_save(jsonb) to authenticated;

create or replace function public.pet_alert_get(p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare a pet_alerts;
begin
  select * into a from pet_alerts where id = p_id;
  if a.id is null or (a.status not in ('active', 'resolved') and a.created_by is distinct from auth.uid() and not public.is_admin()) then
    raise exception 'Elan tapılmadı';
  end if;
  return public.pet_alert_json(a, true);
end $$;
grant execute on function public.pet_alert_get(bigint) to authenticated;

create or replace function public.admin_pet_alert_review(p_id bigint, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a pet_alerts; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  select * into a from pet_alerts where id = p_id for update;
  if a.id is null then raise exception 'Tapılmadı'; end if;
  if p_action = 'approve' then
    if a.status <> 'pending' then raise exception 'Bu elana artıq baxılıb'; end if;
    update pet_alerts set status = 'active', approved_by = auth.uid(), approved_at = now(), admin_note = null where id = p_id returning * into a;
    perform public.notify_users(array[a.created_by], '✅ Elanınız yayımlandı', 'Bütün kompleksə bildiriş getdi. Qonşular «Gördüm» basanda sizə xəbər gələcək.',
      jsonb_build_object('screen', 'pet_alert', 'id', p_id, 'cat', 'system'));
    perform public.pet_alert_broadcast(a);
  elsif p_action = 'reject' then
    if v_note is null then raise exception 'Səbəbi yazın'; end if;
    update pet_alerts set status = 'rejected', admin_note = v_note where id = p_id;
    perform public.notify_users(array[a.created_by], '❌ Heyvan elanı qəbul olunmadı', v_note, jsonb_build_object('screen', 'pet_alert', 'id', p_id, 'cat', 'system'));
  elsif p_action = 'close' then
    update pet_alerts set status = 'closed', admin_note = coalesce(v_note, admin_note) where id = p_id;
  else
    raise exception 'Yanlış əməliyyat';
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'pet_alert_' || p_action, p_id::text, jsonb_build_object('note', v_note));
end $$;
grant execute on function public.admin_pet_alert_review(bigint, text, text) to authenticated;

create or replace function public.admin_pet_alerts_pending() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return coalesce((select json_agg(public.pet_alert_json(a) order by a.created_at) from pet_alerts a where a.status = 'pending'), '[]'::json);
end $$;
grant execute on function public.admin_pet_alerts_pending() to authenticated;

-- «Gördüm»: sahibinə dərhal xəbər
create or replace function public.pet_sighting_add(p_alert bigint, p_body text default null, p_photo text default null,
                                                   p_lat float8 default null, p_lng float8 default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare a pet_alerts; v_id bigint;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  select * into a from pet_alerts where id = p_alert;
  if a.id is null or a.status <> 'active' then raise exception 'Elan artıq aktiv deyil'; end if;
  if (select count(*) from pet_sightings where alert_id = p_alert and user_id = auth.uid() and at > now() - interval '10 minutes') >= 3 then
    raise exception 'Bir az sonra yenidən yazın';
  end if;
  insert into pet_sightings(alert_id, user_id, body, photo_url, lat, lng)
  values (p_alert, auth.uid(), left(nullif(trim(p_body), ''), 300), nullif(p_photo, ''), p_lat, p_lng) returning id into v_id;
  if a.created_by is distinct from auth.uid() then
    perform public.notify_users(array[a.created_by],
      case a.kind when 'lost' then '👀 ' || coalesce(public.first_name_of(auth.uid()), 'Qonşu') || ' ' || coalesce(a.name, 'heyvanınızı') || ' gördü!'
                  else '👀 ' || coalesce(public.first_name_of(auth.uid()), 'Qonşu') || ' tapılan heyvan haqqında yazdı' end,
      coalesce(nullif(trim(p_body), ''), 'Xəritədə yerinə baxın'), jsonb_build_object('screen', 'pet_alert', 'id', p_alert, 'cat', 'system', 'image', p_photo));
  end if;
  return v_id;
end $$;
grant execute on function public.pet_sighting_add(bigint, text, text, float8, float8) to authenticated;

-- «Tapıldı!» — sahibi (və ya admin) bağlayır; tapan qonşuya bonus, hamıya sevindirici xəbər
create or replace function public.pet_alert_resolve(p_id bigint, p_finder uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare a pet_alerts;
begin
  select * into a from pet_alerts where id = p_id for update;
  if a.id is null or (a.created_by is distinct from auth.uid() and not public.is_admin()) then raise exception 'İcazə yoxdur'; end if;
  if a.status not in ('active', 'pending') then raise exception 'Elan artıq bağlıdır'; end if;
  update pet_alerts set status = 'resolved', resolved_at = now(),
         finder_id = case when p_finder is distinct from a.created_by then p_finder end where id = p_id returning * into a;
  if a.finder_id is not null then
    perform public.give_points(a.finder_id, 30, 'pet_found', p_id::text);
    perform public.notify_users(array[a.finder_id], '🏅 Təşəkkürlər, qəhrəman!', coalesce(a.name, 'Heyvan') || ' sizin sayənizdə evə qayıtdı · +30 bonus',
      jsonb_build_object('screen', 'pet_alert', 'id', p_id, 'cat', 'system'));
  end if;
  if a.approved_at is not null then
    perform public.notify_users(array(select id from profiles where status = 'active' and id is distinct from a.created_by
                                        and (a.complex_id is null or complex_id is null or complex_id = a.complex_id)),
      case a.kind when 'lost' then '🎉 ' || coalesce(a.name, 'Balaca sakin') || ' tapıldı!' else '🎉 Tapılan heyvanın sahibi tapıldı' end,
      'Kömək edən hər kəsə təşəkkürlər ❤️', jsonb_build_object('screen', 'pet_alert', 'id', p_id, 'image', a.photos[1]));
  end if;
end $$;
grant execute on function public.pet_alert_resolve(bigint, uuid) to authenticated;

create or replace function public.pet_alert_close(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update pet_alerts set status = 'closed' where id = p_id and status in ('pending', 'active')
     and (created_by = auth.uid() or public.is_admin());
  if not found then raise exception 'İcazə yoxdur'; end if;
end $$;
grant execute on function public.pet_alert_close(bigint) to authenticated;

create or replace function public.pet_alerts_mine() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.pet_alert_json(a) order by a.created_at desc), '[]'::json)
    from pet_alerts a where a.created_by = auth.uid() and a.created_at > now() - interval '60 days';
$$;
grant execute on function public.pet_alerts_mine() to authenticated;

-- köhnə aktiv elanlar 30 gündən sonra avtomatik bağlanır
create or replace function public.pet_alerts_expire() returns int
language sql security definer set search_path = public as $$
  with x as (update pet_alerts set status = 'closed', admin_note = 'Avtomatik bağlandı (30 gün)'
              where status = 'active' and approved_at < now() - interval '30 days' returning 1)
  select count(*)::int from x;
$$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mida_pet_expire';
    perform cron.schedule('mida_pet_expire', '17 3 * * *', 'select public.pet_alerts_expire()');
  end if;
end $$;

-- ═════════ Tanışlıq turu ═════════
alter table profiles add column if not exists tour_sent_at timestamptz;
alter table profiles add column if not exists tour_done_at timestamptz;
alter table profiles add column if not exists tour_step int;

insert into app_settings(key, value) values ('tour', jsonb_build_object('on', true, 'since', now())::text)
  on conflict (key) do nothing;

create or replace function public.tour_on() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((public.cfg_json('tour') ->> 'on')::boolean, true);
$$;

create or replace function public.tour_state() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('on', public.tour_on(), 'done', p.tour_done_at is not null, 'step', p.tour_step, 'sent', p.tour_sent_at is not null)
    from profiles p where p.id = auth.uid();
$$;
grant execute on function public.tour_state() to authenticated;

create or replace function public.tour_progress(p_step int, p_done boolean default false) returns void
language sql security definer set search_path = public as $$
  update profiles set tour_step = greatest(coalesce(tour_step, 0), p_step),
         tour_done_at = case when p_done then coalesce(tour_done_at, now()) else tour_done_at end
   where id = auth.uid();
$$;
grant execute on function public.tour_progress(int, boolean) to authenticated;

create or replace function public.tour_notify(p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update profiles set tour_sent_at = now() where id = any(p_users);
  n := public.notify_users(p_users, '👋 MİDA-ya xoş gəldiniz!', '1 dəqiqəlik interaktiv tur: tətbiqin ən maraqlı imkanlarını oynayaraq öyrənin',
         jsonb_build_object('screen', 'tour', 'cat', 'system'));
  return n;
end $$;

-- yeni sakin tətbiqi ilk dəfə açanda (tur açıqdırsa) bir dəfə bildiriş gəlir
create or replace function public.trg_tour_first_open() returns trigger
language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  if not public.tour_on() then return null; end if;
  select * into p from profiles where id = new.user_id;
  if p.id is null or p.status <> 'active' or p.tour_sent_at is not null or p.tour_done_at is not null then return null; end if;
  if p.created_at < coalesce((public.cfg_json('tour') ->> 'since')::timestamptz, now()) then return null; end if;
  perform public.tour_notify(array[p.id]);
  return null;
end $$;
drop trigger if exists tour_first_open on app_opens;
create trigger tour_first_open after insert on app_opens for each row execute function public.trg_tour_first_open();

create or replace function public.admin_tour() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object('on', public.tour_on(),
    'sent', (select count(*) from profiles where tour_sent_at is not null),
    'started', (select count(*) from profiles where coalesce(tour_step, 0) > 0),
    'done', (select count(*) from profiles where tour_done_at is not null),
    'not_sent', (select count(*) from profiles where status = 'active' and tour_sent_at is null and tour_done_at is null),
    'residents', (select count(*) from profiles where status = 'active'));
end $$;
grant execute on function public.admin_tour() to authenticated;

create or replace function public.admin_tour_set(p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  insert into app_settings(key, value) values ('tour', (public.cfg_json('tour') || jsonb_build_object('on', p_on))::text)
    on conflict (key) do update set value = excluded.value;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'tour_set', null, jsonb_build_object('on', p_on));
  return public.admin_tour();
end $$;
grant execute on function public.admin_tour_set(boolean) to authenticated;

-- köhnə sakinlərə də göndər (turu görməyənlərə, bir dəfə)
create or replace function public.admin_tour_send() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  n := public.tour_notify(array(select id from profiles where status = 'active' and tour_sent_at is null and tour_done_at is null));
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'tour_send', null, jsonb_build_object('n', n));
  return n;
end $$;
grant execute on function public.admin_tour_send() to authenticated;

-- ═════════ Admin sayğacları ═════════
create or replace function public.admin_counts() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return json_build_object(
    'pros', (select count(*) from pros where status = 'pending'),
    'partners', (select count(*) from partner_applications where status in ('pending','reviewing','info_requested')),
    'phones', (select count(*) from phonebook_submissions where status = 'pending'),
    'claims', (select count(*) from phonebook_claims where status = 'pending'),
    'reports', (select count(*) from user_reports where status = 'open'),
    'incidents', (select count(*) from incidents where status = 'pending'),
    'requests', (select count(*) from service_requests where status in ('open','assigned')),
    'auto_today', (select count(*) from automation_log where created_at > now() - interval '24 hours'),
    'events', (select count(*) from events where status = 'pending'),
    'complaints', (select count(*) from pro_complaints where status = 'open'),
    'auto_blocked', (select count(*) from profiles where status = 'blocked' and block_kind = 'complaints'),
    'pet_alerts', (select count(*) from pet_alerts where status = 'pending'));
end $$;
grant execute on function public.admin_counts() to authenticated;

-- ═════════ İstifadə olunmayan fayllar: heyvan şəkilləri də nəzərə alınır ═════════
CREATE OR REPLACE FUNCTION public.admin_unused_files()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
declare refs text; r json;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select string_agg(x, ' ') into refs from (
    select image_url x from places union all
    select unnest(photos) from places union all
    select avatar_url from profiles union all
    select photo_url from announcements union all
    select unnest(photos) from listings union all
    select photo_url from service_requests union all
    select unnest(photos) from service_requests union all
    select unnest(finish_photos) from service_requests union all
    select unnest(photos) from messages where deleted_at is null union all
    select photo_url from incidents union all
    select photo_url from posts union all
    select photo from partner_applications union all
    select data->>'image' from notifications union all
    select value from app_settings union all
    select cover_url from events union all
    select photo_url from event_comments union all
    select photo from menu_items union all
    select voice_url from orders union all
    select unnest(portfolio) from pros union all
    select unnest(photos) from pets union all
    select unnest(photos) from pet_alerts union all
    select photo_url from pet_sightings union all
    select path from storage_trash
  ) z where x is not null;
  select json_build_object(
    'files', coalesce(json_agg(json_build_object('name', o.name, 'size', coalesce((o.metadata->>'size')::bigint, 0), 'at', o.created_at)
                 order by o.created_at), '[]'::json),
    'bytes', coalesce(sum(coalesce((o.metadata->>'size')::bigint, 0)), 0),
    'total', (select count(*) from storage.objects where bucket_id = 'uploads'),
    'total_bytes', (select coalesce(sum(coalesce((metadata->>'size')::bigint, 0)), 0) from storage.objects where bucket_id = 'uploads'))
  into r
  from storage.objects o
  where o.bucket_id = 'uploads' and o.created_at < now() - interval '1 day'
    and position(o.name in coalesce(refs, '')) = 0
    and position(replace(o.name, '.t.jpg', '.m.jpg') in coalesce(refs, '')) = 0;
  return r;
end $function$;
