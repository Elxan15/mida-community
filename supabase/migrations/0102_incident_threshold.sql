-- Problemlər: təsdiq həddi binanın ölçüsünə görə. Əvvəl hər bina üçün eyni (məs. 4 nəfər) idi —
-- tətbiqdə 5 sakini olan binada problem demək olar heç vaxt təsdiqlənmirdi.
-- İndi: bina problemi üçün hədd = tətbiqdəki aktiv sakinlərin ~10%-i, ən az 2, ən çox ayardakı hədd.
create or replace function public.incident_need(p_scope text, p_building int) returns int
language sql stable security definer set search_path = public as $$
  select case when p_scope = 'building' and p_building is not null then
      least(greatest(1, public.auto_int('incident_confirm_threshold')),
            greatest(2, ceil((select count(*) from profiles where building_id = p_building and status = 'active') * 0.10)::int))
    else greatest(1, public.auto_int('incident_confirm_threshold')) end;
$$;

CREATE OR REPLACE FUNCTION public.incident_auto()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_mass int := greatest(2, public.auto_int('incident_mass_threshold'));
begin
  if new.confirm_count > coalesce(old.confirm_count, 0) then
    new.last_report_at := now();
    if new.status = 'pending' and public.auto_on('incident_auto_activate')
       and new.confirm_count >= public.incident_need(new.scope, new.building_id) then
      new.status := 'active';
      new.approved_at := now();
      perform public.auto_log('incident_activate', new.id::text, new.confirm_count || ' bildiriş');
    end if;
    if new.mass_at is null and new.confirm_count >= v_mass and new.status in ('pending', 'active') then
      new.mass_at := now();
      if new.status = 'pending' then new.status := 'active'; new.approved_at := now(); end if;
      perform public.auto_log('incident_mass', new.id::text, new.confirm_count || ' bildiriş');
      if public.auto_on('incident_mass_notify') then
        perform public.notify_users(
          public.audience(case new.scope when 'global' then 'all' else new.scope end, new.area_id, new.building_id),
          '🔴 Kütləvi problem: ' || coalesce(new.title, public.incident_label(new.kind)),
          new.confirm_count || ' sakin bildirib. Admin xəbərdardır.',
          jsonb_build_object('screen', 'incident', 'id', new.id));
      end if;
    end if;
  end if;
  if new.restored_count > coalesce(old.restored_count, 0) and new.status in ('active', 'pending')
     and public.auto_on('incident_auto_restore') and public.incident_restore_ok(new.id) then
    new.status := 'resolved';
    new.resolved_at := now();
    new.admin_message := coalesce(new.admin_message, 'Qonşular həll olunduğunu təsdiqlədi');
    perform public.auto_log('incident_restored', new.id::text, new.restored_count || ' nəfər "gəldi" dedi');
  end if;
  return new;
end $function$;
