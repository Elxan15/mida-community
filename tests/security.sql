-- Rollar üzrə təhlükəsizlik testləri (lokal test bazasında): bash pg.sh -f tests/security.sql
-- Hər yoxlama PASS/FAIL çap edir; heç nə yadda saxlanmır (rollback).
begin;
create temp table r(t text, ok boolean);
grant all on r to anon, authenticated;
create or replace function pg_temp.as_user(u uuid, sid text default 's') returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(u::text, ''), true),
         set_config('request.jwt.claims', case when u is null then '{"role":"anon"}' else json_build_object('sub', u, 'role', 'authenticated', 'session_id', sid)::text end, true);
$$;
do $$
declare res uuid := (select id from profiles where role = 'resident' and status = 'active' limit 1);
        adm uuid := (select id from profiles where role in ('admin','superadmin') and status = 'active' limit 1);
        ok boolean; v json;
begin
  -- 1) sakin özünə rol/bonus/təsdiq/reytinq/titul/kompleks verə bilmir
  perform pg_temp.as_user(res); set local role authenticated;
  update profiles set role = 'admin', points = 99999, verified = true, redeem_points = 999, cust_rating_avg = 5, title = 'x', is_pro = true where id = res;
  reset role;
  select role = 'resident' and points < 99999 and not verified and redeem_points = 0 and cust_rating_avg < 5 and title <> 'x' into ok from profiles where id = res;
  insert into r values ('sakin profilini yüksəldə bilmir', ok);
  -- 2) sakin admin deyil
  perform pg_temp.as_user(res);
  insert into r values ('sakin üçün is_admin() = false', not public.is_admin());
  -- 3) anonim admin funksiyası işlədə bilmir
  perform pg_temp.as_user(null);
  begin set local role anon; perform public.admin_stats(); reset role; insert into r values ('anonim admin_stats işlədə bilmir', false);
  exception when others then reset role; insert into r values ('anonim admin_stats işlədə bilmir', true); end;
  -- 4) sakin admin funksiyası işlədə bilmir
  perform pg_temp.as_user(res);
  begin set local role authenticated; perform public.admin_stats(); reset role; insert into r values ('sakin admin_stats işlədə bilmir', false);
  exception when others then reset role; insert into r values ('sakin admin_stats işlədə bilmir', true); end;
  -- 5) şifrə bərpası: sorğu şifrəni dəyişmir
  declare before text; ph text;
  begin
    select encrypted_password into before from auth.users where id = res;
    select phone into ph from profiles where id = res;
    insert into password_requests(phone) values (ph);
    insert into r values ('şifrə sorğusu şifrəni dəyişmir', (select encrypted_password from auth.users where id = res) is not distinct from before);
  end;
  -- 6) admin, iki addımlı giriş açıq, kod yazılmayan sessiyada admin deyil
  if adm is not null then
    perform pg_temp.as_user(adm, 'sA');
    insert into admin_mfa(user_id, secret, enabled_at) values (adm, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', now()) on conflict (user_id) do update set enabled_at = now();
    insert into r values ('2FA: kodsuz sessiyada admin deyil', not public.is_admin());
    perform public.mfa_verify(public.totp_at('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', floor(extract(epoch from now()) / 30)::bigint));
    insert into r values ('2FA: kodla sessiya admin olur', public.is_admin());
    perform pg_temp.as_user(adm, 'sB');
    insert into r values ('2FA: başqa sessiya yenə kod istəyir', not public.is_admin());
  end if;
  -- 7) şəxsi kod cədvəllərinə birbaşa giriş yoxdur
  insert into r values ('pw_codes/admin_mfa birbaşa oxunmur',
    not has_table_privilege('authenticated', 'pw_codes', 'SELECT') and not has_table_privilege('authenticated', 'admin_mfa', 'SELECT')
    and not has_table_privilege('anon', 'pw_codes', 'SELECT'));
  -- 8) mfa_check və totp daxili funksiyaları tətbiqdən çağırılmır
  insert into r values ('mfa_check tətbiqdən çağırılmır', not has_function_privilege('authenticated', 'public.mfa_check(uuid,text)', 'EXECUTE'));
end $$;
select case when ok then 'PASS' else 'FAIL' end, t from r;
rollback;
