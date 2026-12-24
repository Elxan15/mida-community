-- 1) Bildirişlər azaldılır:
--    - adi icma paylaşımı («X icmada yazdı», itib/tapılıb, paylaşma rəfi) yalnız müəllifin ərazisinə gedir
--      və bir adama gündə ən çox 2 belə bildiriş; «Vacib» paylaşım əvvəlki kimi hamıya.
--    - elan (mənzil/avto) bildirişi: bir adama gündə ən çox 1 (əvvəl 3).
--    - icma müzakirəsinin ümumi bildirişi: 15 dəqiqədən bir yox, saatda bir (rəsmi mesaj və çağırış dərhal).
-- 2) Köhnəlmiş problemlər: lentdən düşəndən 1 gün sonra «aktiv» qalmır — arxivə keçir (həll olunmuş sayılmır).
-- 3) Xidmət sorğusu: 7 gün heç bir təklif gəlməyibsə bağlanır və sahibinə xəbər verilir.

CREATE OR REPLACE FUNCTION public.post_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v uuid[]; v_cx int; v_area int; v_who text; v_title text; v_body text;
begin
  if new.status <> 'active' then return null; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return null; end if;
  if tg_op = 'UPDATE' and old.status <> 'pending' then return null; end if;
  select complex_id, area_id into v_cx, v_area from profiles where id = new.author_id;
  v_area := coalesce(new.area_id, v_area);
  v_who := coalesce(public.first_name_of(new.author_id), 'Qonşunuz');
  v := array(select p.id from profiles p where p.status = 'active' and p.id <> new.author_id
              and (v_cx is null or p.complex_id is null or p.complex_id = v_cx)
              and (new.urgent or (
                    (v_area is null or p.area_id = v_area)
                and (select count(*) from notifications n where n.user_id = p.id and n.data ->> 'cat' = 'community'
                        and n.created_at > now() - interval '1 day') < 2)));
  v_title := case when new.urgent then '📣 Vacib: ' || coalesce(nullif(new.title, ''), 'icma elanı') else case new.kind
    when 'komek' then '🤝 Qonşuya kömək lazımdır'
    when 'itdi' then '🔎 İtib: ' || coalesce(nullif(new.title, ''), 'əşya')
    when 'tapildi' then '✅ Tapılıb: ' || coalesce(nullif(new.title, ''), 'əşya')
    when 'paylas' then '🎁 ' || v_who || ' paylaşma rəfinə qoydu'
    else '💬 ' || v_who || ' icmada yazdı' end end;
  v_body := left(coalesce(case when new.kind in ('itdi', 'tapildi') or new.urgent then nullif(new.body, '') end,
                          nullif(new.title, ''), new.body, ''), 180);
  perform public.notify_users(v, v_title, v_body, jsonb_build_object('screen', 'post', 'id', new.id, 'cat', case when new.urgent then 'system' else 'community' end));
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.listing_announce()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_t text; v_head text; v_body text;
begin
  if new.status <> 'active' then return null; end if;
  if tg_op = 'UPDATE' and old.status not in ('pending') then return null; end if;
  if not public.estate_on(new.kind) then return null; end if;
  v_head := case
    when new.kind = 'estate' and new.deal = 'sale' then '🏠 Yeni mənzil satışda'
    when new.kind = 'estate' and new.deal in ('rent', 'daily') then '🔑 Yeni kirayə elanı'
    when new.kind = 'estate' and new.deal = 'buy' then '🔎 Ev axtaran var'
    when new.kind = 'auto' then '🚗 Yeni avtomobil elanı'
    else '🧩 Yeni avto aksesuar elanı' end;
  v_t := coalesce(nullif(new.title, ''), concat_ws(' ', case when new.rooms is not null then new.rooms || ' otaqlı' end, new.property_type, new.brand, new.model));
  v_body := concat_ws(' · ', nullif(v_t, ''), case when new.price is not null then trim(to_char(new.price, 'FM999G999G990')) || ' ' || coalesce(new.currency, 'AZN') end);
  perform public.notify_users(
    array(select p.id from profiles p where p.status = 'active' and p.id is distinct from new.owner_id
            and (select count(*) from notifications n where n.user_id = p.id and n.data ->> 'cat' = 'estate' and n.created_at > now() - interval '1 day') < 1),
    v_head, coalesce(nullif(v_body, ''), 'Elanlar bölməsinə baxın'),
    jsonb_build_object('screen', 'listing', 'id', new.id, 'cat', 'estate'));
  return null;
exception when others then return null;
end $function$;

update public.hall_settings set notify_min = 60 where notify_min < 60;

CREATE OR REPLACE FUNCTION public.stale_tidy()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n_inc int := 0; n_req int := 0; x record;
begin
  perform public.sys_on();
  -- köhnəlmiş problemlər: lentdən düşəndən 1 gün sonra arxivə (admin arxivində qalır, geri qaytarmaq olar)
  update incidents set archived_from = status, status = 'archived', archived_at = now(),
         admin_message = coalesce(admin_message, 'Uzun müddət yeni bildiriş gəlmədi — avtomatik bağlandı')
   where status in ('pending', 'active') and eta is null
     and public.incident_live_until(status, coalesce(last_report_at, created_at)) < now() - interval '1 day';
  get diagnostics n_inc = row_count;
  -- 7 gün təklifsiz qalan xidmət sorğuları
  for x in select r.id, r.title, r.customer_id from service_requests r
            where r.status = 'open' and r.created_at < now() - interval '7 days'
              and not exists (select 1 from service_offers o where o.request_id = r.id and o.status in ('sent', 'accepted'))
            limit 100
  loop
    update service_requests set status = 'cancelled', cancel_reason = 'Müddəti bitdi — 7 gündə təklif gəlmədi', updated_at = now() where id = x.id;
    perform public.notify_users(array[x.customer_id], 'Sorğunuz bağlandı',
      '«' || x.title || '» üçün 7 gündə təklif gəlmədi. Telefon kitabçasından usta tapa və ya sorğunu yenidən yaza bilərsiniz.',
      jsonb_build_object('screen', 'phonebook'));
    n_req := n_req + 1;
  end loop;
  if n_inc > 0 then perform public.auto_log('incident_stale', null, n_inc || ' köhnəlmiş problem arxivləndi'); end if;
  if n_req > 0 then perform public.auto_log('request_expire', null, n_req || ' təklifsiz sorğu bağlandı'); end if;
  return json_build_object('incidents', n_inc, 'requests', n_req);
end $function$;
revoke all on function public.stale_tidy() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mida_stale_tidy';
    perform cron.schedule('mida_stale_tidy', '23 * * * *', 'select public.stale_tidy()');
  end if;
end $$;

-- 4) Şikayət tipli mövzular (həşərat, marşrut və s.) üçün yer: «İdarəçiliyə müraciət» və «Sakin təşəbbüsləri» hamıya açılır
update app_settings set value = (coalesce(nullif(trim(value), ''), '{}')::jsonb || '{"appeal": true, "initiatives": true}'::jsonb)::text where key = 'modules';
