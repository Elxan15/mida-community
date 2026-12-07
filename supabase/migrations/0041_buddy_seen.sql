-- 0041: heyvanın mesajları bir dəfə göstərilir — söhbəti silib yenidən açanda köhnə mesajlar qayıtmır
-- (köhnə versiyada 🗑 yalnız ekranı təmizləyirdi; indi server də göstərilmiş mesajı bir daha vermir)
alter table pet_buddy_msgs add column if not exists seen_at timestamptz;
update pet_buddy_msgs set seen_at = now() where seen_at is null;

create or replace function public.buddy_state() returns json
language plpgsql volatile security definer set search_path = public as $$
declare me profiles; pt pets; v_ids bigint[]; r json;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then return null; end if;
  select * into pt from pets where id = me.buddy_pet_id and owner_id = me.id;
  -- hələ göstərilməmiş (və ya bayaq — 1 dəqiqə ərzində göstərilmiş) mesajlar
  select array_agg(id) into v_ids from (
    select id from pet_buddy_msgs
     where user_id = me.id and not hidden and (pet_id is null or pet_id = pt.id)
       and (seen_at is null or seen_at > now() - interval '1 minute')
     order by created_at desc limit 15) x;
  r := json_build_object(
    'pet', case when pt.id is not null then json_build_object('id', pt.id, 'name', pt.name, 'species', pt.species, 'photo', pt.photos[1], 'vaccine_at', pt.vaccine_at, 'born', pt.born) end,
    'push', me.buddy_push,
    'today', case when pt.id is not null then public.buddy_today(pt.id) else '[]'::json end,
    'need', (select json_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'at', m.created_at)
               from pet_buddy_msgs m
              where m.user_id = me.id and m.pet_id = pt.id and m.created_at > now() - interval '4 hours'
                and m.kind in ('food', 'water', 'walk', 'play', 'litter', 'cage', 'tank', 'talk', 'sun')
                and not exists (select 1 from pet_care c where c.pet_id = pt.id and c.kind = m.kind and c.at > m.created_at - interval '3 hours')
              order by m.created_at desc limit 1),
    'msgs', coalesce((select json_agg(json_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'at', m.created_at) order by m.created_at)
                        from pet_buddy_msgs m where m.id = any(coalesce(v_ids, '{}'))), '[]'::json),
    'mine', coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'species', x.species, 'photo', x.photos[1]) order by x.created_at)
                        from pets x where x.owner_id = me.id and not x.hidden), '[]'::json));
  if v_ids is not null then update pet_buddy_msgs set seen_at = now() where id = any(v_ids) and seen_at is null; end if;
  return r;
end $$;
grant execute on function public.buddy_state() to authenticated;
