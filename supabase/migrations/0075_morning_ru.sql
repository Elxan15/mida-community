-- 0075: səhər xülasəsi — rus dilini seçən sakinə rusca; asistanı söndürənə göndərilmir
create or replace function public.asst_morning_tick() returns int
language plpgsql security definer set search_path = public as $$
declare v_now timestamp := now() at time zone 'Asia/Baku'; r record; v_down text; v_down_ru text; v_ev int; v_n int := 0; v_ru boolean;
begin
  if extract(hour from v_now) <> 8 then return 0; end if;
  for r in select p.id, p.full_name, p.building_id, p.area_id, p.complex_id, p.asst_name, p.asst_styles, p.lang, pet.name petname
             from profiles p left join pets pet on pet.id = p.buddy_pet_id
            where p.status = 'active' and p.asst_morning and not coalesce(p.asst_off, false)
              and (p.asst_morning_on is null or p.asst_morning_on < v_now::date)
            limit 3000 loop
    v_ru := r.lang = 'ru';
    select string_agg(distinct k.az, ', '), string_agg(distinct k.ru, ', ') into v_down, v_down_ru
      from incidents i cross join lateral (select
             case i.kind when 'su' then 'su' when 'isiq' then 'işıq' when 'qaz' then 'qaz' when 'lift' then 'lift' when 'istilik' then 'istilik' when 'internet' then 'internet' else 'problem' end az,
             case i.kind when 'su' then 'вода' when 'isiq' then 'свет' when 'qaz' then 'газ' when 'lift' then 'лифт' when 'istilik' then 'отопление' when 'internet' then 'интернет' else 'проблема' end ru) k
     where i.status = 'active' and i.archived_at is null and (i.building_id = r.building_id or (i.scope = 'area' and i.area_id = r.area_id));
    select count(*) into v_ev from events e
     where e.status in ('approved', 'active', 'published') and (e.complex_id is null or e.complex_id = r.complex_id)
       and (e.starts_at at time zone 'Asia/Baku')::date = v_now::date;
    perform public.notify_users(array[r.id],
      '☀️ ' || coalesce(r.petname, r.asst_name, case when v_ru then 'MİDA Ассистент' else 'MİDA Asistan' end),
      case when v_ru then
        'Доброе утро, ' || split_part(coalesce(r.full_name, ''), ' ', 1) || '! ' ||
        case when v_down_ru is null then 'В доме всё в порядке ✅' else '⚠️ В доме нет: ' || v_down_ru end ||
        case when v_ev > 0 then ' · Сегодня мероприятий: ' || v_ev || ' 🎉' else '' end
      else
        public.asst_line(r.asst_styles, 'morning') || ' ' || split_part(coalesce(r.full_name, ''), ' ', 1) || '! ' ||
        case when v_down is null then 'Binanda hər şey qaydasındadır ✅' else '⚠️ Binanda yoxdur: ' || v_down end ||
        case when v_ev > 0 then ' · Bu gün ' || v_ev || ' tədbir var 🎉' else '' end
      end,
      jsonb_build_object('screen', 'ai', 'cat', 'system'));
    update profiles set asst_morning_on = v_now::date where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function public.asst_morning_tick() from public, anon, authenticated;
