-- 0077: Giriş etməmiş (anon) heç kim sakinlərin məlumatını görə bilməsin.
-- Tətbiq hər şeyi girişdən sonra göstərir, ona görə anon üçün yalnız giriş/qeydiyyat ekranlarının,
-- vidcetlərin, kuryer səhifəsinin və tester saytının lazım olanları açıq qalır.
-- Giriş etmiş sakinlər (authenticated) üçün heç nə dəyişmir.

-- 1) people görünüşü: ad, telefon, bina, mənzil — yalnız giriş etmişlər görür
revoke all on public.people from anon;

-- 2) Cədvəllər: anon-dan hər şeyi al, yalnız qeydiyyat ekranının oxuduqlarını və şifrə müraciətini saxla
revoke all on all tables in schema public from anon;
grant select on public.areas, public.buildings, public.complexes, public.place_categories, public.app_settings to anon;
grant insert on public.password_requests to anon;

-- 3) Funksiyalar: hamıya (PUBLIC) və anon-a verilmiş icazəni al.
--    Giriş etmişlərin və serverin (service_role) indiki icazəsi açıq şəkildə saxlanır, ona görə onlar üçün dəyişmir.
--    Uzantı funksiyalarına (pg_trgm) toxunulmur.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind in ('f', 'p')
       and pg_get_userbyid(p.proowner) = current_user
       and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    if has_function_privilege('authenticated', f.sig, 'EXECUTE') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if has_function_privilege('service_role', f.sig, 'EXECUTE') then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;

-- 4) Giriş etməmiş halda lazım olanlar geri açılır
grant execute on function public.is_admin() to anon;                -- RLS qaydalarında yoxlanır (anon üçün false)
grant execute on function public.is_superadmin() to anon;
grant execute on function public.phone_exists(text) to anon;          -- qeydiyyat
grant execute on function public.username_available(text) to anon;   -- qeydiyyat
grant execute on function public.staff_quick_login(text, text) to anon; -- işçi girişi
grant execute on function public.push_token_forget(text) to anon;     -- çıxışdan sonra bildiriş tokenini silmək
grant execute on function public.log_app_error(text, text, text, text, text, boolean) to anon;
grant execute on function public.tester_signup_open() to anon;        -- sayt: Android tester qeydiyyatı
grant execute on function public.android_tester_join(text, text, text) to anon;
grant execute on function public.courier_view(text) to anon;          -- kuryer səhifəsi (token ilə)
grant execute on function public.courier_action(text, text, text) to anon;
grant execute on function public.widget_feed(integer, integer, text) to anon;   -- ana ekran vidcetləri
grant execute on function public.widget_news(integer, text) to anon;
grant execute on function public.widget_buildings() to anon;
grant execute on function public.widget_personal(text, text) to anon;
grant execute on function public.widget_personal2(text, text) to anon;

-- 5) Gələcəkdə yaradılan cədvəllər də anon-a avtomatik açılmasın
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
