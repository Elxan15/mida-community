-- v1.8: qeydiyyat (istifadəçi adı, nömrə yoxlaması, siyahıda olmayan bina), şərhlərə cavab və reaksiyalar,
-- blok siyahısı, açıq profil və titullar, binamdan neçə nəfər, həftənin qonşusu, partnyor rəyləri

-- ═══ 1. Profil: istifadəçi adı, əl ilə yazılmış bina, titul, dil ═══
alter table profiles add column if not exists username text;
alter table profiles add column if not exists building_text text;
alter table profiles add column if not exists title text;
alter table profiles add column if not exists lang text not null default 'az';
create unique index if not exists profiles_username_uq on profiles (lower(username)) where username is not null;
alter table profiles drop constraint if exists profiles_username_check;
alter table profiles add constraint profiles_username_check check (username is null or username ~ '^[a-zA-Z0-9_.]{3,20}$');

create or replace function public.phone_exists(p_phone text) returns boolean
language sql stable security definer set search_path = public as $$
  select length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 9 and exists (
    select 1 from profiles where right(regexp_replace(phone, '\D', '', 'g'), 9) = right(regexp_replace(p_phone, '\D', '', 'g'), 9));
$$;
create or replace function public.username_available(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_name, '') ~ '^[a-zA-Z0-9_.]{3,20}$'
     and not exists (select 1 from profiles where lower(username) = lower(p_name) and id is distinct from auth.uid());
$$;
grant execute on function public.phone_exists(text), public.username_available(text) to anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); v_phone text; v_b int; v_a int; v_u text; v_bt text;
begin
  v_phone := coalesce(m->>'phone', split_part(new.email, '@', 1));
  v_b := nullif(m->>'building_id', '')::int;
  v_a := coalesce(nullif(m->>'area_id', '')::int, (select area_id from buildings where id = v_b));
  v_u := nullif(trim(coalesce(m->>'username', '')), '');
  if v_u is not null and (v_u !~ '^[a-zA-Z0-9_.]{3,20}$' or exists (select 1 from profiles where lower(username) = lower(v_u))) then v_u := null; end if;
  v_bt := case when v_b is null then nullif(left(trim(coalesce(m->>'building_text', '')), 60), '') end;
  insert into profiles (id, full_name, phone, complex_id, area_id, building_id, building, building_text, apartment,
                        is_resident, is_owner, hide_phone, hide_address, role, username, lang)
  values (
    new.id, trim(coalesce(m->>'full_name', '')), v_phone,
    coalesce(nullif(m->>'complex_id', '')::int, 1), v_a, v_b,
    coalesce((select number from buildings where id = v_b), v_bt), v_bt,
    nullif(m->>'apartment', ''),
    coalesce((m->>'is_resident')::boolean, true),
    coalesce((m->>'is_owner')::boolean, false),
    coalesce((m->>'hide_phone')::boolean, false),
    coalesce((m->>'hide_address')::boolean, false),
    case when v_phone = '994515252595' then 'superadmin' else 'resident' end,
    v_u, case when m->>'lang' = 'ru' then 'ru' else 'az' end
  );
  if v_bt is not null then
    begin
      perform public.notify_admins('🏢 Siyahıda olmayan bina', trim(coalesce(m->>'full_name', '')) || ': "' || v_bt || '" — ' ||
        coalesce((select name from areas where id = v_a), 'ərazi seçilməyib'), jsonb_build_object('screen', 'admin_buildings'));
    exception when others then null;
    end;
  end if;
  return new;
end $$;

create or replace function public.set_my_username(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_name is not null and not public.username_available(p_name) then raise exception 'Bu istifadəçi adı tutulub və ya düzgün deyil (3–20 hərf, rəqəm, _ .)'; end if;
  update profiles set username = nullif(trim(p_name), '') where id = auth.uid();
end $$;
create or replace function public.set_my_lang(p_lang text) returns void
language sql security definer set search_path = public as $$
  update profiles set lang = case when p_lang = 'ru' then 'ru' else 'az' end where id = auth.uid();
$$;
grant execute on function public.set_my_username(text), public.set_my_lang(text) to authenticated;

-- ═══ 2. Şərhlər: cavab, 👍/👎 reaksiyalar, blok olunanlar gizli ═══
alter table incident_comments add column if not exists parent_id bigint references incident_comments(id) on delete cascade;
alter table post_comments add column if not exists parent_id bigint references post_comments(id) on delete cascade;
alter table posts add column if not exists dislikes_count int not null default 0;

create table if not exists reactions (
  target text not null check (target in ('ic', 'pc', 'post')),
  target_id bigint not null,
  user_id uuid not null references profiles(id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (target, target_id, user_id)
);
alter table reactions enable row level security;
drop policy if exists reactions_read on reactions;
create policy reactions_read on reactions for select using (auth.uid() is not null);
grant select on reactions to authenticated;

create or replace function public.react(p_target text, p_id bigint, p_value int) returns json
language plpgsql security definer set search_path = public as $$
declare v_old smallint; v_up int; v_down int; v_owner uuid;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  if p_target not in ('ic', 'pc', 'post') or p_value not in (-1, 1) then raise exception 'Yanlış reaksiya'; end if;
  select value into v_old from reactions where target = p_target and target_id = p_id and user_id = auth.uid();
  if v_old = p_value then
    delete from reactions where target = p_target and target_id = p_id and user_id = auth.uid();
  else
    insert into reactions(target, target_id, user_id, value) values (p_target, p_id, auth.uid(), p_value)
      on conflict (target, target_id, user_id) do update set value = excluded.value, created_at = now();
  end if;
  select count(*) filter (where value = 1), count(*) filter (where value = -1) into v_up, v_down
    from reactions where target = p_target and target_id = p_id;
  if p_target = 'post' then
    -- köhnə "Razıyam" sayğacı ilə uyğunluq
    delete from post_likes where post_id = p_id and user_id = auth.uid();
    if exists (select 1 from reactions where target = 'post' and target_id = p_id and user_id = auth.uid() and value = 1) then
      insert into post_likes(post_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
    end if;
    perform public.sys_on();
    update posts set likes_count = (select count(*) from post_likes where post_id = p_id), dislikes_count = v_down where id = p_id;
  end if;
  return json_build_object('up', v_up, 'down', v_down,
    'mine', (select value from reactions where target = p_target and target_id = p_id and user_id = auth.uid()));
end $$;

create or replace function public.comments_thread(p_kind text, p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json; v_t text := case when p_kind = 'incident' then 'ic' else 'pc' end;
begin
  if p_kind = 'incident' then
    select coalesce(json_agg(x order by x.created_at, x.id), '[]'::json) into v from (
      select c.id, c.parent_id, c.body, c.created_at, c.user_id, p.full_name as name, p.avatar_url as avatar, p.title, p.username,
             (select count(*) from reactions r where r.target = 'ic' and r.target_id = c.id and r.value = 1) as up,
             (select count(*) from reactions r where r.target = 'ic' and r.target_id = c.id and r.value = -1) as down,
             (select value from reactions r where r.target = 'ic' and r.target_id = c.id and r.user_id = auth.uid()) as mine,
             (c.user_id = auth.uid() or public.is_admin()) as can_delete
        from incident_comments c join profiles p on p.id = c.user_id
       where c.incident_id = p_id and not public.is_blocked_between(auth.uid(), c.user_id)) x;
  else
    select coalesce(json_agg(x order by x.created_at, x.id), '[]'::json) into v from (
      select c.id, c.parent_id, c.body, c.created_at, c.user_id, p.full_name as name, p.avatar_url as avatar, p.title, p.username,
             (select count(*) from reactions r where r.target = 'pc' and r.target_id = c.id and r.value = 1) as up,
             (select count(*) from reactions r where r.target = 'pc' and r.target_id = c.id and r.value = -1) as down,
             (select value from reactions r where r.target = 'pc' and r.target_id = c.id and r.user_id = auth.uid()) as mine,
             (c.user_id = auth.uid() or public.is_admin()) as can_delete
        from post_comments c join profiles p on p.id = c.user_id
       where c.post_id = p_id and not public.is_blocked_between(auth.uid(), c.user_id)) x;
  end if;
  return v;
end $$;

create or replace function public.add_comment(p_kind text, p_id bigint, p_body text, p_parent bigint default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_parent_user uuid; me profiles;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Hesabınız aktiv deyil'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Şərh boşdur'; end if;
  if p_kind = 'incident' then
    if p_parent is not null then select user_id into v_parent_user from incident_comments where id = p_parent and incident_id = p_id; end if;
    insert into incident_comments(incident_id, user_id, body, parent_id) values (p_id, me.id, left(trim(p_body), 1000), p_parent) returning id into v_id;
  else
    if p_parent is not null then select user_id into v_parent_user from post_comments where id = p_parent and post_id = p_id; end if;
    insert into post_comments(post_id, user_id, body, parent_id) values (p_id, me.id, left(trim(p_body), 1000), p_parent) returning id into v_id;
  end if;
  if v_parent_user is not null and v_parent_user <> me.id and not public.is_blocked_between(me.id, v_parent_user) then
    perform public.notify_users(array[v_parent_user], '💬 ' || me.full_name || ' sizə cavab yazdı', left(trim(p_body), 120),
      jsonb_build_object('screen', case when p_kind = 'incident' then 'incident' else 'post' end, 'id', p_id, 'cat', 'community'));
  end if;
  return v_id;
end $$;
grant execute on function public.react(text, bigint, int), public.comments_thread(text, bigint), public.add_comment(text, bigint, text, bigint) to authenticated;

-- ═══ 3. Blok: siyahı, bloklanan əlaqə istəyi göndərə bilməz ═══
create or replace function public.my_blocks() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('user_id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'at', b.created_at) order by b.created_at desc), '[]'::json)
    from user_blocks b join profiles p on p.id = b.blocked where b.blocker = auth.uid();
$$;
grant execute on function public.my_blocks() to authenticated;

create or replace function public.ask_contact(p_to uuid, p_context text) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Giriş edin'; end if;
  if p_to = me.id then raise exception 'Özünüzə istək göndərə bilməzsiniz'; end if;
  if public.is_blocked_between(me.id, p_to) then raise exception 'Bu istifadəçi ilə əlaqə mümkün deyil'; end if;
  if exists (select 1 from contact_requests where status = 'accepted'
               and ((from_id = me.id and to_id = p_to) or (from_id = p_to and to_id = me.id))) then
    raise exception 'Bu şəxslə artıq əlaqə məlumatı paylaşılıb — "Əlaqələrim" bölməsinə baxın';
  end if;
  if exists (select 1 from contact_requests where from_id = me.id and to_id = p_to and status = 'pending') then
    raise exception 'İstək artıq göndərilib, cavab gözlənilir';
  end if;
  if exists (select 1 from contact_requests where from_id = me.id and to_id = p_to and status = 'declined' and decided_at > now() - interval '7 days') then
    raise exception 'Bu şəxs istəyinizi rədd edib. Bir həftə sonra yenidən yoxlaya bilərsiniz.';
  end if;
  insert into contact_requests(from_id, to_id, context) values (me.id, p_to, left(nullif(trim(p_context), ''), 200)) returning id into v_id;
  perform public.notify_users(array[p_to], 'Əlaqə istəyi 📇',
    me.full_name || ' nömrənizi istəyir' || coalesce(' — ' || left(trim(p_context), 80), ''),
    jsonb_build_object('screen', 'contacts'));
  return v_id;
end $$;

-- ═══ 4. Binamdan neçə nəfər / binamda neçə sakin ═══
create or replace function public.incident_my_building(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'same_building', (select count(distinct r.user_id) from incident_reports r join profiles p on p.id = r.user_id
                       where r.incident_id = p_id and r.type = 'down' and p.building_id = me.building_id and me.building_id is not null),
    'building', (select name from buildings where id = me.building_id),
    'total', (select confirm_count from incidents where id = p_id))
  from profiles me where me.id = auth.uid();
$$;
create or replace function public.my_building_stats() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'residents', (select count(*) from profiles p where p.building_id = me.building_id and p.status = 'active' and me.building_id is not null),
    'area_residents', (select count(*) from profiles p where p.area_id = me.area_id and p.status = 'active'),
    'building', (select name from buildings where id = me.building_id))
  from profiles me where me.id = auth.uid();
$$;
grant execute on function public.incident_my_building(bigint), public.my_building_stats() to authenticated;

-- ═══ 5. Həftənin qonşusu ═══
create table if not exists weekly_neighbors (
  week date not null, complex_id int not null default 1, user_id uuid not null references profiles(id) on delete cascade,
  score numeric not null, reason text, created_at timestamptz not null default now(), primary key (week, complex_id)
);
alter table weekly_neighbors enable row level security;
drop policy if exists wn_read on weekly_neighbors;
create policy wn_read on weekly_neighbors for select using (true);
grant select on weekly_neighbors to anon, authenticated;

create or replace function public.neighbor_scores(p_from timestamptz, p_to timestamptz)
returns table(user_id uuid, score numeric, reports int, confirms int, comments int, helps int, likes int)
language sql stable security definer set search_path = public as $$
  with u as (select id from profiles where status = 'active' and role not in ('admin', 'superadmin')),
  s as (
    select u.id,
      (select count(*) from incidents i where i.created_by = u.id and i.created_at between p_from and p_to)::int as reports,
      (select count(*) from incident_reports r where r.user_id = u.id and r.created_at between p_from and p_to)::int as confirms,
      (select count(*) from incident_comments c where c.user_id = u.id and c.created_at between p_from and p_to)::int
        + (select count(*) from post_comments c where c.user_id = u.id and c.created_at between p_from and p_to)::int as comments,
      (select count(*) from posts p where p.helper_id = u.id and p.updated_at between p_from and p_to)::int as helps,
      (select count(*) from reactions r join post_comments c on r.target = 'pc' and c.id = r.target_id
         where c.user_id = u.id and r.value = 1 and r.created_at between p_from and p_to)::int as likes
    from u)
  select id, (reports * 3 + confirms * 1 + least(comments, 20) * 0.5 + helps * 8 + likes * 0.5)::numeric, reports, confirms, comments, helps, likes
    from s;
$$;

create or replace function public.pick_weekly_neighbor() returns json
language plpgsql security definer set search_path = public as $$
declare v_week date := (date_trunc('week', (now() at time zone 'Asia/Baku')) - interval '7 days')::date; w record; v_name text;
begin
  if exists (select 1 from weekly_neighbors where week = v_week) then return null; end if;
  select * into w from public.neighbor_scores(v_week::timestamp at time zone 'Asia/Baku', (v_week + 7)::timestamp at time zone 'Asia/Baku')
   where score > 0 order by score desc, helps desc, reports desc limit 1;
  if w.user_id is null then return null; end if;
  insert into weekly_neighbors(week, user_id, score, reason)
  values (v_week, w.user_id, w.score, concat_ws(' · ', nullif(w.reports || ' problem bildirdi', '0 problem bildirdi'),
          nullif(w.confirms || ' təsdiq', '0 təsdiq'), nullif(w.helps || ' dəfə kömək etdi', '0 dəfə kömək etdi')));
  select full_name into v_name from profiles where id = w.user_id;
  perform public.notify_users(array(select id from profiles where status = 'active'), '🏆 Həftənin qonşusu: ' || v_name,
    'Keçən həftə icma üçün ən çox çalışan qonşumuz. Təbrik edək!', jsonb_build_object('screen', 'user', 'id', w.user_id, 'cat', 'community'));
  return json_build_object('user_id', w.user_id, 'score', w.score);
end $$;

create or replace function public.weekly_neighbor() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('user_id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'title', p.title, 'reason', w.reason, 'week', w.week,
                           'building', case when p.hide_address then null else (select name from buildings where id = p.building_id) end)
    from weekly_neighbors w join profiles p on p.id = w.user_id
   where w.week >= (now() at time zone 'Asia/Baku')::date - 14
   order by w.week desc limit 1;
$$;
grant execute on function public.weekly_neighbor() to authenticated;

-- ═══ 6. Titullar ═══
create or replace function public.user_titles(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  with p as (select * from profiles where id = p_user),
  st as (select
    (select count(*) from incident_reports r where r.user_id = p_user and r.type = 'down') as confirms,
    (select count(*) from incidents i where i.created_by = p_user) as reports,
    (select count(*) from posts x where x.helper_id = p_user) as helps,
    (select count(*) from incident_comments c where c.user_id = p_user) + (select count(*) from post_comments c where c.user_id = p_user) as comments,
    (select count(*) from card_scans c where c.user_id = p_user) as scans,
    (select count(*) from weekly_neighbors w where w.user_id = p_user) as weeks,
    exists (select 1 from places pl where pl.owner_id = p_user and pl.is_partner) as partner)
  select coalesce(json_agg(t.k order by t.o), '[]'::json) from p, st,
  lateral (values
    (1, case when weeks > 0 and exists (select 1 from weekly_neighbors w where w.user_id = p_user and w.week >= (now() at time zone 'Asia/Baku')::date - 14) then 'weekly' end),
    (2, case when confirms >= 50 then 'guardian' when confirms >= 10 then 'watch' end),
    (3, case when helps >= 3 then 'helper' end),
    (4, case when reports >= 5 then 'reporter' end),
    (5, case when weeks >= 3 then 'legend' end),
    (6, case when p.is_pro then 'pro' end),
    (7, case when partner then 'partner' end),
    (8, case when scans >= 10 then 'shopper' end),
    (9, case when comments >= 20 then 'talker' end),
    (10, case when p.created_at < now() - interval '180 days' then 'veteran' when p.created_at > now() - interval '30 days' then 'new' end)
  ) as t(o, k) where t.k is not null;
$$;

create or replace function public.refresh_titles() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.sys_on();
  update profiles p set title = (select public.user_titles(p.id)->>0) where p.status = 'active'
     and p.title is distinct from (select public.user_titles(p.id)->>0);
  get diagnostics n = row_count; return n;
end $$;

-- ═══ 7. Açıq profil ═══
create or replace function public.user_profile(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'username', p.username, 'title', p.title,
    'titles', public.user_titles(p.id), 'joined', p.created_at, 'is_pro', p.is_pro,
    'building', case when not p.hide_address or p.id = auth.uid() or public.is_admin() then coalesce(b.name, p.building_text) end,
    'area', (select name from areas where id = p.area_id),
    'stats', json_build_object(
      'reports', (select count(*) from incidents i where i.created_by = p.id),
      'confirms', (select count(*) from incident_reports r where r.user_id = p.id and r.type = 'down'),
      'helps', (select count(*) from posts x where x.helper_id = p.id),
      'comments', (select count(*) from incident_comments c where c.user_id = p.id) + (select count(*) from post_comments c where c.user_id = p.id)),
    'phone', case when p.id = auth.uid() or not p.hide_phone or public.is_admin()
                    or exists (select 1 from contact_requests c where c.status = 'accepted'
                                 and ((c.from_id = auth.uid() and c.to_id = p.id) or (c.from_id = p.id and c.to_id = auth.uid())))
                  then p.phone end,
    'pending_out', exists (select 1 from contact_requests c where c.from_id = auth.uid() and c.to_id = p.id and c.status = 'pending'),
    'declined', exists (select 1 from contact_requests c where c.from_id = auth.uid() and c.to_id = p.id and c.status = 'declined' and c.decided_at > now() - interval '7 days'),
    'pending_in', (select c.id from contact_requests c where c.from_id = p.id and c.to_id = auth.uid() and c.status = 'pending' limit 1),
    'blocked_by_me', exists (select 1 from user_blocks where blocker = auth.uid() and blocked = p.id),
    'me', p.id = auth.uid())
  from profiles p left join buildings b on b.id = p.building_id
  where p.id = p_user and p.status = 'active' and auth.uid() is not null
    and not exists (select 1 from user_blocks where blocker = p.id and blocked = auth.uid());
$$;
grant execute on function public.user_titles(uuid), public.user_profile(uuid) to authenticated;

-- ═══ 8. Partnyor rəyləri (yalnız kartı oxudulmuş sakin) ═══
alter table places add column if not exists rating_avg numeric(3, 2);
alter table places add column if not exists rating_count int not null default 0;
create table if not exists place_reviews (
  id bigserial primary key,
  place_id int not null references places(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  body text,
  reply text,
  created_at timestamptz not null default now(),
  unique (place_id, user_id)
);
alter table place_reviews enable row level security;
drop policy if exists pr_read on place_reviews;
create policy pr_read on place_reviews for select using (true);
drop policy if exists pr_del on place_reviews;
create policy pr_del on place_reviews for delete using (user_id = auth.uid() or public.is_admin());
grant select, delete on place_reviews to anon, authenticated;

create or replace function public.place_review_sync() returns trigger language plpgsql security definer set search_path = public as $$
declare v int := coalesce(new.place_id, old.place_id);
begin
  perform public.sys_on();
  update places set rating_avg = (select round(avg(stars)::numeric, 2) from place_reviews where place_id = v),
                    rating_count = (select count(*) from place_reviews where place_id = v) where id = v;
  return null;
end $$;
drop trigger if exists place_review_sync on place_reviews;
create trigger place_review_sync after insert or update or delete on place_reviews for each row execute function public.place_review_sync();

create or replace function public.review_place(p_place int, p_stars int, p_body text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v places;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  if p_stars not between 1 and 5 then raise exception 'Ulduz seçin'; end if;
  if not exists (select 1 from card_scans where user_id = auth.uid() and place_id = p_place and created_at > now() - interval '90 days') then
    raise exception 'Rəy yazmaq üçün əvvəlcə bu partnyorda sakin kartınızı oxutmalısınız';
  end if;
  insert into place_reviews(place_id, user_id, stars, body) values (p_place, auth.uid(), p_stars, nullif(left(trim(coalesce(p_body, '')), 600), ''))
    on conflict (place_id, user_id) do update set stars = excluded.stars, body = excluded.body, created_at = now();
  select * into v from places where id = p_place;
  if v.owner_id is not null then
    perform public.notify_users(array[v.owner_id], '⭐ Yeni rəy: ' || p_stars || '/5', coalesce(left(trim(p_body), 100), v.name),
      jsonb_build_object('screen', 'partner', 'cat', 'system'));
  end if;
end $$;
create or replace function public.reply_review(p_id bigint, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update place_reviews r set reply = nullif(left(trim(coalesce(p_reply, '')), 400), '')
   where r.id = p_id and exists (select 1 from places p where p.id = r.place_id and (p.owner_id = auth.uid() or public.is_admin()));
  if not found then raise exception 'İcazə yoxdur'; end if;
end $$;
create or replace function public.place_reviews_list(p_place int) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'avg', (select rating_avg from places where id = p_place), 'count', (select rating_count from places where id = p_place),
    'can_review', exists (select 1 from card_scans where user_id = auth.uid() and place_id = p_place and created_at > now() - interval '90 days'),
    'mine', (select json_build_object('stars', stars, 'body', body) from place_reviews where place_id = p_place and user_id = auth.uid()),
    'items', (select coalesce(json_agg(json_build_object('id', r.id, 'stars', r.stars, 'body', r.body, 'reply', r.reply, 'at', r.created_at,
                     'user_id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'title', p.title) order by r.created_at desc), '[]'::json)
                from place_reviews r join profiles p on p.id = r.user_id where r.place_id = p_place));
$$;
grant execute on function public.review_place(int, int, text), public.reply_review(bigint, text), public.place_reviews_list(int) to authenticated;

-- kart oxudulanda sakindən rəy istə (eyni yerə 30 gündə bir dəfə)
create or replace function public.scan_ask_review() returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.user_id is null or new.place_id is null then return null; end if;
  if exists (select 1 from place_reviews where place_id = new.place_id and user_id = new.user_id) then return null; end if;
  if exists (select 1 from card_scans where user_id = new.user_id and place_id = new.place_id and id <> new.id and created_at > now() - interval '30 days') then return null; end if;
  select name into v_name from places where id = new.place_id;
  perform public.notify_users(array[new.user_id], '⭐ ' || coalesce(v_name, 'Partnyor') || ' necə idi?', 'Qısa rəy yazın — qonşulara kömək edin.',
    jsonb_build_object('screen', 'place', 'id', new.place_id, 'review', true, 'cat', 'system'));
  return null;
exception when others then return null;
end $$;
drop trigger if exists scan_ask_review on card_scans;
create trigger scan_ask_review after insert on card_scans for each row execute function public.scan_ask_review();

-- ═══ 9. Cron: titullar saatda bir, həftənin qonşusu bazar ertəsi 09:00 (Bakı) ═══
do $$ begin
  perform cron.unschedule('mida_titles') where exists (select 1 from cron.job where jobname = 'mida_titles');
  perform cron.schedule('mida_titles', '7 * * * *', 'select public.refresh_titles()');
  perform cron.unschedule('mida_weekly') where exists (select 1 from cron.job where jobname = 'mida_weekly');
  perform cron.schedule('mida_weekly', '3 5 * * 1', 'select public.pick_weekly_neighbor()');
exception when others then raise notice 'pg_cron yoxdur: %', sqlerrm;
end $$;
select public.refresh_titles();

-- açıq siyahıda titul və istifadəçi adı
create or replace view public.people with (security_invoker = false) as
SELECT id,
    full_name,
    avatar_url,
    is_pro,
    is_owner,
    points,
    created_at,
    role,
        CASE
            WHEN ((NOT hide_phone) OR (id = auth.uid()) OR is_admin()) THEN phone
            ELSE NULL::text
        END AS phone,
        CASE
            WHEN ((NOT hide_address) OR (id = auth.uid()) OR is_admin()) THEN building_id
            ELSE NULL::integer
        END AS building_id,
        CASE
            WHEN ((NOT hide_address) OR (id = auth.uid()) OR is_admin()) THEN apartment
            ELSE NULL::text
        END AS apartment,
    area_id,
    title,
    username
   FROM profiles p
  WHERE (status = 'active'::text);
