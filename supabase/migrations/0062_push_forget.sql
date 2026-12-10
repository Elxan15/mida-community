-- 0062: çıxılmış telefona bildiriş getməsin — token sessiya olmadan da silinə bilsin (giriş vaxtı keçibsə, oflayn çıxıbsa)
create or replace function public.push_token_forget(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from push_tokens where token = p_token and p_token like 'ExponentPushToken[%';
$$;
grant execute on function public.push_token_forget(text) to anon, authenticated;
notify pgrst, 'reload schema';
