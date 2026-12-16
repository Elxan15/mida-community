-- 0089: 0077-dən sonra yaradılan funksiyalar yenə girişsiz (anon) istifadəçiyə açıq qalmışdı.
-- Səbəb: 0077 yalnız "public" sxemi üçün susma icazəsini dəyişmişdi; Postgres-də sxem üzrə qayda
-- ümumi qaydanın ÜSTÜNƏ əlavə olunur, ümumi qayda isə hər yeni funksiyanı hamıya (PUBLIC) açır.
-- Bu migrasiya: 1) ümumi qaydanı bağlayır, 2) 0077-dən sonra açıq qalanları yenidən bağlayır,
-- 3) girişsiz lazım olanları (qeydiyyat, vidcet, kuryer, tester) əvvəlki kimi açıq saxlayır.
-- Giriş etmiş sakinlər üçün heç nə dəyişmir.

-- 1) Bundan sonra yaradılan funksiyalar heç kimə avtomatik açılmasın (ümumi qayda)
alter default privileges revoke execute on functions from public;
alter default privileges revoke execute on functions from anon;
-- giriş etmiş sakinlər və server əvvəlki kimi yeni funksiyaları çağıra bilsin
alter default privileges grant execute on functions to authenticated, service_role;

-- 2) Mövcud funksiyalar: PUBLIC və anon icazəsini al, giriş etmiş və server icazəsini açıq saxla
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

-- 3) Girişsiz lazım olanlar (0077 ilə eyni siyahı)
grant execute on function public.is_admin() to anon;
grant execute on function public.is_superadmin() to anon;
grant execute on function public.phone_exists(text) to anon;
grant execute on function public.username_available(text) to anon;
grant execute on function public.staff_quick_login(text, text) to anon;
grant execute on function public.push_token_forget(text) to anon;
grant execute on function public.log_app_error(text, text, text, text, text, boolean) to anon;
grant execute on function public.tester_signup_open() to anon;
grant execute on function public.android_tester_join(text, text, text) to anon;
grant execute on function public.courier_view(text) to anon;
grant execute on function public.courier_action(text, text, text) to anon;
grant execute on function public.widget_feed(integer, integer, text) to anon;
grant execute on function public.widget_news(integer, text) to anon;
grant execute on function public.widget_buildings() to anon;
grant execute on function public.widget_personal(text, text) to anon;
grant execute on function public.widget_personal2(text, text) to anon;

-- 4) Trigger və plpgsql funksiyalarına sabit axtarış yolu (SQL funksiyalarına toxunulmur — sürət üçün)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_language l on l.oid = p.prolang
     where p.pronamespace = 'public'::regnamespace
       and p.prokind = 'f'
       and l.lanname = 'plpgsql'
       and pg_get_userbyid(p.proowner) = current_user
       and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
       and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
  loop
    execute format('alter function %s set search_path = public, extensions', f.sig);
  end loop;
end $$;
