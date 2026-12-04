-- 0017: iPhone widgeti üçün bina siyahısı (widget ayarlarında seçim)
create or replace function public.widget_buildings() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', b.id, 'area_id', b.area_id,
           'name', coalesce(a.name || ' · ', '') || b.name) order by a.sort_order nulls last, a.id, b.sort_order, b.id), '[]'::json)
    from buildings b left join areas a on a.id = b.area_id
   where coalesce(b.is_active, true);
$$;
grant execute on function public.widget_buildings() to anon, authenticated;
