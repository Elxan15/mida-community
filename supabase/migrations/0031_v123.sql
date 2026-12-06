-- v1.23: Tədbir və əyləncə · xidmət göstərənə şikayət və avtomatik blok · admin ayarları

-- ═════════ Ayarlar ═════════
-- events: {"post": true}  — sakinlər tədbir təklif edə bilər
-- pro_block: {"on": true, "limit": 10} — bu qədər fərqli sakindən şikayət/mənfi rəy olanda hesab avtomatik bloklanır
create or replace function public.cfg_json(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(value, '')::jsonb from app_settings where key = p_key), '{}'::jsonb);
$$;

create or replace function public.module_keys() returns text[]
language sql immutable as $$
  select array['orders', 'delivery', 'voice', 'services', 'rides', 'community', 'ask', 'polls', 'discounts', 'bonus', 'assistant', 'map', 'phonebook', 'ann', 'events']::text[];
$$;

create or replace function public.events_post_on() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((public.cfg_json('events') ->> 'post')::boolean, true);
$$;


create or replace function public.admin_cfg() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object(
    'events_post', public.events_post_on(),
    'pro_block_on', coalesce((public.cfg_json('pro_block') ->> 'on')::boolean, true),
    'pro_block_limit', coalesce((public.cfg_json('pro_block') ->> 'limit')::int, 10));
end $$;
grant execute on function public.admin_cfg() to authenticated;

create or replace function public.admin_cfg_set(p jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare v_lim int;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  if p ? 'events_post' then
    insert into app_settings(key, value) values ('events', (public.cfg_json('events') || jsonb_build_object('post', (p ->> 'events_post')::boolean))::text)
      on conflict (key) do update set value = excluded.value;
  end if;
  if p ? 'pro_block_on' or p ? 'pro_block_limit' then
    v_lim := coalesce((p ->> 'pro_block_limit')::int, (public.cfg_json('pro_block') ->> 'limit')::int, 10);
    if v_lim < 2 or v_lim > 500 then raise exception 'Say 2 ilə 500 arasında olmalıdır'; end if;
    insert into app_settings(key, value) values ('pro_block', (public.cfg_json('pro_block')
        || jsonb_build_object('limit', v_lim)
        || case when p ? 'pro_block_on' then jsonb_build_object('on', (p ->> 'pro_block_on')::boolean) else '{}'::jsonb end)::text)
      on conflict (key) do update set value = excluded.value;
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'cfg', null, p);
  return public.admin_cfg();
end $$;
grant execute on function public.admin_cfg_set(jsonb) to authenticated;

-- ═════════ Tədbir və əyləncə ═════════
create table if not exists events (
  id            bigserial primary key,
  created_by    uuid references profiles(id) on delete set null,
  kind          text not null default 'other',
  title         text not null check (length(trim(title)) between 2 and 80),
  body          text,
  starts_at     timestamptz not null,
  ends_at       timestamptz,
  place_name    text not null,
  address       text,
  lat           double precision,
  lng           double precision,
  price         numeric(8,2) not null default 0 check (price >= 0),
  price_note    text,
  capacity      int check (capacity is null or capacity between 1 and 5000),
  repeat_weekly boolean not null default false,
  series_id     bigint,
  scope         text not null default 'all' check (scope in ('all', 'building')),
  building_id   int,
  complex_id    int,
  official      boolean not null default false,
  cover_url     text,
  status        text not null default 'pending' check (status in ('pending', 'published', 'rejected', 'changes', 'cancelled')),
  admin_note    text,
  approved_by   uuid,
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists events_start_idx on events(starts_at) where status = 'published';
create index if not exists events_series_idx on events(series_id);
create index if not exists events_by_idx on events(created_by);

create table if not exists event_rsvps (
  event_id   bigint not null references events(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  status     text not null check (status in ('going', 'maybe', 'wait')),
  stars      int check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create table if not exists event_series_subs (
  series_id  bigint not null,
  user_id    uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (series_id, user_id)
);
create table if not exists event_comments (
  id         bigserial primary key,
  event_id   bigint not null references events(id) on delete cascade,
  user_id    uuid references profiles(id) on delete cascade,
  body       text,
  photo_url  text,
  created_at timestamptz not null default now(),
  check (coalesce(trim(body), '') <> '' or photo_url is not null)
);
create index if not exists event_comments_idx on event_comments(event_id, created_at);

alter table events enable row level security;
alter table event_rsvps enable row level security;
alter table event_series_subs enable row level security;
alter table event_comments enable row level security;
drop policy if exists events_read on events;
create policy events_read on events for select using (status = 'published' or created_by = auth.uid() or public.is_admin());
drop policy if exists rsvps_read on event_rsvps;
create policy rsvps_read on event_rsvps for select using (auth.uid() is not null);
drop policy if exists subs_read on event_series_subs;
create policy subs_read on event_series_subs for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists ecom_read on event_comments;
create policy ecom_read on event_comments for select using (auth.uid() is not null);
drop policy if exists ecom_del on event_comments;
create policy ecom_del on event_comments for delete using (user_id = auth.uid() or public.is_admin());
grant select on events, event_rsvps, event_series_subs, event_comments to authenticated;
grant delete on event_comments to authenticated;

create or replace function public.event_end(e events) returns timestamptz
language sql immutable as $$ select coalesce(e.ends_at, e.starts_at + interval '2 hours'); $$;

-- hər həftə təkrarlanan tədbir bitəndə növbəti həftənin tədbiri avtomatik yaranır (yenidən təsdiq lazım deyil)
create or replace function public.events_roll() returns int
language plpgsql security definer set search_path = public as $$
declare e events; k int; v_new bigint; n int := 0; v_series bigint;
begin
  for e in
    select * from events x
     where x.status = 'published' and x.repeat_weekly and public.event_end(x) < now()
       and not exists (select 1 from events y where y.series_id = coalesce(x.series_id, x.id) and y.starts_at > x.starts_at)
     limit 50
  loop
    v_series := coalesce(e.series_id, e.id);
    if e.series_id is null then update events set series_id = e.id where id = e.id; end if;
    k := greatest(1, ceil(extract(epoch from (now() - e.starts_at)) / (7 * 86400))::int);
    insert into events(created_by, kind, title, body, starts_at, ends_at, place_name, address, lat, lng, price, price_note, capacity,
                       repeat_weekly, series_id, scope, building_id, complex_id, official, cover_url, status, approved_by, approved_at)
    values (e.created_by, e.kind, e.title, e.body, e.starts_at + k * interval '7 days', e.ends_at + k * interval '7 days', e.place_name, e.address,
            e.lat, e.lng, e.price, e.price_note, e.capacity, true, v_series, e.scope, e.building_id, e.complex_id, e.official, e.cover_url,
            'published', e.approved_by, now())
    returning id into v_new;
    insert into event_rsvps(event_id, user_id, status)
      select v_new, s.user_id, 'going' from event_series_subs s
        join profiles p on p.id = s.user_id and p.status = 'active'
       where s.series_id = v_series
       order by s.created_at
       limit coalesce(e.capacity, 100000)
      on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.event_visible(e events) returns boolean
language sql stable security definer set search_path = public as $$
  select e.status = 'published' and public.module_on('events')
     and (e.scope = 'all' or coalesce(public.is_admin(), false) or e.created_by = auth.uid()
          or e.building_id = (select building_id from profiles where id = auth.uid()));
$$;

create or replace function public.event_json(e events) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(e) || jsonb_build_object(
    'going', (select count(*) from event_rsvps r where r.event_id = e.id and r.status = 'going'),
    'maybe', (select count(*) from event_rsvps r where r.event_id = e.id and r.status = 'maybe'),
    'waiting', (select count(*) from event_rsvps r where r.event_id = e.id and r.status = 'wait'),
    'my', (select r.status from event_rsvps r where r.event_id = e.id and r.user_id = auth.uid()),
    'my_stars', (select r.stars from event_rsvps r where r.event_id = e.id and r.user_id = auth.uid()),
    'faces', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url) order by r.created_at)
                         from (select * from event_rsvps r2 where r2.event_id = e.id and r2.status = 'going' order by r2.created_at limit 6) r
                         join profiles p on p.id = r.user_id), '[]'::jsonb),
    'by_name', (select full_name from profiles where id = e.created_by),
    'by_avatar', (select avatar_url from profiles where id = e.created_by),
    'by_verified', coalesce((select verified from profiles where id = e.created_by), false),
    'by_count', (select count(*) from events x where x.created_by = e.created_by and x.status = 'published' and x.starts_at < now()),
    'rating', (select round(avg(r.stars)::numeric, 1) from event_rsvps r join events x on x.id = r.event_id
                where coalesce(x.series_id, x.id) = coalesce(e.series_id, e.id) and r.stars is not null),
    'rating_n', (select count(*) from event_rsvps r join events x on x.id = r.event_id
                where coalesce(x.series_id, x.id) = coalesce(e.series_id, e.id) and r.stars is not null),
    'comments', (select count(*) from event_comments c where c.event_id = e.id),
    'photos', coalesce((select jsonb_agg(c.photo_url order by c.created_at desc) from (select photo_url, created_at from event_comments c2
                         where c2.event_id = e.id and c2.photo_url is not null order by c2.created_at desc limit 9) c), '[]'::jsonb),
    'sub', exists (select 1 from event_series_subs s where s.series_id = coalesce(e.series_id, e.id) and s.user_id = auth.uid()),
    'mine', e.created_by = auth.uid());
$$;

-- təqvim: tarix aralığı üzrə yayımda olan tədbirlər
create or replace function public.events_list(p_from date, p_to date) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform public.events_roll();
  return coalesce((select json_agg(public.event_json(e) order by e.official desc, e.starts_at)
    from events e
   where public.event_visible(e)
     and (e.starts_at at time zone 'Asia/Baku')::date between p_from and p_to), '[]'::json);
end $$;
grant execute on function public.events_list(date, date) to authenticated;

-- ana səhifə və təqvimin "tezliklə" siyahısı
create or replace function public.events_upcoming(p_limit int default 20) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform public.events_roll();
  return coalesce((select json_agg(x.j) from (
    select public.event_json(e) j from events e
     where public.event_visible(e) and public.event_end(e) > now()
     order by e.official desc, e.starts_at limit least(coalesce(p_limit, 20), 100)) x), '[]'::json);
end $$;
grant execute on function public.events_upcoming(int) to authenticated;

-- mənim tədbirlərim: gedəcəyəm / təşkil etdiyim / keçmiş
create or replace function public.events_mine() returns json
language plpgsql security definer set search_path = public as $$
begin
  perform public.events_roll();
  return json_build_object(
    'going', coalesce((select json_agg(public.event_json(e) order by e.starts_at) from events e
              join event_rsvps r on r.event_id = e.id and r.user_id = auth.uid()
             where e.status = 'published' and public.event_end(e) > now()), '[]'::json),
    'organized', coalesce((select json_agg(public.event_json(e) order by e.created_at desc) from (
              select * from events x where x.created_by = auth.uid()
                and (x.status in ('pending', 'changes', 'rejected') or public.event_end(x) > now())
              order by x.created_at desc limit 40) e), '[]'::json),
    'past', coalesce((select json_agg(public.event_json(e) order by e.starts_at desc) from (
              select x.* from events x
              where x.status = 'published' and public.event_end(x) <= now()
                and (x.created_by = auth.uid() or exists (select 1 from event_rsvps r where r.event_id = x.id and r.user_id = auth.uid()))
              order by x.starts_at desc limit 30) e), '[]'::json));
end $$;
grant execute on function public.events_mine() to authenticated;

create or replace function public.event_get(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_id;
  if e.id is null then raise exception 'Tədbir tapılmadı'; end if;
  if not (public.event_visible(e) or e.created_by = auth.uid() or public.is_admin()
          or (e.status = 'published' and exists (select 1 from event_rsvps r where r.event_id = e.id and r.user_id = auth.uid()))) then
    raise exception 'Tədbir tapılmadı';
  end if;
  return (public.event_json(e) || jsonb_build_object(
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'status', r.status) order by r.created_at)
                 from event_rsvps r join profiles p on p.id = r.user_id where r.event_id = e.id), '[]'::jsonb),
    'next_id', (select y.id from events y where y.series_id = coalesce(e.series_id, e.id) and y.starts_at > e.starts_at and y.status = 'published'
                 order by y.starts_at limit 1)))::json;
end $$;
grant execute on function public.event_get(bigint) to authenticated;

create or replace function public.event_clean(p jsonb) returns jsonb
language plpgsql immutable as $$
begin
  return jsonb_build_object(
    'kind', coalesce(nullif(p ->> 'kind', ''), 'other'),
    'title', trim(coalesce(p ->> 'title', '')),
    'body', nullif(trim(coalesce(p ->> 'body', '')), ''),
    'place_name', trim(coalesce(p ->> 'place_name', '')),
    'address', nullif(trim(coalesce(p ->> 'address', '')), ''),
    'price_note', nullif(trim(coalesce(p ->> 'price_note', '')), ''));
end $$;

-- p: {kind,title,body,starts_at,ends_at,place_name,address,lat,lng,price,price_note,capacity,repeat_weekly,scope,official,cover_url}
create or replace function public.event_save(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; e events; c jsonb := public.event_clean(p); v_admin boolean := public.is_admin();
        v_start timestamptz; v_end timestamptz; v_id bigint; v_status text;
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if not v_admin then
    if not public.module_on('events') then raise exception 'Bu bölmə hazırda bağlıdır'; end if;
    if not public.events_post_on() then raise exception 'Hazırda tədbiri yalnız admin əlavə edə bilər'; end if;
  end if;
  if length(c ->> 'title') < 2 then raise exception 'Tədbirin adını yazın'; end if;
  if length(c ->> 'place_name') < 2 then raise exception 'Yeri yazın'; end if;
  v_start := (p ->> 'starts_at')::timestamptz;
  v_end := nullif(p ->> 'ends_at', '')::timestamptz;
  if v_start is null then raise exception 'Tarix və saatı seçin'; end if;
  if v_start < now() - interval '10 minutes' and p_id is null then raise exception 'Keçmiş vaxta tədbir yaratmaq olmaz'; end if;
  if v_end is not null and v_end <= v_start then raise exception 'Bitmə saatı başlamadan sonra olmalıdır'; end if;
  if v_start > now() + interval '1 year' then raise exception 'Tarix çox uzaqdır'; end if;
  if coalesce((p ->> 'price')::numeric, 0) < 0 or coalesce((p ->> 'price')::numeric, 0) > 10000 then raise exception 'Qiymət düzgün deyil'; end if;

  if p_id is null then
    if not v_admin and (select count(*) from events where created_by = me.id and status in ('pending', 'changes')) >= 5 then
      raise exception 'Təsdiq gözləyən 5 tədbiriniz var. Əvvəlcə onlara baxılsın.';
    end if;
    v_status := case when v_admin then 'published' else 'pending' end;
    insert into events(created_by, kind, title, body, starts_at, ends_at, place_name, address, lat, lng, price, price_note, capacity,
                       repeat_weekly, scope, building_id, complex_id, official, cover_url, status, approved_by, approved_at)
    values (me.id, c ->> 'kind', c ->> 'title', c ->> 'body', v_start, v_end, c ->> 'place_name', c ->> 'address',
            nullif(p ->> 'lat', '')::float8, nullif(p ->> 'lng', '')::float8, coalesce((p ->> 'price')::numeric, 0), c ->> 'price_note',
            nullif(p ->> 'capacity', '')::int, coalesce((p ->> 'repeat_weekly')::boolean, false),
            case when p ->> 'scope' = 'building' and me.building_id is not null then 'building' else 'all' end,
            me.building_id, me.complex_id, v_admin and coalesce((p ->> 'official')::boolean, false), nullif(p ->> 'cover_url', ''),
            v_status, case when v_admin then me.id end, case when v_admin then now() end)
    returning id into v_id;
    if not v_admin then
      perform public.notify_admins('🎉 Yeni tədbir təklifi', me.full_name || ': ' || (c ->> 'title'), jsonb_build_object('screen', 'admin_approvals', 'id', v_id));
    elsif coalesce((p ->> 'official')::boolean, false) then
      perform public.notify_users(array(select id from profiles where status = 'active' and id <> me.id
                                         and (p ->> 'scope' is distinct from 'building' or building_id = me.building_id)),
        '📣 ' || (c ->> 'title'), to_char(v_start at time zone 'Asia/Baku', 'DD.MM HH24:MI') || ' · ' || (c ->> 'place_name'),
        jsonb_build_object('screen', 'event', 'id', v_id));
    end if;
    return v_id;
  end if;

  select * into e from events where id = p_id for update;
  if e.id is null then raise exception 'Tədbir tapılmadı'; end if;
  if not v_admin and (e.created_by is distinct from me.id or e.status not in ('pending', 'changes', 'rejected')) then
    raise exception 'Yayımda olan tədbiri yalnız admin dəyişə bilər. Ləğv edib yenisini təklif edə bilərsiniz.';
  end if;
  update events set kind = c ->> 'kind', title = c ->> 'title', body = c ->> 'body', starts_at = v_start, ends_at = v_end,
         place_name = c ->> 'place_name', address = c ->> 'address', lat = nullif(p ->> 'lat', '')::float8, lng = nullif(p ->> 'lng', '')::float8,
         price = coalesce((p ->> 'price')::numeric, 0), price_note = c ->> 'price_note', capacity = nullif(p ->> 'capacity', '')::int,
         repeat_weekly = coalesce((p ->> 'repeat_weekly')::boolean, false),
         scope = case when p ->> 'scope' = 'building' and e.building_id is not null then 'building' else 'all' end,
         official = case when v_admin then coalesce((p ->> 'official')::boolean, e.official) else false end,
         cover_url = nullif(p ->> 'cover_url', ''),
         status = case when v_admin then e.status else 'pending' end, updated_at = now()
   where id = p_id;
  if not v_admin then
    perform public.notify_admins('🎉 Tədbir yenidən göndərildi', me.full_name || ': ' || (c ->> 'title'), jsonb_build_object('screen', 'admin_approvals', 'id', p_id));
  elsif e.status = 'published' then
    perform public.notify_users(array(select user_id from event_rsvps where event_id = p_id and user_id <> me.id),
      '✏️ Tədbir yeniləndi: ' || (c ->> 'title'), to_char(v_start at time zone 'Asia/Baku', 'DD.MM HH24:MI') || ' · ' || (c ->> 'place_name'),
      jsonb_build_object('screen', 'event', 'id', p_id));
  end if;
  return p_id;
end $$;
grant execute on function public.event_save(bigint, jsonb) to authenticated;

-- gəlirəm / bəlkə / imtina (null). Yer dolubsa gözləmə siyahısına düşür.
create or replace function public.event_rsvp(p_id bigint, p_status text) returns json
language plpgsql security definer set search_path = public as $$
declare e events; v_old text; v_going int; v_next uuid; v_new text;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  select * into e from events where id = p_id for update;
  if e.id is null or not public.event_visible(e) then raise exception 'Tədbir tapılmadı'; end if;
  if public.event_end(e) < now() then raise exception 'Tədbir artıq bitib'; end if;
  select status into v_old from event_rsvps where event_id = p_id and user_id = auth.uid();
  if p_status is null then
    delete from event_rsvps where event_id = p_id and user_id = auth.uid();
    v_new := null;
  else
    if p_status not in ('going', 'maybe') then raise exception 'Yanlış seçim'; end if;
    v_new := p_status;
    if p_status = 'going' and coalesce(v_old, '') <> 'going' and e.capacity is not null then
      select count(*) into v_going from event_rsvps where event_id = p_id and status = 'going';
      if v_going >= e.capacity then v_new := 'wait'; end if;
    end if;
    insert into event_rsvps(event_id, user_id, status) values (p_id, auth.uid(), v_new)
      on conflict (event_id, user_id) do update set status = excluded.status,
        created_at = case when event_rsvps.status = excluded.status then event_rsvps.created_at else now() end;
  end if;
  -- yer boşaldısa gözləmə siyahısında birinci olana ver
  if v_old = 'going' and coalesce(v_new, '') <> 'going' and e.capacity is not null then
    select user_id into v_next from event_rsvps where event_id = p_id and status = 'wait' order by created_at limit 1;
    if v_next is not null then
      update event_rsvps set status = 'going' where event_id = p_id and user_id = v_next;
      perform public.notify_users(array[v_next], '🎉 Yer boşaldı — siz gəlirsiniz!', e.title || ' · ' || to_char(e.starts_at at time zone 'Asia/Baku', 'DD.MM HH24:MI'),
        jsonb_build_object('screen', 'event', 'id', p_id));
    end if;
  end if;
  return json_build_object('my', v_new, 'going', (select count(*) from event_rsvps where event_id = p_id and status = 'going'));
end $$;
grant execute on function public.event_rsvp(bigint, text) to authenticated;

-- hər həftə avtomatik yazıl
create or replace function public.event_sub(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_id;
  if e.id is null or not e.repeat_weekly then raise exception 'Bu tədbir təkrarlanmır'; end if;
  if p_on then
    insert into event_series_subs(series_id, user_id) values (coalesce(e.series_id, e.id), auth.uid()) on conflict do nothing;
    if e.series_id is null then update events set series_id = e.id where id = e.id; end if;
  else
    delete from event_series_subs where series_id = coalesce(e.series_id, e.id) and user_id = auth.uid();
  end if;
end $$;
grant execute on function public.event_sub(bigint, boolean) to authenticated;

create or replace function public.event_rate(p_id bigint, p_stars int) returns void
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_id;
  if e.id is null then raise exception 'Tədbir tapılmadı'; end if;
  if e.starts_at > now() then raise exception 'Tədbir başlayandan sonra qiymətləndirmək olar'; end if;
  if p_stars not between 1 and 5 then raise exception 'Ulduz 1–5'; end if;
  update event_rsvps set stars = p_stars where event_id = p_id and user_id = auth.uid() and status = 'going';
  if not found then raise exception 'Yalnız gələnlər qiymətləndirə bilər'; end if;
end $$;
grant execute on function public.event_rate(bigint, int) to authenticated;

create or replace function public.event_comment(p_id bigint, p_body text, p_photo text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare e events; v_id bigint;
begin
  select * into e from events where id = p_id;
  if e.id is null or not (public.event_visible(e) or e.created_by = auth.uid() or public.is_admin()) then raise exception 'Tədbir tapılmadı'; end if;
  if coalesce(trim(p_body), '') = '' and p_photo is null then raise exception 'Mesaj boşdur'; end if;
  if length(coalesce(p_body, '')) > 1000 then raise exception 'Mesaj çox uzundur'; end if;
  insert into event_comments(event_id, user_id, body, photo_url) values (p_id, auth.uid(), nullif(trim(p_body), ''), p_photo) returning id into v_id;
  return v_id;
end $$;
grant execute on function public.event_comment(bigint, text, text) to authenticated;

create or replace function public.event_comments_list(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', c.id, 'body', c.body, 'photo', c.photo_url, 'at', c.created_at,
           'user_id', c.user_id, 'name', p.full_name, 'avatar', p.avatar_url, 'verified', coalesce(p.verified, false)) order by c.created_at), '[]'::json)
    from (select * from event_comments where event_id = p_id order by created_at desc limit 200) c
    left join profiles p on p.id = c.user_id;
$$;
grant execute on function public.event_comments_list(bigint) to authenticated;

-- təşkilatçı: ləğv et / sil (təsdiqlənməmiş)
create or replace function public.event_cancel(p_id bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_id for update;
  if e.id is null then raise exception 'Tədbir tapılmadı'; end if;
  if e.created_by is distinct from auth.uid() and not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if e.status in ('pending', 'changes', 'rejected') then
    delete from events where id = p_id;
    return;
  end if;
  update events set status = 'cancelled', admin_note = nullif(trim(coalesce(p_reason, '')), ''), repeat_weekly = false, updated_at = now() where id = p_id;
  perform public.notify_users(array(select user_id from event_rsvps where event_id = p_id and user_id <> auth.uid()),
    '❌ Tədbir ləğv olundu: ' || e.title, coalesce(nullif(trim(coalesce(p_reason, '')), ''), to_char(e.starts_at at time zone 'Asia/Baku', 'DD.MM HH24:MI')),
    jsonb_build_object('screen', 'event', 'id', p_id));
end $$;
grant execute on function public.event_cancel(bigint, text) to authenticated;

-- admin: təsdiqlə / rədd et / düzəliş istə
create or replace function public.admin_event_review(p_id bigint, p_action text, p_note text default null, p_official boolean default null) returns void
language plpgsql security definer set search_path = public as $$
declare e events; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  select * into e from events where id = p_id for update;
  if e.id is null then raise exception 'Tədbir tapılmadı'; end if;
  if p_action = 'approve' then
    update events set status = 'published', admin_note = null, approved_by = auth.uid(), approved_at = now(),
                      official = coalesce(p_official, official), updated_at = now() where id = p_id;
    perform public.notify_users(array[e.created_by], '✅ Tədbiriniz yayımlandı', e.title, jsonb_build_object('screen', 'event', 'id', p_id));
    if coalesce(p_official, e.official) then
      perform public.notify_users(array(select id from profiles where status = 'active' and id <> e.created_by
                                         and (e.scope = 'all' or building_id = e.building_id)),
        '📣 ' || e.title, to_char(e.starts_at at time zone 'Asia/Baku', 'DD.MM HH24:MI') || ' · ' || e.place_name,
        jsonb_build_object('screen', 'event', 'id', p_id));
    end if;
  elsif p_action in ('reject', 'changes') then
    if p_action = 'reject' and v_note is null then raise exception 'Səbəbi yazın'; end if;
    if p_action = 'changes' and v_note is null then raise exception 'Nəyi düzəltmək lazım olduğunu yazın'; end if;
    update events set status = case p_action when 'reject' then 'rejected' else 'changes' end, admin_note = v_note, updated_at = now() where id = p_id;
    perform public.notify_users(array[e.created_by],
      case p_action when 'reject' then '❌ Tədbir təklifi qəbul olunmadı' else '✏️ Tədbirdə düzəliş lazımdır' end,
      e.title || ' — ' || v_note, jsonb_build_object('screen', 'event', 'id', p_id));
  elsif p_action = 'cancel' then
    perform public.event_cancel(p_id, v_note);
  else
    raise exception 'Yanlış əməliyyat';
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'event_' || p_action, p_id::text, jsonb_build_object('note', v_note));
end $$;
grant execute on function public.admin_event_review(bigint, text, text, boolean) to authenticated;

create or replace function public.admin_events_pending() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return coalesce((select json_agg(public.event_json(e) order by e.created_at) from events e where e.status = 'pending'), '[]'::json);
end $$;
grant execute on function public.admin_events_pending() to authenticated;

do $$ begin
  drop trigger if exists guard_module_events on events;
end $$;

-- ═════════ Xidmət göstərənə şikayət + avtomatik blok ═════════
alter table profiles add column if not exists block_kind text;
alter table profiles add column if not exists block_note text;
alter table profiles add column if not exists blocked_at timestamptz;
alter table pros add column if not exists strikes_from timestamptz;

create or replace function public.guard_block() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and not public.is_sys() then
    new.block_kind := old.block_kind; new.block_note := old.block_note; new.blocked_at := old.blocked_at;
  end if;
  return new;
end $$;
drop trigger if exists guard_block on profiles;
create trigger guard_block before update on profiles for each row execute function public.guard_block();

create table if not exists pro_complaints (
  id          bigserial primary key,
  pro_id      uuid not null references profiles(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  request_id  bigint,
  reason      text not null,
  body        text,
  status      text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  admin_note  text,
  created_at  timestamptz not null default now(),
  unique (pro_id, user_id)
);
alter table pro_complaints enable row level security;
drop policy if exists pc_read on pro_complaints;
create policy pc_read on pro_complaints for select using (user_id = auth.uid() or public.is_admin());
grant select on pro_complaints to authenticated;

-- fərqli sakinlərin sayı: mənfi rəy (1–2 ulduz) və ya qüvvədə olan şikayət; admin blokdan çıxarandan sonrakılar sayılır
create or replace function public.pro_strikes(p_pro uuid) returns int
language sql stable security definer set search_path = public as $$
  with f as (select coalesce((select strikes_from from pros where user_id = p_pro), '-infinity'::timestamptz) t)
  select count(distinct u)::int from (
    select r.customer_id u from service_reviews r, f where r.pro_id = p_pro and r.stars <= 2 and r.status = 'published' and r.created_at > f.t
    union
    select c.user_id from pro_complaints c, f where c.pro_id = p_pro and c.status <> 'dismissed' and c.created_at > f.t
  ) x;
$$;

create or replace function public.pro_check_block(p_pro uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare cfg jsonb := public.cfg_json('pro_block'); v_lim int; v_n int; me profiles;
begin
  if not coalesce((cfg ->> 'on')::boolean, true) then return false; end if;
  v_lim := coalesce((cfg ->> 'limit')::int, 10);
  select * into me from profiles where id = p_pro;
  if me.id is null or me.status <> 'active' or me.role <> 'resident' then return false; end if;
  if not exists (select 1 from pros where user_id = p_pro) then return false; end if;
  v_n := public.pro_strikes(p_pro);
  if v_n < v_lim then return false; end if;
  perform public.sys_on();
  update profiles set status = 'blocked', block_kind = 'complaints', blocked_at = now(),
         block_note = v_n || ' sakindən şikayət / mənfi rəy' where id = p_pro;
  update pros set status = 'blocked', admin_note = 'Avtomatik: çoxlu şikayət (' || v_n || ')', updated_at = now() where user_id = p_pro;
  update service_offers set status = 'withdrawn' where pro_id = p_pro and status = 'sent';
  delete from push_tokens where user_id = p_pro;
  perform public.notify_admins('⛔ Xidmət göstərən avtomatik bloklandı', me.full_name || ' — ' || v_n || ' şikayət / mənfi rəy (hədd ' || v_lim || ')',
    jsonb_build_object('screen', 'admin_users', 'q', me.phone));
  insert into admin_log(admin_id, action, target, details) values (null, 'auto_block_pro', p_pro::text, jsonb_build_object('strikes', v_n, 'limit', v_lim));
  return true;
end $$;

create or replace function public.trg_pro_strike() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'service_reviews' then
    if new.stars <= 2 then perform public.pro_check_block(new.pro_id); end if;
  else
    perform public.pro_check_block(new.pro_id);
  end if;
  return null;
end $$;
drop trigger if exists pro_strike_reviews on service_reviews;
create trigger pro_strike_reviews after insert or update of stars, status on service_reviews for each row execute function public.trg_pro_strike();
drop trigger if exists pro_strike_complaints on pro_complaints;
create trigger pro_strike_complaints after insert or update of status on pro_complaints for each row execute function public.trg_pro_strike();

-- sakin şikayət edir (yalnız bu xidmət göstərənlə yazışıb və ya ondan təklif alıbsa)
create or replace function public.pro_complain(p_pro uuid, p_reason text, p_body text default null, p_request bigint default null) returns json
language plpgsql security definer set search_path = public as $$
declare me profiles; v_pro text;
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if p_pro = me.id then raise exception 'Özünüzə şikayət edə bilməzsiniz'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Səbəbi seçin'; end if;
  if not exists (select 1 from pros where user_id = p_pro) then raise exception 'Xidmət göstərən tapılmadı'; end if;
  if not (exists (select 1 from conversations c where (c.a = me.id and c.b = p_pro) or (c.b = me.id and c.a = p_pro))
          or exists (select 1 from service_offers o join service_requests r on r.id = o.request_id where o.pro_id = p_pro and r.customer_id = me.id)) then
    raise exception 'Şikayəti yalnız bu xidmət göstərənlə yazışan və ya ondan təklif alan sakin edə bilər';
  end if;
  insert into pro_complaints(pro_id, user_id, request_id, reason, body)
  values (p_pro, me.id, p_request, trim(p_reason), nullif(trim(coalesce(p_body, '')), ''))
  on conflict (pro_id, user_id) do update set reason = excluded.reason, body = excluded.body, request_id = coalesce(excluded.request_id, pro_complaints.request_id),
     status = 'open', created_at = now();
  select full_name into v_pro from profiles where id = p_pro;
  perform public.notify_admins('⚠️ Xidmət göstərənə şikayət', coalesce(v_pro, '') || ': ' || trim(p_reason), jsonb_build_object('screen', 'admin_users', 'id', p_pro));
  return json_build_object('ok', true);
end $$;
grant execute on function public.pro_complain(uuid, text, text, bigint) to authenticated;

-- admin: şikayətlər və saylar
create or replace function public.admin_pro_complaints(p_pro uuid) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object(
    'strikes', public.pro_strikes(p_pro),
    'limit', coalesce((public.cfg_json('pro_block') ->> 'limit')::int, 10),
    'on', coalesce((public.cfg_json('pro_block') ->> 'on')::boolean, true),
    'complaints', coalesce((select json_agg(json_build_object('id', c.id, 'reason', c.reason, 'body', c.body, 'status', c.status, 'at', c.created_at,
                    'user_id', c.user_id, 'name', p.full_name) order by c.created_at desc)
                  from pro_complaints c left join profiles p on p.id = c.user_id where c.pro_id = p_pro), '[]'::json),
    'bad_reviews', coalesce((select json_agg(json_build_object('id', r.id, 'stars', r.stars, 'comment', r.comment, 'at', r.created_at, 'name', p.full_name) order by r.created_at desc)
                  from service_reviews r left join profiles p on p.id = r.customer_id where r.pro_id = p_pro and r.stars <= 2 and r.status = 'published'), '[]'::json));
end $$;
grant execute on function public.admin_pro_complaints(uuid) to authenticated;

create or replace function public.admin_strikes() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return coalesce((select json_object_agg(user_id, n) from (select user_id, public.pro_strikes(user_id) n from pros) x where n > 0), '{}'::json);
end $$;
grant execute on function public.admin_strikes() to authenticated;

create or replace function public.admin_complaint_set(p_id bigint, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  if p_status not in ('open', 'resolved', 'dismissed') then raise exception 'Yanlış status'; end if;
  update pro_complaints set status = p_status, admin_note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
end $$;
grant execute on function public.admin_complaint_set(bigint, text, text) to authenticated;

-- blok/blokdan çıxar: səbəb saxlanır; şikayətə görə bloklanan blokdan çıxanda xidməti bərpa olunur və sayğac sıfırlanır
create or replace function public.admin_set_user_status(p_user uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t profiles; my_role text;
begin
  select role into my_role from profiles where id = auth.uid() and status = 'active';
  if my_role not in ('admin','superadmin') then raise exception 'İcazə yoxdur'; end if;
  if p_status not in ('active','blocked') then raise exception 'Yanlış status'; end if;
  select * into t from profiles where id = p_user;
  if t.id = auth.uid() then raise exception 'Özünüzü bloklaya bilməzsiniz'; end if;
  if t.role in ('admin','superadmin') and my_role <> 'superadmin' then raise exception 'Admini yalnız baş admin bloklaya bilər'; end if;
  perform public.sys_on();
  if p_status = 'blocked' then
    update profiles set status = 'blocked', block_kind = 'admin', block_note = nullif(trim(coalesce(p_reason, '')), ''), blocked_at = now() where id = p_user;
    update pros set status = 'blocked', admin_note = coalesce(nullif(trim(p_reason), ''), admin_note), updated_at = now()
     where user_id = p_user and status <> 'blocked';
    update service_offers set status = 'withdrawn' where pro_id = p_user and status = 'sent';
    update places set is_partner = false where owner_id = p_user;
    delete from push_tokens where user_id = p_user;
  else
    if t.block_kind = 'complaints' then
      update pros set status = 'approved', strikes_from = now(), admin_note = null, updated_at = now() where user_id = p_user and status = 'blocked';
      update pro_complaints set status = 'resolved' where pro_id = p_user and status = 'open';
    end if;
    update profiles set status = 'active', block_kind = null, block_note = null, blocked_at = null where id = p_user;
  end if;
end $$;
grant execute on function public.admin_set_user_status(uuid, text, text) to authenticated;

-- tətbiq üçün açarlar (tədbir açarları ilə)
create or replace function public.modules() returns json
language sql stable security definer set search_path = public as $$
  select (
    (select jsonb_object_agg(k, public.module_on(k)) from unnest(public.module_keys()) k)
    || jsonb_build_object(
      'estate', public.estate_on('estate') or coalesce(public.is_admin(), false) and public.estate_mode('estate') = 'admin',
      'auto', public.estate_on('auto') or coalesce(public.is_admin(), false) and public.estate_mode('auto') = 'admin',
      'part', public.estate_on('part') or coalesce(public.is_admin(), false) and public.estate_mode('part') = 'admin',
      'post_listing', public.can_post_listing(),
      'order_open', case when public.module_on('orders') then public.order_open_count() else 0 end,
      'events_post', public.events_post_on() or coalesce(public.is_admin(), false),
      'events_today', case when public.module_on('events') then (select count(*) from events e
          where public.event_visible(e) and public.event_end(e) > now()
            and (e.starts_at at time zone 'Asia/Baku')::date = (now() at time zone 'Asia/Baku')::date) else 0 end)
  )::json;
$$;
grant execute on function public.modules() to anon, authenticated;

-- admin sayğacları: tədbir və şikayət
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
    'auto_blocked', (select count(*) from profiles where status = 'blocked' and block_kind = 'complaints'));
end $$;
grant execute on function public.admin_counts() to authenticated;

-- admin: şikayətlər paneli
create or replace function public.admin_complaints_list() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object(
    'complaints', coalesce((select json_agg(json_build_object('id', c.id, 'pro_id', c.pro_id, 'pro_name', pp.full_name, 'pro_phone', pp.phone,
                     'user_id', c.user_id, 'user_name', u.full_name, 'reason', c.reason, 'body', c.body, 'status', c.status, 'at', c.created_at,
                     'strikes', public.pro_strikes(c.pro_id)) order by (c.status = 'open') desc, c.created_at desc)
                   from (select * from pro_complaints order by created_at desc limit 300) c
                   left join profiles pp on pp.id = c.pro_id left join profiles u on u.id = c.user_id), '[]'::json),
    'blocked', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'note', p.block_note, 'at', p.blocked_at,
                     'strikes', public.pro_strikes(p.id)) order by p.blocked_at desc)
                   from profiles p where p.status = 'blocked' and p.block_kind = 'complaints'), '[]'::json),
    'top', coalesce((select json_agg(x order by x.n desc) from (
                   select pr.user_id id, p.full_name name, public.pro_strikes(pr.user_id) n from pros pr join profiles p on p.id = pr.user_id
                    where p.status = 'active') x where x.n > 0), '[]'::json));
end $$;
grant execute on function public.admin_complaints_list() to authenticated;
