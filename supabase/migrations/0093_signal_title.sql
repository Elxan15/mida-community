-- «Digər» növlü siqnalın qısa başlığı təsdiqdən əvvəl də görünsün:
-- yoxsa qonşular yalnız «Problem var» görür və nə olduğunu bilmir. Uzun izah (note) yenə admin təsdiqindən sonra.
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
      'title', case when status = 'active' or kind = 'diger' then title end, 'status', status, 'level', level,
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
end $function$;
