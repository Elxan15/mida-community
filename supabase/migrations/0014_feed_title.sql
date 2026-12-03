-- Problem lentində başlıq və mətn həmişə görünsün (siqnal da daxil) — yoxsa yalnız 'Təhlükəsizlik' yazılırdı
create or replace function public.incident_feed() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  v_conf int := greatest(1, public.auto_int('incident_confirm_threshold'));
  v_mass int := greatest(2, public.auto_int('incident_mass_threshold'));
  v_cmin int := greatest(2, public.auto_int('incident_cluster_min'));
  v_win interval := make_interval(hours => greatest(1, public.auto_int('incident_pending_expire_hours')));
  v_items json; v_clusters json;
begin
  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where (i.status = 'active' and coalesce(i.last_report_at, i.created_at) > now() - interval '72 hours')
        or (i.status = 'pending' and coalesce(i.last_report_at, i.created_at) > now() - v_win)
  ), cl as (
    select kind, area_id, count(distinct building_id) n, sum(confirm_count) reports,
           array_agg(distinct building_id) b_ids, max(seen) seen
      from base where scope = 'building' and area_id is not null and kind <> 'diger'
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
      'title', coalesce(nullif(trim(title), ''), nullif(left(split_part(trim(coalesce(note, '')), E'\n', 1), 90), '')),
      'note', note, 'photo_url', photo_url, 'status', status, 'level', level,
      'confirm_count', confirm_count, 'restored_count', restored_count, 'comments_count', comments_count,
      'eta', eta, 'admin_message', admin_message, 'created_at', created_at, 'last_report_at', seen, 'mine', mine)
    order by case level when 'mass' then 0 when 'confirmed' then 1 else 2 end, confirm_count desc, seen desc), '[]'::json)
    into v_items from lv;
  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where i.scope = 'building' and i.area_id is not null and i.kind <> 'diger'
       and ((i.status = 'active' and coalesce(i.last_report_at, i.created_at) > now() - interval '72 hours')
         or (i.status = 'pending' and coalesce(i.last_report_at, i.created_at) > now() - v_win))
  )
  select coalesce(json_agg(json_build_object('kind', kind, 'area_id', area_id, 'buildings', n, 'reports', reports,
                                             'building_ids', b_ids, 'last_report_at', seen) order by n desc, reports desc), '[]'::json)
    into v_clusters
    from (select kind, area_id, count(distinct building_id) n, sum(confirm_count) reports,
                 array_agg(distinct building_id) b_ids, max(seen) seen
            from base group by kind, area_id having count(distinct building_id) >= v_cmin) t;
  return json_build_object('items', v_items, 'clusters', v_clusters,
    'cfg', json_build_object('confirm', v_conf, 'mass', v_mass, 'cluster_min', v_cmin));
end $$;

-- xəritə: siqnallar da görünsün (səviyyə ilə)
create or replace function public.live_incidents() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
           'id', x->>'id', 'kind', x->>'kind', 'scope', x->>'scope', 'area_id', (x->>'area_id')::int,
           'building_id', (x->>'building_id')::int, 'title', x->>'title', 'status', x->>'status',
           'confirm_count', (x->>'confirm_count')::int, 'eta', x->>'eta', 'level', x->>'level',
           'last_report_at', x->>'last_report_at')), '[]'::json)
    from json_array_elements(public.incident_feed() -> 'items') x
   where x->>'status' = 'active' or (x->>'confirm_count')::int >= 2 or x->>'level' = 'mass';
$$;

update incidents set title = left(split_part(trim(note), E'\n', 1), 90)
 where coalesce(trim(title), '') = '' and coalesce(trim(note), '') <> '' and kind not in ('su','isiq','qaz','istilik','internet');
