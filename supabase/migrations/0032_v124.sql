-- v1.24: bütün bildirişlər standart açıq · icmada hər paylaşım bildiriş göndərir · istifadə statistikası

-- ═════════ 1. Bildirişlər: hamıda hamısı açıq ═════════
-- (sakinlər istəsə sonra Bildiriş ayarlarından söndürə bilər; boş = hamısı açıq)
update profiles set notif_prefs = '{}'::jsonb where notif_prefs is distinct from '{}'::jsonb;

-- ═════════ 2. İcma: hər növ paylaşım kompleksdəki sakinlərə bildiriş göndərir ═════════
create or replace function public.post_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid[]; v_cx int; v_who text; v_title text; v_body text;
begin
  if new.status <> 'active' then return null; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return null; end if;
  if tg_op = 'UPDATE' and old.status <> 'pending' then return null; end if;
  select complex_id into v_cx from profiles where id = new.author_id;
  v_who := coalesce(public.first_name_of(new.author_id), 'Qonşunuz');
  v := array(select id from profiles where status = 'active' and id <> new.author_id
              and (v_cx is null or complex_id is null or complex_id = v_cx)
              and (new.kind <> 'komek' or new.area_id is null or area_id = new.area_id));
  v_title := case new.kind
    when 'komek' then '🤝 Qonşuya kömək lazımdır'
    when 'itdi' then '🔎 İtib: ' || coalesce(nullif(new.title, ''), 'əşya')
    when 'tapildi' then '✅ Tapılıb: ' || coalesce(nullif(new.title, ''), 'əşya')
    when 'paylas' then '🎁 ' || v_who || ' paylaşma rəfinə qoydu'
    else '💬 ' || v_who || ' icmada yazdı' end;
  v_body := left(coalesce(case when new.kind in ('itdi', 'tapildi') then nullif(new.body, '') end,
                          nullif(new.title, ''), new.body, ''), 180);
  perform public.notify_users(v, v_title, v_body, jsonb_build_object('screen', 'post', 'id', new.id, 'cat', 'community'));
  return null;
end $$;

-- ═════════ 3. İstifadə statistikası ═════════
create table if not exists app_opens (
  id       bigserial primary key,
  user_id  uuid not null references profiles(id) on delete cascade,
  at       timestamptz not null default now(),
  platform text,
  version  text,
  source   text not null default 'app'
);
create index if not exists app_opens_at_idx on app_opens(at);
create index if not exists app_opens_user_idx on app_opens(user_id, at);
alter table app_opens enable row level security;
drop policy if exists app_opens_admin on app_opens;
create policy app_opens_admin on app_opens for select using (public.is_admin());

-- eyni adamın 10 dəqiqə içində təkrar açması bir dəfə sayılır
create or replace function public.log_open(p_user uuid, p_platform text, p_version text, p_source text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  if exists (select 1 from app_opens where user_id = p_user and at > now() - interval '10 minutes') then return; end if;
  insert into app_opens(user_id, platform, version, source) values (p_user, left(p_platform, 20), left(p_version, 20), p_source);
exception when foreign_key_violation then null;
end $$;

-- tətbiq açılanda (yeni versiyalardan)
create or replace function public.app_open(p_platform text default null, p_version text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.log_open(auth.uid(), p_platform, p_version, 'app');
end $$;
grant execute on function public.app_open(text, text) to authenticated;

-- köhnə versiyalar da sayılsın: tətbiq hər açılanda push tokenini yeniləyir
create or replace function public.trg_push_open() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.log_open(new.user_id, new.platform, null, 'push');
  return null;
end $$;
drop trigger if exists push_open on push_tokens;
create trigger push_open after insert or update on push_tokens for each row execute function public.trg_push_open();

-- keçmiş üçün: giriş sessiyalarının yenilənməsi (Supabase auth) — oxumaq mümkün olmasa sakitcə keçir
create or replace function public.usage_events(p_from timestamptz)
returns table(user_id uuid, at timestamptz, platform text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query select o.user_id, o.at, o.platform from app_opens o where o.at >= p_from;
  begin
    return query execute
      'select r.user_id::uuid, r.created_at, null::text from auth.refresh_tokens r
        join public.profiles p on p.id = r.user_id::uuid where r.created_at >= $1'
      using p_from;
  exception when others then null;
  end;
  begin
    return query execute
      'select s.user_id, s.created_at, null::text from auth.sessions s
        join public.profiles p on p.id = s.user_id where s.created_at >= $1'
      using p_from;
  exception when others then null;
  end;
end $$;

create or replace function public.admin_usage(p_days int default 30) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_days int := greatest(1, least(coalesce(p_days, 30), 180));
        v_today date := (now() at time zone 'Asia/Baku')::date;
        v_from timestamptz := ((v_today - (v_days - 1))::timestamp at time zone 'Asia/Baku');
        r json;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  with ev as (
    select e.user_id, e.at, e.platform, (e.at at time zone 'Asia/Baku')::date d,
           -- 30 dəqiqəlik pəncərə = bir "açılış"
           date_trunc('hour', e.at) + floor(extract(minute from e.at) / 30) * interval '30 minutes' slot
      from public.usage_events(v_from) e
  ),
  ses as (select distinct user_id, d, slot from ev),
  per_user as (
    select user_id, count(distinct d) days, count(*) opens, max(slot) last_at
      from ses group by user_id
  ),
  days as (select generate_series(v_today - (v_days - 1), v_today, interval '1 day')::date d)
  select json_build_object(
    'days', v_days,
    'today', json_build_object(
       'users', (select count(distinct user_id) from ses where d = v_today),
       'opens', (select count(*) from ses where d = v_today),
       'new', (select count(*) from profiles where (created_at at time zone 'Asia/Baku')::date = v_today)),
    'yesterday_users', (select count(distinct user_id) from ses where d = v_today - 1),
    'period', json_build_object(
       'users', (select count(*) from per_user),
       'opens', (select coalesce(sum(opens), 0) from per_user),
       'avg_dau', (select round(coalesce(avg(n), 0)::numeric, 1) from (select count(distinct s.user_id) n from days left join ses s on s.d = days.d group by days.d) x),
       'wau', (select count(distinct user_id) from ses where d > v_today - 7),
       'new', (select count(*) from profiles where created_at >= v_from),
       'once', (select count(*) from per_user where opens = 1),
       'one_day', (select count(*) from per_user where days = 1),
       'returning', (select count(*) from per_user where days >= 2)),
    'registered', (select count(*) from profiles where status = 'active'),
    'never', (select count(*) from profiles p where p.status = 'active' and not exists (select 1 from per_user u where u.user_id = p.id)),
    'daily', (select json_agg(json_build_object('d', days.d,
                 'users', (select count(distinct user_id) from ses where ses.d = days.d),
                 'opens', (select count(*) from ses where ses.d = days.d),
                 'new', (select count(*) from profiles where (created_at at time zone 'Asia/Baku')::date = days.d)) order by days.d) from days),
    'freq', json_build_object(
       'd1', (select count(*) from per_user where days = 1),
       'd2_3', (select count(*) from per_user where days between 2 and 3),
       'd4_9', (select count(*) from per_user where days between 4 and 9),
       'd10', (select count(*) from per_user where days >= 10)),
    'hours', (select json_agg(n order by h) from (select h, (select count(*) from ses where extract(hour from slot at time zone 'Asia/Baku') = h) n
                from generate_series(0, 23) h) x),
    'top', (select coalesce(json_agg(json_build_object('id', u.user_id, 'name', p.full_name, 'phone', p.phone, 'days', u.days, 'opens', u.opens, 'last', u.last_at)
                 order by u.days desc, u.opens desc), '[]'::json)
              from (select * from per_user order by days desc, opens desc limit 40) u join profiles p on p.id = u.user_id),
    'once_list', (select coalesce(json_agg(json_build_object('id', u.user_id, 'name', p.full_name, 'phone', p.phone, 'last', u.last_at) order by u.last_at desc), '[]'::json)
              from (select * from per_user where days = 1 order by last_at desc limit 40) u join profiles p on p.id = u.user_id),
    'platform', json_build_object(
       'ios', (select count(distinct user_id) from push_tokens where platform = 'ios'),
       'android', (select count(distinct user_id) from push_tokens where platform = 'android')),
    'push', json_build_object(
       'with_token', (select count(distinct t.user_id) from push_tokens t join profiles p on p.id = t.user_id and p.status = 'active'),
       'prefs_off', (select count(*) from profiles p where p.status = 'active' and exists (select 1 from jsonb_each_text(coalesce(p.notif_prefs, '{}'::jsonb)) x where x.value = 'false')),
       'sent_24h', (select count(*) from notifications where created_at > now() - interval '24 hours'),
       'tracking_since', (select min(at) from app_opens))
  ) into r;
  return r;
end $$;
grant execute on function public.admin_usage(int) to authenticated;

-- push göndərişinin nəticəsi (Expo cavabları) — xəta varsa admin görsün
create or replace function public.admin_push_health() returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  begin
    execute $q$
      select json_build_object(
        'total', count(*),
        'ok', count(*) filter (where status_code = 200 and coalesce(content, '') not like '%"status":"error"%'),
        'errors', count(*) filter (where status_code <> 200 or content like '%"status":"error"%' or error_msg is not null),
        'last_errors', (select coalesce(json_agg(x), '[]'::json) from (
            select created, status_code, left(coalesce(error_msg, content), 300) msg from net._http_response
             where (status_code <> 200 or content like '%"status":"error"%' or error_msg is not null)
             order by created desc limit 5) x))
      from net._http_response where created > now() - interval '24 hours'$q$ into r;
  exception when others then
    r := json_build_object('unavailable', true, 'reason', sqlerrm);
  end;
  return r;
end $$;
grant execute on function public.admin_push_health() to authenticated;
