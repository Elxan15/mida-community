-- Admin ana səhifəsi: «Sistemin vəziyyəti» — aktiv istifadəçilər (gün/həftə/ay), geri qayıtma,
-- xətalar, cavabsız asistan sualları, 24 saatdan çox cavabsız xidmət sorğuları, bildiriş alan cihazlar.
create or replace function public.admin_health() returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select json_build_object(
    'dau', (select count(distinct user_id) from app_opens where at > now() - interval '1 day'),
    'wau', (select count(distinct user_id) from app_opens where at > now() - interval '7 days'),
    'mau', (select count(distinct user_id) from app_opens where at > now() - interval '30 days'),
    -- keçən həftə aktiv olanlardan neçə faizi bu həftə də qayıdıb
    'ret7', (with prev as (select distinct user_id from app_opens where at between now() - interval '14 days' and now() - interval '7 days'),
                  cur as (select distinct user_id from app_opens where at > now() - interval '7 days')
             select case when count(*) = 0 then null else round(100.0 * count(*) filter (where user_id in (select user_id from cur)) / count(*)) end from prev),
    'new7', (select count(*) from profiles where created_at > now() - interval '7 days'),
    'errors24', (select count(*) from app_errors where at > now() - interval '1 day' and message not ilike 'permission denied for function%'),
    'fatal24', (select count(*) from app_errors where at > now() - interval '1 day' and fatal),
    'ai_open', (select count(*) from ai_unanswered where status = 'open'),
    'req_stale', (select count(*) from service_requests where status = 'open' and created_at < now() - interval '24 hours'),
    'devices', (select count(*) from push_tokens where updated_at > now() - interval '60 days')
  ) into v;
  return v;
end $$;
revoke all on function public.admin_health() from public, anon;
grant execute on function public.admin_health() to authenticated;
