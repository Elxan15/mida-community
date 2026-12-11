-- 0068: Asistanın 3D personajı (Əflatun baba / Leyla nənə / Elxan), yeni tərzlər, ana səhifə «nitq balonu» (yalnız real məlumat)

alter table profiles add column if not exists asst_char text check (asst_char is null or asst_char in ('eflatun', 'leyla_nene', 'elxan'));

create or replace function public.asst_set(p_name text, p_emoji text, p_styles text[], p_morning boolean, p_char text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set
    asst_name = nullif(left(trim(coalesce(p_name, '')), 24), ''),
    asst_emoji = nullif(left(trim(coalesce(p_emoji, '')), 8), ''),
    asst_char = case when p_char in ('eflatun', 'leyla_nene', 'elxan') then p_char else asst_char end,
    asst_styles = coalesce((select array_agg(distinct s) from unnest(coalesce(p_styles, '{}')) s
                             where s in ('resmi', 'dost', 'qisa', 'yumor', 'esebi', 'relax', 'qaygikes', 'mudrik', 'motiv')), '{}'),
    asst_morning = coalesce(p_morning, false)
  where id = auth.uid();
end $$;
grant execute on function public.asst_set(text, text, text[], boolean, text) to authenticated;

-- köhnə versiya da yeni tərzləri saxlasın
create or replace function public.asst_set(p_name text, p_emoji text, p_styles text[], p_morning boolean) returns void
language sql security definer set search_path = public as $$
  select public.asst_set(p_name, p_emoji, p_styles, p_morning, null);
$$;

-- tərz cümlələri: qayğıkeş, müdrik, motivasiyaedici
create or replace function public.asst_line(p_styles text[], p_kind text) returns text
language plpgsql volatile as $$
declare st text[] := coalesce(nullif(p_styles, '{}'), array['dost']); k text; r int := floor(random() * 3)::int + 1;
begin
  k := st[1 + floor(random() * array_length(st, 1))::int];
  if p_kind = 'morning' then
    return case k
      when 'resmi' then 'Sabahınız xeyir.'
      when 'qisa' then 'Səhər xülasəsi:'
      when 'yumor' then (array['Sabahın xeyir! Çay hazırdır, mən də 😄', 'Oyan, oyan! Günəş səndən tez durdu ☀️😄', 'Sabahın xeyir! Bu gün ən gözəl gündür — hələ ki 😉'])[r]
      when 'esebi' then (array['Hə, oyandın? Nəhayət 😤 Bax gör nə var:', 'Sabahın xeyir... durdun da 😤 Buyur:', 'Yenə səhər oldu 😤 Tez oxu:'])[r]
      when 'relax' then 'Sabahın xeyir 🌿 Tələsmə, yavaş-yavaş başlayaq.'
      when 'qaygikes' then (array['Sabahın xeyir, əzizim 🤍 Səhər yeməyini unutma.', 'Sabahın xeyir! Yaxşı yatdın? Bu gün özünü qoru 🤍', 'Sabahın xeyir! Bir stəkan su iç, sonra bax:'])[r]
      when 'mudrik' then (array['Sabahın xeyir. Səhərin açılması xeyirə — gün də elə olsun.', 'Sabahın xeyir. Erkən duran yol qət edər.', 'Sabahın xeyir. Hər yeni gün yeni fürsətdir.'])[r]
      when 'motiv' then (array['Sabahın xeyir, qəhrəman! 💪 Bu gün sənin günündür!', 'Qalx! Bu gün möhtəşəm olacaq 🚀', 'Sabahın xeyir! Kiçik addım — böyük nəticə 💪'])[r]
      else 'Sabahın xeyir, dostum! ☀️' end;
  else
    return case k
      when 'resmi' then 'Xatırlatma:'
      when 'qisa' then 'Vaxtdır:'
      when 'yumor' then (array['Ding-dong! Yaddaş xidməti 😄', 'Mən olmasam unudardın ha 😄', 'Zəng-zəng! Vaxt çatdı 😄'])[r]
      when 'esebi' then (array['Yenə unutmusan? 😤', 'Neçə dəfə deyim 😤', 'Bax, axırıncı dəfə deyirəm 😤'])[r]
      when 'relax' then 'Sakitcə xatırladıram 🌿'
      when 'qaygikes' then (array['Əzizim, vaxtıdır 🤍', 'Özünə yaxşı bax, unutma 🤍', 'Narahat etmirəm, sadəcə xatırladıram 🤍'])[r]
      when 'mudrik' then (array['Vaxtında görülən iş iki dəfə dəyərlidir.', 'Unutmaq insana xasdır — xatırlatmaq mənə.', 'Vaxt gəldi.'])[r]
      when 'motiv' then (array['Hadi, bacararsan! 💪', 'Bunu da et — sonra özünlə fəxr et 🚀', 'Bir addım da! 💪'])[r]
      else 'Unutma ha! 😊' end;
  end if;
end $$;

-- ana səhifə: asistanın «nitq balonu» — 1–3 real xəbər + binanın vəziyyəti (uydurma yoxdur)
create or replace function public.asst_home() returns json
language plpgsql stable security definer set search_path = public as $$
declare me profiles; v_items json; v_status json; v_now timestamp := now() at time zone 'Asia/Baku';
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then return null; end if;
  select json_object_agg(k, coalesce(s, 'ok')) into v_status from (
    select k.k, (select case when bool_or(i.status = 'active' and not coalesce(i.weak, false)) then 'down'
                             when bool_or(i.status = 'active') then 'weak' when count(*) > 0 then 'signal' end
                   from incidents i
                  where i.kind = k.k and i.status in ('active', 'pending') and i.archived_at is null
                    and (i.building_id = me.building_id or (i.scope = 'area' and i.area_id = me.area_id)
                         or (i.scope = 'global' and (i.complex_id is null or i.complex_id = me.complex_id)))) s
      from (values ('su'), ('isiq'), ('qaz'), ('internet')) k(k)) z;
  select coalesce(json_agg(x order by x.pri), '[]'::json) into v_items from (
    -- 1) binada problem
    (select 1 pri, 'alert' mood, '⚠️' e,
            'Binada ' || string_agg(distinct case i.kind when 'su' then 'su' when 'isiq' then 'işıq' when 'qaz' then 'qaz' when 'internet' then 'internet'
                                                          when 'lift' then 'lift' when 'istilik' then 'istilik' else 'problem' end, ', ') || ' problemi var' t,
            '/problems' to_
       from incidents i where i.status = 'active' and i.archived_at is null
        and (i.building_id = me.building_id or (i.scope = 'area' and i.area_id = me.area_id) or (i.scope = 'global' and (i.complex_id is null or i.complex_id = me.complex_id)))
     having count(*) > 0)
    union all
    -- 2) bu günün növbəti xatırlatması
    (select 2, 'happy', coalesce(r.emoji, '⏰'), lpad(r.h::text, 2, '0') || ':' || lpad(r.m::text, 2, '0') || ' — ' || r.title, '/reminders'
       from reminders r
      where r.user_id = me.id and r.on and r.pet_id is null
        and (r.once_on = v_now::date or (r.once_on is null and (r.days is null or cardinality(r.days) = 0 or extract(isodow from v_now)::int = any(r.days))))
        and (r.h * 60 + r.m) > (extract(hour from v_now) * 60 + extract(minute from v_now))
      order by r.h, r.m limit 1)
    union all
    -- 3) bu gün tədbir
    (select 3, 'happy', '🎉', 'Bu gün: ' || e.title, '/events/' || e.id
       from events e where e.status = 'published' and (e.complex_id is null or e.complex_id = me.complex_id)
        and (e.starts_at at time zone 'Asia/Baku')::date = v_now::date and e.starts_at > now() - interval '2 hours'
      order by e.starts_at limit 1)
    union all
    -- 4) oxunmamış bildirişlər
    (select 4, 'surprise', '🔔', count(*) || ' oxunmamış bildiriş', '/notifications'
       from notifications n where n.user_id = me.id and n.read_at is null and n.created_at > now() - interval '7 days'
     having count(*) > 0)
    union all
    -- 5) son 24 saatın elanları
    (select 5, 'happy', '📢', count(*) || ' yeni elan', '/elanlar'
       from announcements a where a.created_at > now() - interval '24 hours' and (a.complex_id is null or a.complex_id = me.complex_id)
     having count(*) > 0)
  ) x;
  return json_build_object('status', v_status, 'items', v_items);
end $$;
grant execute on function public.asst_home() to authenticated;
