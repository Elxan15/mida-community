-- Hər imkanın ayrıca mini turu: admin seçilmiş adamlara və ya istifadə etməyənlərə göndərir, statistika
create table if not exists public.mini_tours (
  id bigserial primary key,
  key text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  sent_by uuid,
  sent_at timestamptz,
  opened_at timestamptz,
  tried_at timestamptz
);
create index if not exists mini_tours_key_user on public.mini_tours(key, user_id);
alter table public.mini_tours enable row level security;
revoke all on public.mini_tours from anon, authenticated;

-- açar → bölmə (section_views) — «hələ istifadə etməyənlər» üçün
create or replace function public.mini_tour_section(p_key text) returns text
language sql immutable as $$
  select case p_key
    when 'problem' then 'problems' when 'services' then 'services' when 'order' then 'orders' when 'hall' then 'hall'
    when 'pets' then 'pets' when 'assistant' then 'ai' when 'ask' then 'ask' when 'remind' then 'reminders'
    when 'market' then 'estate' when 'rides' then 'rides' when 'events' then 'events' when 'card' then 'card'
    when 'level' then 'bonus' when 'poll' then 'poll' when 'partner' then 'partner' when 'pro' then 'services'
    when 'community' then 'community' else null end
$$;

create or replace function public.mini_tour_missing(p_key text) returns uuid[]
language sql stable security definer set search_path = public as $$
  select array(
    select p.id from profiles p
     where p.status = 'active' and not coalesce(p.staff_only, false)
       and not exists (select 1 from mini_tours m where m.user_id = p.id and m.key = p_key and m.opened_at is not null)
       and case
         when p_key = 'proreg' then not exists (select 1 from pros x where x.user_id = p.id)
         when p_key = 'pets' then not exists (select 1 from pets x where x.owner_id = p.id)
         when public.mini_tour_section(p_key) is not null
           then not exists (select 1 from section_views v where v.user_id = p.id and v.section = public.mini_tour_section(p_key))
         else true end)
$$;
revoke execute on function public.mini_tour_missing(text) from public, anon, authenticated;

create or replace function public.admin_minitour_send(p_key text, p_title text, p_body text, p_mode text default 'users', p_users uuid[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_users uuid[];
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if p_key !~ '^[a-z]{2,20}$' then raise exception 'Naməlum tur'; end if;
  v_users := case when p_mode = 'missing' then public.mini_tour_missing(p_key)
                  when p_mode = 'all' then array(select id from profiles where status = 'active' and not coalesce(staff_only, false))
                  else coalesce(p_users, '{}') end;
  if coalesce(array_length(v_users, 1), 0) = 0 then return 0; end if;
  insert into mini_tours(key, user_id, sent_by, sent_at) select p_key, u, auth.uid(), now() from unnest(v_users) u;
  return public.notify_users(v_users, left(coalesce(nullif(trim(p_title), ''), 'Qısa tanışlıq'), 80), left(coalesce(nullif(trim(p_body), ''), 'Açın — 30 saniyədə göstərək'), 200),
    jsonb_build_object('screen', 'go', 'route', '/tour?only=' || p_key, 'cat', 'system'));
end $$;

create or replace function public.minitour_seen(p_key text, p_tried boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if auth.uid() is null or p_key !~ '^[a-z]{2,20}$' then return; end if;
  select id into v_id from mini_tours where user_id = auth.uid() and key = p_key order by coalesce(sent_at, opened_at) desc nulls last limit 1;
  if v_id is null then
    insert into mini_tours(key, user_id, opened_at, tried_at) values (p_key, auth.uid(), now(), case when p_tried then now() end);
  else
    update mini_tours set opened_at = coalesce(opened_at, now()), tried_at = case when p_tried then coalesce(tried_at, now()) else tried_at end where id = v_id;
  end if;
end $$;

create or replace function public.admin_minitour_stats() returns json
language plpgsql security definer set search_path = public as $$
declare k text; r json := '{}'::json; o jsonb := '{}'::jsonb;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  foreach k in array array['problem','services','order','pro','hall','community','pets','assistant','ask','remind','market','rides','events','card','level','poll','notif','partner','proreg'] loop
    o := o || jsonb_build_object(k, jsonb_build_object(
      'sent', (select count(*) from mini_tours where key = k and sent_at is not null),
      'opened', (select count(*) from mini_tours where key = k and opened_at is not null),
      'tried', (select count(*) from mini_tours where key = k and tried_at is not null),
      'missing', coalesce(array_length(public.mini_tour_missing(k), 1), 0)));
  end loop;
  return o::json;
end $$;

-- versiyalar: hər adamın son açdığı versiya (son 60 gün)
create or replace function public.admin_versions() returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return coalesce((select json_agg(x order by x.platform, x.users desc) from (
    select platform, coalesce(version, '?') version, count(*) users, max(at) last_at
      from (select distinct on (user_id) user_id, platform, version, at from app_opens
             where user_id is not null and at > now() - interval '60 days' and platform in ('ios', 'android')
             order by user_id, at desc) t
     group by 1, 2) x), '[]'::json);
end $$;

grant execute on function public.admin_minitour_send(text, text, text, text, uuid[]), public.minitour_seen(text, boolean),
  public.admin_minitour_stats(), public.admin_versions() to authenticated;
revoke execute on function public.admin_minitour_send(text, text, text, text, uuid[]), public.minitour_seen(text, boolean),
  public.admin_minitour_stats(), public.admin_versions() from anon;
