-- v1.22: partnyor özü xitam verir; admin PRO-nu götürür / xidmət profilini silir

-- partnyor: «Partnyorluğa xitam ver» (məkan xəritədə qalır, sahiblik saxlanır, yenidən müraciət etmək olar)
create or replace function public.partner_quit(p_place int, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare pl places;
begin
  select * into pl from places where id = p_place;
  if pl.id is null or pl.owner_id is distinct from auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if exists (select 1 from orders where place_id = p_place and status = any(public.order_active_status())) then
    raise exception 'Aktiv sifarişləriniz var. Əvvəlcə onları tamamlayın və ya ləğv edin.';
  end if;
  perform public.sys_on();
  update places set is_partner = false, partner_status = 'cancelled', orders_on = false, featured_until = null,
                    partner_note = coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Partnyor özü xitam verdi')
   where id = p_place;
  insert into partner_history(place_id, action, note, admin_id)
  values (p_place, 'cancel', 'Partnyor özü xitam verdi' || coalesce(': ' || nullif(trim(coalesce(p_reason, '')), ''), ''), auth.uid());
  perform public.notify_users(array(select id from profiles where role in ('admin', 'superadmin')), '🤝 Partnyorluğa xitam verildi',
    pl.name || coalesce(' · ' || nullif(trim(coalesce(p_reason, '')), ''), ''), jsonb_build_object('screen', 'admin_partners', 'cat', 'system'));
end $$;
grant execute on function public.partner_quit(int, text) to authenticated;

-- admin: PRO müddəti (0 = götür)
create or replace function public.admin_pro_boost(p_user uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  perform public.sys_on();
  update pros set boost_until = case when coalesce(p_days, 0) > 0 then now() + make_interval(days => p_days) end, updated_at = now() where user_id = p_user;
  if not found then raise exception 'Xidmət profili tapılmadı'; end if;
  perform public.log_admin('pro_boost', p_user::text, jsonb_build_object('days', p_days));
end $$;
grant execute on function public.admin_pro_boost(uuid, int) to authenticated;

-- admin: xidmət profilini sil (hesab, rəylər, mesajlar qalır; siyahıdan çıxır)
create or replace function public.admin_remove_pro(p_user uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  perform public.sys_on();
  update service_offers set status = 'withdrawn' where pro_id = p_user and status = 'sent';
  update pros set status = 'left', avail = 'off', boost_until = null, admin_note = coalesce(nullif(trim(coalesce(p_reason, '')), ''), admin_note), updated_at = now()
   where user_id = p_user;
  if not found then raise exception 'Xidmət profili tapılmadı'; end if;
  update profiles set is_pro = false where id = p_user;
  perform public.log_admin('pro_remove', p_user::text, jsonb_build_object('note', p_reason));
end $$;
grant execute on function public.admin_remove_pro(uuid, text) to authenticated;
