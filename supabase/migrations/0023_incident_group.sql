-- 0023 (v1.13): eyni problem bütün ərazilərdə TƏK başlıq; yeni avtomatlaşdırmalar

-- ═══ 1. Lent: klaster növ üzrə (bütün ərazilər birlikdə) ═══
create or replace function public.incident_feed() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  v_conf int := greatest(1, public.auto_int('incident_confirm_threshold'));
  v_mass int := greatest(2, public.auto_int('incident_mass_threshold'));
  v_cmin int := greatest(2, public.auto_int('incident_cluster_min'));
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
      exists (select 1 from incident_reports r where r.incident_id = b.id and r.user_id = auth.uid() and r.type = 'down') as mine
    from base b
  )
  select coalesce(json_agg(json_build_object(
      'id', id, 'kind', kind, 'scope', scope, 'area_id', area_id, 'building_id', building_id,
      'title', case when status = 'active' then title end, 'status', status, 'level', level,
      'confirm_count', confirm_count, 'restored_count', restored_count, 'comments_count', comments_count,
      'eta', eta, 'admin_message', admin_message, 'created_at', created_at, 'last_report_at', seen, 'mine', mine,
      'created_by', created_by)
    order by case level when 'mass' then 0 when 'confirmed' then 1 else 2 end, confirm_count desc, seen desc), '[]'::json)
    into v_items from lv;

  -- eyni növ problem 2+ binada (ərazidən asılı olmayaraq) → bir başlıq
  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where i.scope = 'building' and i.building_id is not null and i.kind <> 'diger' and i.status in ('pending', 'active')
       and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now())
  ), per_b as (
    select kind, building_id, max(area_id) area_id, sum(confirm_count) n, max(seen) seen,
           (array_agg(id order by confirm_count desc, seen desc))[1] incident_id,
           bool_or(status = 'active') active,
           bool_or(exists (select 1 from incident_reports r where r.incident_id = base.id and r.user_id = auth.uid() and r.type = 'down')) mine
      from base group by kind, building_id
  )
  select coalesce(json_agg(json_build_object('kind', kind, 'area_id', area_id, 'area_ids', area_ids, 'buildings', n_b, 'reports', reports,
                                             'building_ids', b_ids, 'last_report_at', seen, 'items', items) order by reports desc, n_b desc), '[]'::json)
    into v_clusters
    from (select kind, min(area_id) area_id, array_agg(distinct area_id) area_ids, count(*) n_b, sum(n) reports,
                 array_agg(building_id order by n desc) b_ids, max(seen) seen,
                 json_agg(json_build_object('building_id', building_id, 'area_id', area_id, 'n', n, 'incident_id', incident_id,
                                            'active', active, 'mine', mine, 'last_report_at', seen) order by area_id, n desc) items
            from per_b group by kind having count(*) >= 2) t;

  return json_build_object('items', v_items, 'clusters', v_clusters,
    'cfg', json_build_object('confirm', v_conf, 'mass', v_mass, 'cluster_min', v_cmin));
end $$;
grant execute on function public.incident_feed() to authenticated;

-- ═══ 2. Avtomatlaşdırmalar ═══
alter table incidents add column if not exists still_asked_at timestamptz;

create or replace function public.incident_tidy() returns json
language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb := public.auto_cfg();
  v_merged int := 0; v_asked int := 0; v_hidden int := 0;
  r record; v_users uuid[];
  v_fade int := greatest(1, coalesce(nullif(cfg ->> 'incident_fade_hours', '')::int, 6));
  v_days int := greatest(1, coalesce(nullif(cfg ->> 'incident_archive_days', '')::int, 30));
begin
  perform public.sys_on();

  -- a) eyni binada eyni problem iki dəfə açılıbsa — birləşdir (səslər köhnəyə keçir)
  if coalesce((cfg ->> 'incident_merge_dupes')::boolean, true) then
    for r in
      select d.id dup, k.id keep from incidents d
        join lateral (select id from incidents k where k.kind = d.kind and k.building_id = d.building_id and k.scope = 'building'
                         and k.status in ('pending', 'active') and k.id < d.id order by k.id limit 1) k on true
       where d.scope = 'building' and d.status in ('pending', 'active') and d.kind <> 'diger'
    loop
      insert into incident_reports(incident_id, user_id, type, created_at)
      select r.keep, user_id, type, created_at from incident_reports where incident_id = r.dup
      on conflict do nothing;
      update incidents k set
        confirm_count = (select count(*) from incident_reports where incident_id = r.keep and type = 'down'),
        restored_count = (select count(*) from incident_reports where incident_id = r.keep and type = 'restored'),
        last_report_at = greatest(k.last_report_at, (select coalesce(last_report_at, created_at) from incidents where id = r.dup)),
        status = case when (select status from incidents where id = r.dup) = 'active' then 'active' else k.status end
       where k.id = r.keep;
      update incidents set status = 'archived', archived_at = now(), archived_from = status,
             admin_message = coalesce(admin_message, 'Eyni problemlə birləşdirildi #' || r.keep)
       where id = r.dup;
      v_merged := v_merged + 1;
    end loop;
  end if;

  -- b) "Hələ də var?" — problem solmağa başlayanda bildirənlərdən bir dəfə soruş
  if coalesce((cfg ->> 'incident_still_ask')::boolean, true) then
    for r in
      select i.id, i.kind, i.title from incidents i
       where i.status = 'active' and i.eta is null and i.still_asked_at is null
         and coalesce(i.last_report_at, i.created_at) < now() - make_interval(hours => v_fade)
    loop
      select array_agg(user_id) into v_users from incident_reports where incident_id = r.id and type = 'down';
      if v_users is not null then
        perform public.notify_users(v_users, '❓ ' || public.incident_label(r.kind) || ' — hələ də belədir?',
          'Problem hələ varsa "Hələ də var", həll olunubsa "Gəldi" basın — qonşular bilsin.',
          jsonb_build_object('screen', 'incident', 'id', r.id));
      end if;
      update incidents set still_asked_at = now() where id = r.id;
      v_asked := v_asked + 1;
    end loop;
  end if;

  -- c) köhnə həll olunanlar arxivdən gizlənir (admin arxivində qalır, geri qaytarmaq olar)
  if coalesce((cfg ->> 'incident_archive_old')::boolean, true) then
    update incidents set status = 'archived', archived_at = now(), archived_from = 'resolved'
     where status in ('resolved', 'rejected') and coalesce(resolved_at, last_report_at, created_at) < now() - make_interval(days => v_days);
    get diagnostics v_hidden = row_count;
  end if;

  if v_merged > 0 then perform public.auto_log('incident_merge', null, v_merged || ' təkrar problem birləşdirildi'); end if;
  if v_asked > 0 then perform public.auto_log('incident_still_ask', null, v_asked || ' problem üçün "hələ də var?" soruşuldu'); end if;
  if v_hidden > 0 then perform public.auto_log('incident_archive_old', null, v_hidden || ' köhnə problem arxivləndi'); end if;
  return json_build_object('merged', v_merged, 'asked', v_asked, 'archived', v_hidden);
end $$;
revoke execute on function public.incident_tidy() from public, anon, authenticated;

-- yeni "Məndə də" gələndə yenidən soruşmaq olar
create or replace function public.incident_reset_ask() returns trigger
language plpgsql as $$
begin
  if new.last_report_at is distinct from old.last_report_at then new.still_asked_at := null; end if;
  return new;
end $$;
drop trigger if exists incident_reset_ask on incidents;
create trigger incident_reset_ask before update of last_report_at on incidents
  for each row execute function public.incident_reset_ask();

do $$
begin
  perform cron.unschedule('mida_incident_tidy');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('mida_incident_tidy', '*/15 * * * *', 'select public.incident_tidy()');
exception when others then raise notice 'cron alınmadı: %', sqlerrm;
end $$;

update app_settings set value = (coalesce(nullif(trim(value), ''), '{}')::jsonb
    || jsonb_build_object('incident_merge_dupes', true, 'incident_still_ask', true, 'incident_archive_old', true)
    || (coalesce(nullif(trim(value), ''), '{}')::jsonb - 'x'))::text
 where key = 'automation';
