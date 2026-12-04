-- 0022 (v1.12): problem məntiqi — binalar üzrə birləşmə, "bizdə də", vaxtla sönmə, ictimai arxiv, silmə

-- ═══ 1. "Canlı" problem: hər yerdə eyni qayda (lent, ana ekran, widget) ═══
-- siqnal (pending): son bildirişdən "Siqnalın ömrü" saat; aktiv: "Neçə saatdan sonra bağlansın" saat
create or replace function public.incident_live_until(p_status text, p_last timestamptz) returns timestamptz
language sql stable security definer set search_path = public as $$
  select p_last + make_interval(hours => case when p_status = 'pending'
           then greatest(1, coalesce(nullif(public.auto_cfg() ->> 'incident_pending_expire_hours', '')::int, 12))
           else greatest(2, coalesce(nullif(public.auto_cfg() ->> 'incident_close_hours', '')::int, 24)) end);
$$;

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

  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where i.scope = 'building' and i.area_id is not null and i.kind <> 'diger' and i.status in ('pending', 'active')
       and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now())
  ), per_b as (
    -- eyni binada bir neçə eyni problem olsa — bir sətir
    select kind, area_id, building_id, sum(confirm_count) n, max(seen) seen,
           (array_agg(id order by confirm_count desc, seen desc))[1] incident_id,
           bool_or(status = 'active') active,
           bool_or(exists (select 1 from incident_reports r where r.incident_id = base.id and r.user_id = auth.uid() and r.type = 'down')) mine
      from base group by kind, area_id, building_id
  )
  select coalesce(json_agg(json_build_object('kind', kind, 'area_id', area_id, 'buildings', n_b, 'reports', reports,
                                             'building_ids', b_ids, 'last_report_at', seen, 'items', items) order by n_b desc, reports desc), '[]'::json)
    into v_clusters
    from (select kind, area_id, count(*) n_b, sum(n) reports, array_agg(building_id order by n desc) b_ids, max(seen) seen,
                 json_agg(json_build_object('building_id', building_id, 'n', n, 'incident_id', incident_id, 'active', active, 'mine', mine,
                                            'last_report_at', seen) order by n desc) items
            from per_b group by kind, area_id having count(*) >= v_cmin) t;

  return json_build_object('items', v_items, 'clusters', v_clusters,
    'cfg', json_build_object('confirm', v_conf, 'mass', v_mass, 'cluster_min', v_cmin));
end $$;
grant execute on function public.incident_feed() to authenticated;

-- ═══ 2. Widget: siqnallar da görünür; ərazidə neçə binada nə var ═══
create or replace function public.widget_feed(p_building int default null, p_area int default null, p_lang text default 'az')
returns json language sql stable security definer set search_path = public as $$
  with b as (select id, name, area_id from buildings where id = p_building),
  ar as (select coalesce(p_area, (select area_id from b)) as area_id),
  act as (
    select i.kind, i.scope, i.building_id, i.area_id, i.confirm_count, i.status, bb.name as bname
      from incidents i left join buildings bb on bb.id = i.building_id
     where i.status in ('pending', 'active') and i.kind in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet')
       and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now())
  ),
  lbl(kind, az, ru, emoji) as (values
    ('su', 'Su yoxdur', 'Нет воды', '💧'), ('isiq', 'İşıq yoxdur', 'Нет света', '⚡'), ('qaz', 'Qaz yoxdur', 'Нет газа', '🔥'),
    ('lift', 'Lift işləmir', 'Лифт не работает', '🛗'), ('istilik', 'İstilik yoxdur', 'Нет отопления', '🌡'), ('internet', 'İnternet yoxdur', 'Нет интернета', '📶'))
  select json_build_object(
    'building', (select name from b),
    'mine', (select coalesce(json_agg(json_build_object('emoji', l.emoji, 'text', case when p_lang = 'ru' then l.ru else l.az end,
                                                         'n', x.n, 'signal', not x.active)), '[]'::json)
               from (select kind, sum(confirm_count) n, bool_or(status = 'active') active from act a
                      where (a.scope = 'building' and a.building_id = p_building) or (a.scope = 'area' and a.area_id = (select area_id from ar)) or a.scope = 'global'
                      group by kind) x join lbl l on l.kind = x.kind),
    'area', (select coalesce(json_agg(x), '[]'::json) from (
               select l.emoji, case when p_lang = 'ru' then l.ru else l.az end as text,
                      string_agg(distinct a.bname, ', ') as where_, count(distinct a.building_id) as b
                 from act a join lbl l on l.kind = a.kind
                where a.scope = 'building' and a.building_id is distinct from p_building
                  and (p_area is null and p_building is null or a.area_id = (select area_id from ar))
                group by l.emoji, l.az, l.ru order by count(distinct a.building_id) desc limit 3) x),
    'ann', (select json_build_object('title', n.title, 'kind', n.kind, 'at', n.created_at) from announcements n
             where (n.expires_at is null or n.expires_at > now()) and n.created_at > now() - interval '3 days'
               and (n.area_id is null or n.area_id = (select area_id from ar))
             order by (n.kind = 'xeberdarliq') desc, n.pinned desc, n.created_at desc limit 1),
    'at', now());
$$;
grant execute on function public.widget_feed(int, int, text) to anon, authenticated;

-- ═══ 3. İctimai arxiv: həll olunan / bağlanan problemlər hamıya görünür ═══
create or replace function public.incident_history(p_limit int default 100) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.at desc), '[]'::json) from (
    select i.id, i.kind, i.scope, i.area_id, i.building_id, i.title, i.status, i.confirm_count, i.restored_count,
           i.admin_message, i.created_at, coalesce(i.resolved_at, i.last_report_at, i.created_at) at,
           extract(epoch from (coalesce(i.resolved_at, i.last_report_at, i.created_at) - i.created_at))::int as dur_s
      from incidents i
     where i.status = 'resolved'
       and coalesce(i.resolved_at, i.created_at) > now() - make_interval(days => greatest(1, coalesce(nullif(public.auto_cfg() ->> 'incident_archive_days', '')::int, 30)))
     order by coalesce(i.resolved_at, i.created_at) desc
     limit greatest(10, least(coalesce(p_limit, 100), 500))) x;
$$;
grant execute on function public.incident_history(int) to authenticated;

-- ═══ 4. Silmə ═══
-- sakin: öz problemini silə bilər (tək özü bildiribsə — arxivə; başqaları da bildiribsə — yalnız öz səsi çıxır)
create or replace function public.delete_my_incident(p_id bigint) returns text
language plpgsql security definer set search_path = public as $$
declare v incidents; n int;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  select * into v from incidents where id = p_id;
  if v.id is null then raise exception 'Tapılmadı'; end if;
  select count(*) into n from incident_reports where incident_id = p_id and type = 'down' and user_id <> auth.uid();
  if v.created_by = auth.uid() and n = 0 then
    perform public.sys_on();
    update incidents set status = 'archived', archived_at = now(), archived_by = auth.uid(), archived_from = v.status where id = p_id;
    return 'archived';
  end if;
  perform public.unconfirm_incident(p_id);
  return 'unvoted';
end $$;
grant execute on function public.delete_my_incident(bigint) to authenticated;

-- admin: arxivdən (və ya hər hansı) problemi həmişəlik sil
create or replace function public.admin_purge_incident(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  perform set_config('mida.hard_delete', '1', true);
  delete from incidents where id = p_id;
  insert into admin_log(admin_id, action, target) values (auth.uid(), 'incident_purge', p_id::text);
end $$;
grant execute on function public.admin_purge_incident(bigint) to authenticated;

-- admin: toplu təmizlik. p_what: 'archived' — arxivdəkilər həmişəlik; 'resolved' — həll olunanlar arxivə
create or replace function public.admin_clean_incidents(p_what text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  if p_what = 'archived' then
    perform set_config('mida.hard_delete', '1', true);
    delete from incidents where status = 'archived';
    get diagnostics n = row_count;
  elsif p_what = 'resolved' then
    perform public.sys_on();
    update incidents set status = 'archived', archived_at = now(), archived_by = auth.uid(), archived_from = 'resolved'
     where status in ('resolved', 'rejected');
    get diagnostics n = row_count;
  else
    raise exception 'Naməlum əməliyyat';
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'incident_clean', p_what, jsonb_build_object('n', n));
  return n;
end $$;
grant execute on function public.admin_clean_incidents(text) to authenticated;

-- yeni ayarın standart dəyəri
update app_settings set value = (coalesce(nullif(trim(value), ''), '{}')::jsonb || '{"incident_archive_days": 30}'::jsonb)::text
 where key = 'automation' and not (coalesce(nullif(trim(value), ''), '{}')::jsonb ? 'incident_archive_days');
