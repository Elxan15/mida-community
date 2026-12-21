-- Təhlükəsizlik: istifadəçi öz profilində bonus xərcləmə limitini, müştəri reytinqini,
-- titulunu və kompleksini birbaşa dəyişə bilməsin (yalnız server funksiyaları / admin).
CREATE OR REPLACE FUNCTION public.guard_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() and not public.is_sys() then
    new.role := old.role; new.status := old.status; new.points := old.points;
    new.phone := old.phone; new.qr_secret := old.qr_secret; new.is_pro := old.is_pro;
    new.redeem_points := old.redeem_points; new.redeem_until := old.redeem_until;
    new.cust_rating_avg := old.cust_rating_avg; new.cust_rating_count := old.cust_rating_count;
    new.title := old.title; new.complex_id := old.complex_id;
  end if;
  if new.building_id is distinct from old.building_id then
    select number, area_id into new.building, new.area_id from buildings where id = new.building_id;
  end if;
  if new.role is distinct from old.role and not public.is_sys()
     and not exists (select 1 from profiles where id = auth.uid() and role = 'superadmin') then
    raise exception 'Rolu yalnız baş admin dəyişə bilər';
  end if;
  if trim(coalesce(new.full_name, '')) = '' then raise exception 'Ad və soyad mütləqdir'; end if;
  return new;
end $function$;
