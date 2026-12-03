-- Ana ekran vidjeti üçün açıq (anon) qısa xülasə: binada/ərazidə kommunal vəziyyət + son vacib elan
create or replace function public.widget_feed(p_building int default null, p_area int default null, p_lang text default 'az')
returns json language sql stable security definer set search_path = public as $$
  with b as (select id, name, area_id from buildings where id = p_building),
  ar as (select coalesce(p_area, (select area_id from b)) as area_id),
  act as (
    select i.kind, i.scope, i.building_id, i.area_id, i.confirm_count, bb.name as bname
      from incidents i left join buildings bb on bb.id = i.building_id
     where i.status = 'active' and i.kind in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet')
  ),
  lbl(kind, az, ru, emoji) as (values
    ('su', 'Su yoxdur', 'Нет воды', '💧'), ('isiq', 'İşıq yoxdur', 'Нет света', '⚡'), ('qaz', 'Qaz yoxdur', 'Нет газа', '🔥'),
    ('lift', 'Lift işləmir', 'Лифт не работает', '🛗'), ('istilik', 'İstilik yoxdur', 'Нет отопления', '🌡'), ('internet', 'İnternet yoxdur', 'Нет интернета', '📶'))
  select json_build_object(
    'building', (select name from b),
    'mine', (select coalesce(json_agg(json_build_object('emoji', l.emoji, 'text', case when p_lang = 'ru' then l.ru else l.az end, 'n', a.confirm_count)), '[]'::json)
               from act a join lbl l on l.kind = a.kind
              where (a.scope = 'building' and a.building_id = p_building) or (a.scope = 'area' and a.area_id = (select area_id from ar)) or a.scope = 'global'),
    'area', (select coalesce(json_agg(x), '[]'::json) from (
               select l.emoji, case when p_lang = 'ru' then l.ru else l.az end as text, string_agg(distinct a.bname, ', ') as where_
                 from act a join lbl l on l.kind = a.kind
                where a.scope = 'building' and a.building_id is distinct from p_building
                  and (p_area is null and p_building is null or a.area_id = (select area_id from ar))
                group by l.emoji, l.az, l.ru limit 3) x),
    'ann', (select json_build_object('title', n.title, 'kind', n.kind, 'at', n.created_at) from announcements n
             where (n.expires_at is null or n.expires_at > now()) and n.created_at > now() - interval '3 days'
               and (n.area_id is null or n.area_id = (select area_id from ar))
             order by (n.kind = 'xeberdarliq') desc, n.pinned desc, n.created_at desc limit 1),
    'at', now());
$$;
grant execute on function public.widget_feed(int, int, text) to anon, authenticated;
