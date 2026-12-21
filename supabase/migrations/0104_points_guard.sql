-- Bonus: eyni anda iki ödəniş (iki kassada) balansı mənfiyə salmasın.
-- Partnyorda bonusla ödəniş balansı aşırsa, əməliyyat tam geri qaytarılır (sətir kilidi ilə — paralel sorğular növbə ilə yoxlanır).
-- Bonus jurnalı (points_log) tətbiqdən dəyişdirilə və silinə bilməz.
CREATE OR REPLACE FUNCTION public.give_points(p_user uuid, p_delta integer, p_reason text, p_ref text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if p_user is null or p_delta = 0 then return; end if;
  perform public.sys_on();
  if p_delta < 0 and coalesce(p_ref, '') like 'place:%' then
    update profiles set points = points + p_delta where id = p_user and points + p_delta >= 0;
    if not found then raise exception 'Bonus balansı kifayət etmir'; end if;
  else
    update profiles set points = points + p_delta where id = p_user;
  end if;
  insert into points_log(user_id, delta, reason, ref) values (p_user, p_delta, p_reason, p_ref);
end $function$;

revoke update, delete, truncate on public.points_log from anon, authenticated;
