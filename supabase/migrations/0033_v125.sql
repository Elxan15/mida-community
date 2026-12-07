-- v1.25: problemdə "zəifdir" · baxış statistikası · xəta qeydi · serverdən tədbir xatırlatması · bölmə statistikası

-- ═════════ 1. Problem: yoxdur / zəifdir ═════════
alter table incidents add column if not exists weak boolean not null default false;
create or replace function public.trg_incident_weak() returns trigger
language plpgsql as $$
begin
  new.weak := coalesce(new.title, '') ~* '(zəif|zeyif|zeif|az gəlir|az gelir|gedib.?gəlir|gedib.?gelir|təzyiq|tezyiq|yavaş|yavas|nasaz)'
           or (coalesce(new.title, '') = '' and coalesce(new.note, '') ~* '^[^\n]{0,60}(zəif|zeyif|az gəlir|gedib.?gəlir)');
  return new;
end $$;
drop trigger if exists incident_weak on incidents;
create trigger incident_weak before insert or update of title, note on incidents for each row execute function public.trg_incident_weak();
update incidents set title = title where status in ('pending', 'active');

-- ═════════ 2. Baxış statistikası: icma paylaşımları və elanlar ═════════
create table if not exists content_views (
  target  text not null check (target in ('post', 'ann')),
  item_id bigint not null,
  user_id uuid not null references profiles(id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (target, item_id, user_id)
);
create index if not exists content_views_item on content_views(target, item_id, at desc);
alter table content_views enable row level security;
drop policy if exists cv_admin on content_views;
create policy cv_admin on content_views for select using (public.is_admin());

create or replace function public.content_view(p_target text, p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_area int; v_reach int; v_likes int := 0; v_dis int := 0; v_com int := 0;
begin
  if p_target = 'post' then
    select author_id, area_id, likes_count, coalesce(dislikes_count, 0), comments_count into v_owner, v_area, v_likes, v_dis, v_com from posts where id = p_id;
    if not found then raise exception 'Tapılmadı'; end if;
  elsif p_target = 'ann' then
    select created_by, area_id into v_owner, v_area from announcements where id = p_id;
    if not found then raise exception 'Tapılmadı'; end if;
    select count(*) into v_com from ann_comments where ann_id = p_id;
    select count(*) filter (where value = 1), count(*) filter (where value = -1) into v_likes, v_dis from reactions where target = 'ann' and target_id = p_id;
  else
    raise exception 'Yanlış növ';
  end if;
  if auth.uid() is not null and auth.uid() is distinct from v_owner then
    insert into content_views(target, item_id, user_id) values (p_target, p_id, auth.uid()) on conflict do nothing;
  end if;
  select count(*) into v_reach from profiles where status = 'active' and (v_area is null or area_id = v_area);
  return json_build_object(
    'views', (select count(*) from content_views where target = p_target and item_id = p_id),
    'reach', v_reach, 'likes', v_likes, 'dislikes', v_dis, 'comments', v_com,
    'viewers', case when auth.uid() = v_owner or public.is_admin() then
      (select coalesce(json_agg(json_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'at', v.at) order by v.at desc), '[]'::json)
         from (select * from content_views where target = p_target and item_id = p_id order by at desc limit 300) v join profiles p on p.id = v.user_id)
    end);
end $$;
grant execute on function public.content_view(text, bigint) to authenticated;

-- ═════════ 3. Tətbiq xətaları (çökmə izləmə) ═════════
create table if not exists app_errors (
  id       bigserial primary key,
  user_id  uuid references profiles(id) on delete set null,
  at       timestamptz not null default now(),
  message  text not null,
  stack    text,
  screen   text,
  version  text,
  platform text,
  fatal    boolean not null default false,
  sig      text
);
create index if not exists app_errors_at on app_errors(at desc);
create index if not exists app_errors_sig on app_errors(sig, at desc);
alter table app_errors enable row level security;
drop policy if exists ae_admin on app_errors;
create policy ae_admin on app_errors for select using (public.is_admin());
drop policy if exists ae_admin_del on app_errors;
create policy ae_admin_del on app_errors for delete using (public.is_admin());
grant select, delete on app_errors to authenticated;

create or replace function public.log_app_error(p_message text, p_stack text default null, p_screen text default null,
  p_version text default null, p_platform text default null, p_fatal boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare v_sig text := md5(left(coalesce(p_message, ''), 200) || coalesce(p_version, ''));
begin
  if coalesce(trim(p_message), '') = '' then return; end if;
  -- eyni istifadəçidən eyni xəta 10 dəqiqədə bir dəfə
  if exists (select 1 from app_errors where sig = v_sig and user_id is not distinct from auth.uid() and at > now() - interval '10 minutes') then return; end if;
  -- sel olmasın: istifadəçi başına saatda 30
  if auth.uid() is not null and (select count(*) from app_errors where user_id = auth.uid() and at > now() - interval '1 hour') >= 30 then return; end if;
  insert into app_errors(user_id, message, stack, screen, version, platform, fatal, sig)
  values (auth.uid(), left(p_message, 1000), left(p_stack, 4000), left(p_screen, 200), left(p_version, 20), left(p_platform, 20), coalesce(p_fatal, false), v_sig);
  if p_fatal and not exists (select 1 from app_errors where sig = v_sig and at > now() - interval '6 hours' and at < now() - interval '1 second') then
    perform public.notify_admins('🐞 Tətbiq çökdü', left(p_message, 140) || coalesce(' · ' || p_screen, ''), jsonb_build_object('screen', 'admin_errors'));
  end if;
end $$;
grant execute on function public.log_app_error(text, text, text, text, text, boolean) to anon, authenticated;

create or replace function public.admin_errors(p_days int default 7) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object(
    'total', (select count(*) from app_errors where at > now() - make_interval(days => p_days)),
    'fatal', (select count(*) from app_errors where fatal and at > now() - make_interval(days => p_days)),
    'users', (select count(distinct user_id) from app_errors where at > now() - make_interval(days => p_days)),
    'groups', coalesce((select json_agg(x order by x.last desc) from (
        select sig, max(message) message, max(screen) screen, max(version) version, bool_or(fatal) fatal, count(*) n,
               count(distinct user_id) users, max(at) last, min(at) first,
               (array_agg(stack order by at desc))[1] stack,
               (array_agg(platform order by at desc))[1] platform
          from app_errors where at > now() - make_interval(days => p_days)
         group by sig order by max(at) desc limit 50) x), '[]'::json));
end $$;
grant execute on function public.admin_errors(int) to authenticated;

-- ═════════ 4. Tədbir xatırlatması serverdən (1 saat əvvəl) ═════════
alter table event_rsvps add column if not exists reminded_at timestamptz;
alter table event_rsvps add column if not exists remind boolean not null default true;

create or replace function public.events_send_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare e record; n int := 0; v uuid[];
begin
  perform public.events_roll();
  for e in select * from events where status = 'published'
             and starts_at between now() + interval '40 minutes' and now() + interval '75 minutes'
  loop
    v := array(select user_id from event_rsvps where event_id = e.id and status = 'going' and remind and reminded_at is null);
    if array_length(v, 1) > 0 then
      perform public.notify_users(v, '⏰ ' || e.title || ' — 1 saata başlayır',
        to_char(e.starts_at at time zone 'Asia/Baku', 'HH24:MI') || ' · ' || e.place_name || case when e.price > 0 then ' · ' || e.price::text || ' ₼' else ' · pulsuz' end,
        jsonb_build_object('screen', 'event', 'id', e.id, 'cat', 'system'));
      update event_rsvps set reminded_at = now() where event_id = e.id and user_id = any(v);
      n := n + array_length(v, 1);
    end if;
  end loop;
  return n;
end $$;

create or replace function public.event_set_remind(p_id bigint, p_on boolean) returns void
language sql security definer set search_path = public as $$
  update event_rsvps set remind = p_on where event_id = p_id and user_id = auth.uid();
$$;
grant execute on function public.event_set_remind(bigint, boolean) to authenticated;

do $$ begin
  begin perform cron.unschedule('mida_event_remind'); exception when others then null; end;
  perform cron.schedule('mida_event_remind', '*/10 * * * *', 'select public.events_send_reminders()');
exception when others then raise notice 'cron.schedule alınmadı: %', sqlerrm;
end $$;

-- tədbir: mənim xatırlatma seçimim
create or replace function public.event_json(e events) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(e) || jsonb_build_object(
    'going', (select count(*) from event_rsvps r where r.event_id = e.id and r.status = 'going'),
    'maybe', (select count(*) from event_rsvps r where r.event_id = e.id and r.status = 'maybe'),
    'waiting', (select count(*) from event_rsvps r where r.event_id = e.id and r.status = 'wait'),
    'my', (select r.status from event_rsvps r where r.event_id = e.id and r.user_id = auth.uid()),
    'my_stars', (select r.stars from event_rsvps r where r.event_id = e.id and r.user_id = auth.uid()),
    'my_remind', coalesce((select r.remind from event_rsvps r where r.event_id = e.id and r.user_id = auth.uid()), true),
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

-- ═════════ 5. Bölmələr üzrə istifadə ═════════
create table if not exists section_views (
  id      bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  section text not null,
  at      timestamptz not null default now()
);
create index if not exists section_views_at on section_views(at);
create index if not exists section_views_user on section_views(user_id, section, at desc);
alter table section_views enable row level security;
drop policy if exists sv_admin on section_views;
create policy sv_admin on section_views for select using (public.is_admin());

create or replace function public.log_section(p_section text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(p_section, '') = '' then return; end if;
  if exists (select 1 from section_views where user_id = auth.uid() and section = p_section and at > now() - interval '15 minutes') then return; end if;
  insert into section_views(user_id, section) values (auth.uid(), left(p_section, 40));
exception when foreign_key_violation then null;
end $$;
grant execute on function public.log_section(text) to authenticated;

create or replace function public.admin_sections(p_days int default 30) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return coalesce((select json_agg(x order by x.users desc, x.views desc) from (
    select section, count(*) views, count(distinct user_id) users,
           count(*) filter (where at > now() - interval '24 hours') today
      from section_views where at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 180)))
     group by section) x), '[]'::json);
end $$;
grant execute on function public.admin_sections(int) to authenticated;
CREATE OR REPLACE FUNCTION public.incident_feed()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_conf int := greatest(1, public.auto_int('incident_confirm_threshold'));
  v_mass int := greatest(2, public.auto_int('incident_mass_threshold'));
  v_cmin int := greatest(2, public.auto_int('incident_cluster_min'));
  v_green int := greatest(1, public.auto_num('incident_green_hours', 2));
  v_items json; v_clusters json;
begin
  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where i.status in ('pending', 'active')
       and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now())
  ), cl as (
    select kind, area_id from base where scope = 'building' and area_id is not null and kind <> 'diger'
     group by kind, area_id having count(distinct building_id) >= v_cmin
  ), lv as (
    select b.*,
      case when b.confirm_count >= v_mass or b.mass_at is not null
                or exists (select 1 from cl where cl.kind = b.kind and cl.area_id = b.area_id and b.scope = 'building') then 'mass'
           when b.status = 'active' then 'confirmed'
           else 'signal' end as level,
      exists (select 1 from incident_reports r where r.incident_id = b.id and r.user_id = auth.uid() and r.type = 'down') as mine,
      exists (select 1 from incident_reports r where r.incident_id = b.id and r.user_id = auth.uid() and r.type = 'restored') as mine_up
    from base b
  )
  select coalesce(json_agg(json_build_object(
      'id', id, 'kind', kind, 'scope', scope, 'area_id', area_id, 'building_id', building_id,
      'title', case when status = 'active' then title end, 'status', status, 'level', level,
      'confirm_count', confirm_count, 'restored_count', restored_count, 'comments_count', comments_count,
      'eta', eta, 'admin_message', admin_message, 'created_at', created_at, 'last_report_at', seen, 'mine', mine,
      'mine_up', mine_up, 'created_by', created_by, 'weak', coalesce(weak, false))
    order by case level when 'mass' then 0 when 'confirmed' then 1 else 2 end, confirm_count desc, seen desc), '[]'::json)
    into v_items from lv;

  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where i.scope = 'building' and i.building_id is not null and i.kind <> 'diger'
       and ((i.status in ('pending', 'active')
             and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now()))
         or (i.status = 'resolved' and i.resolved_at > now() - make_interval(hours => v_green)))
  ), per_b as (
    select kind, building_id, max(area_id) area_id, sum(confirm_count) n, sum(restored_count) up, max(seen) seen,
           (array_agg(id order by (status = 'resolved'), confirm_count desc, seen desc))[1] incident_id,
           bool_or(status = 'active') active,
           bool_and(status = 'resolved') green,
           bool_and(coalesce(weak, false)) weak,
           bool_or(exists (select 1 from incident_reports r where r.incident_id = base.id and r.user_id = auth.uid() and r.type = 'down')) mine,
           bool_or(exists (select 1 from incident_reports r where r.incident_id = base.id and r.user_id = auth.uid() and r.type = 'restored')) mine_up
      from base group by kind, building_id
  )
  select coalesce(json_agg(json_build_object('kind', kind, 'area_id', area_id, 'area_ids', area_ids, 'buildings', n_b, 'reports', reports,
                                             'green', n_green, 'yellow', n_yellow,
                                             'building_ids', b_ids, 'last_report_at', seen, 'items', items, 'weak', all_weak) order by (n_b - n_green) desc, reports desc), '[]'::json)
    into v_clusters
    from (select kind, min(area_id) area_id, array_agg(distinct area_id) area_ids, count(*) n_b, sum(n) reports,
                 count(*) filter (where green) n_green, count(*) filter (where not green and up > 0) n_yellow,
                 array_agg(building_id order by n desc) b_ids, max(seen) seen, bool_and(weak) filter (where not green) all_weak,
                 json_agg(json_build_object('building_id', building_id, 'area_id', area_id, 'n', n, 'up', up, 'incident_id', incident_id,
                                            'active', active, 'weak', weak, 'mine', mine, 'mine_up', mine_up, 'last_report_at', seen,
                                            'state', case when green then 'green' when up > 0 then 'yellow' else 'red' end)
                          order by area_id, building_id) items
            from per_b group by kind
          having count(*) >= 2 and bool_or(not green)) t;

  return json_build_object('items', v_items, 'clusters', v_clusters,
    'cfg', json_build_object('confirm', v_conf, 'mass', v_mass, 'cluster_min', v_cmin));
end $function$

;
