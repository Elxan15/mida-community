-- 0059: (1) xidmət göstərənlər bütün açıq sorğuları görür (tanışını tövsiyə etmək üçün);
--       (2) söhbətdə telefon kontaktı kartı ('contact'); (3) partnyorluğu tam silmək;
--       (4) ustası olmayan sorğu — admin xəbər tutur; sorğu yaradan neçə ustaya getdiyini görür

-- (1) bütün açıq, ünvansız sorğular hər təsdiqlənmiş ustaya görünür (təklif yenə yalnız öz növündə)
create or replace function public.is_approved_pro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pros where user_id = auth.uid() and status = 'approved');
$$;
grant execute on function public.is_approved_pro() to authenticated;
drop policy if exists sr_read on public.service_requests;
create policy sr_read on public.service_requests for select using (
  customer_id = auth.uid() or public.is_admin() or target_pro = auth.uid()
  or (status = 'open' and target_pro is null and (public.is_pro_in(category_id) or public.is_approved_pro()))
  or public.has_offer_on(id));

-- (4) bu növdə (əlaqəlilər daxil) neçə aktiv usta var
create or replace function public.pros_in_cat(p_cat int) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct p.user_id)::int from pros p join pro_categories pc on pc.user_id = p.user_id
   where p.status = 'approved' and pc.is_active and pc.category_id = any(public.related_cats(p_cat));
$$;
grant execute on function public.pros_in_cat(int) to authenticated;

-- (2) kontakt kartı
alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check check (kind in ('text', 'photo', 'location', 'request', 'system', 'offer', 'slot', 'reserve', 'voice', 'meet', 'place', 'pro', 'contact'));
alter table hall_messages drop constraint if exists hall_messages_kind_check;
alter table hall_messages add constraint hall_messages_kind_check check (kind in ('text','voice','photo','need','poll','notice','nudge','topic','topic_end','system','place','location','event','pro','contact'));

create or replace function public.contact_meta(p jsonb) returns jsonb
language plpgsql immutable as $$
declare n text := left(trim(coalesce(p ->> 'name', '')), 80); ph text := regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+]', '', 'g');
begin
  if length(regexp_replace(ph, '[^0-9]', '', 'g')) < 5 or length(ph) > 20 then raise exception 'Nömrə düzgün deyil'; end if;
  return jsonb_build_object('name', nullif(n, ''), 'phone', ph, 'note', nullif(left(trim(coalesce(p ->> 'note', '')), 80), ''));
end $$;

do $$
declare d text; n text;
begin
  -- şəxsi yazışma
  d := pg_get_functiondef('public.send_message_x'::regproc);
  n := replace(d, '''meet'', ''place'', ''pro'') then raise exception', '''meet'', ''place'', ''pro'', ''contact'') then raise exception');
  n := replace(n, '  if p_kind = ''pro'' then
    v_meta := public.pro_card(', '  if p_kind = ''contact'' then
    v_meta := public.contact_meta(v_meta);
    p_body := ''📇 '' || coalesce(v_meta ->> ''name'', v_meta ->> ''phone'');
  end if;
  if p_kind = ''pro'' then
    v_meta := public.pro_card(');
  n := replace(n, 'when ''pro'' then ''🛠 '' || coalesce(v_meta ->> ''name'', ''Xidmət göstərən'')', 'when ''pro'' then ''🛠 '' || coalesce(v_meta ->> ''name'', ''Xidmət göstərən'')
                           when ''contact'' then ''📇 '' || coalesce(v_meta ->> ''name'', ''Kontakt'')');
  if (length(n) - length(replace(n, '''contact''', ''))) / 9 < 3 then raise exception 'send_message_x dəyişmədi'; end if;
  execute n;
  -- icma
  d := pg_get_functiondef('public.hall_send'::regproc);
  n := replace(d, '''location'',''event'',''pro'') then raise exception', '''location'',''event'',''pro'',''contact'') then raise exception');
  n := replace(n, '  if v_kind = ''pro'' then
    v_meta := public.pro_card(', '  if v_kind = ''contact'' then
    v_meta := public.contact_meta(v_meta);
    v_body := ''📇 '' || coalesce(v_meta ->> ''name'', v_meta ->> ''phone'');
  end if;
  if v_kind = ''pro'' then
    v_meta := public.pro_card(');
  n := replace(n, '''location'',''event'',''pro'') then v_topic.id end', '''location'',''event'',''pro'',''contact'') then v_topic.id end');
  if (length(n) - length(replace(n, '''contact''', ''))) / 9 < 3 then raise exception 'hall_send dəyişmədi'; end if;
  execute n;
  d := pg_get_functiondef('public.hall_push'::regproc);
  n := replace(d, 'when ''pro'' then ''🛠 '' || coalesce(p_m.meta->>''name'', ''Xidmət göstərən'')', 'when ''pro'' then ''🛠 '' || coalesce(p_m.meta->>''name'', ''Xidmət göstərən'') when ''contact'' then ''📇 '' || coalesce(p_m.meta->>''name'', ''Kontakt'')');
  n := replace(n, 'when ''pro'' then ''🛠 '' || coalesce(p_m.meta->>''name'', ''Специалист'')', 'when ''pro'' then ''🛠 '' || coalesce(p_m.meta->>''name'', ''Специалист'') when ''contact'' then ''📇 '' || coalesce(p_m.meta->>''name'', ''Контакт'')');
  if position('''contact''' in n) = 0 then raise exception 'hall_push dəyişmədi'; end if;
  execute n;
  -- (4) usta yoxdursa admin xəbər tutsun
  d := pg_get_functiondef('public.request_service'::regproc);
  n := replace(d, '    perform public.notify_users(v_pros, v_cat || '' axtarılır 🔔''', '    if coalesce(array_length(v_pros, 1), 0) = 0 then
      perform public.notify_users(array(select id from profiles where role in (''admin'', ''superadmin'')), ''🔎 Ustası olmayan sorğu: '' || v_cat,
        trim(p_title) || '' — bu növdə aktiv usta yoxdur'', jsonb_build_object(''screen'', ''request'', ''id'', v_id));
    end if;
    perform public.notify_users(v_pros, v_cat || '' axtarılır 🔔''');
  if n = d then raise exception 'request_service dəyişmədi'; end if;
  execute n;
end $$;

-- (3) partnyorluğu tam silmək: menyu, işçilər, kuryerlər, paket, endirim silinir, məkan sahibsiz qalır.
--     Sifariş tarixçəsi və rəylər qalır. İstəsə yenidən «Bu obyekt mənimdir» ilə müraciət edə bilər.
create or replace function public.partner_delete(p_place int, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare pl places;
begin
  select * into pl from places where id = p_place;
  if pl.id is null or pl.owner_id is distinct from auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if exists (select 1 from orders where place_id = p_place and status = any(public.order_active_status())) then
    raise exception 'Aktiv sifarişləriniz var. Əvvəlcə onları tamamlayın və ya ləğv edin.';
  end if;
  perform public.sys_on();
  delete from menu_items where place_id = p_place;
  delete from place_staff where place_id = p_place;
  delete from couriers where place_id = p_place;
  update places set is_partner = false, partner_status = 'cancelled', orders_on = false, featured_until = null,
                    owner_id = null, package_id = null, discount_text = null,
                    partner_note = 'Sahibi partnyorluğu sildi' || coalesce(': ' || nullif(trim(coalesce(p_reason, '')), ''), '')
   where id = p_place;
  insert into partner_history(place_id, action, note, admin_id)
  values (p_place, 'cancel', 'Sahibi partnyorluğu tam sildi' || coalesce(': ' || nullif(trim(coalesce(p_reason, '')), ''), ''), auth.uid());
  perform public.notify_users(array(select id from profiles where role in ('admin', 'superadmin')), '🗑 Partnyorluq silindi',
    pl.name || coalesce(' · ' || nullif(trim(coalesce(p_reason, '')), ''), ''), jsonb_build_object('screen', 'admin_partners', 'cat', 'system'));
end $$;
grant execute on function public.partner_delete(int, text) to authenticated;

notify pgrst, 'reload schema';
