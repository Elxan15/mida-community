-- 0055: tester qeydiyyatında telefon nömrəsi + admin açarı (app_settings.tester_signup: '1' açıq, '0' bağlı)
alter table android_testers add column if not exists phone text;
insert into app_settings(key, value) values ('tester_signup', '1') on conflict (key) do nothing;

-- sayt üçün: qeydiyyat açıqdırmı (girişsiz oxunur)
create or replace function public.tester_signup_open() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select value from app_settings where key = 'tester_signup'), '1') <> '0';
$$;
grant execute on function public.tester_signup_open() to anon, authenticated;

drop function if exists public.android_tester_join(text, text);
create or replace function public.android_tester_join(p_email text, p_name text default null, p_phone text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(coalesce(p_email, ''))); ph text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if not public.tester_signup_open() then raise exception 'Qeydiyyat hazırda bağlıdır'; end if;
  if v !~ '^[a-z0-9._%+-]+@(gmail|googlemail)\.com$' then
    raise exception 'Yalnız Gmail ünvanı (…@gmail.com) yazın';
  end if;
  if ph <> '' and length(ph) < 9 then raise exception 'Telefon nömrəsi düzgün deyil'; end if;
  if (select count(*) from android_testers where created_at > now() - interval '1 minute') > 30 then
    raise exception 'Bir az sonra yenidən yoxlayın';
  end if;
  insert into android_testers(email, name, phone) values (v, nullif(left(trim(coalesce(p_name, '')), 80), ''), nullif(left(ph, 15), ''))
    on conflict (email) do update set phone = coalesce(excluded.phone, android_testers.phone), name = coalesce(excluded.name, android_testers.name)
    returning (xmax = 0) into strict p_name;  -- true = yeni sətir
  return case when p_name::boolean then 'ok' else 'exists' end;
end $$;
revoke all on function public.android_tester_join(text, text, text) from public;
grant execute on function public.android_tester_join(text, text, text) to anon, authenticated;

create or replace function public.android_tester_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_users(
    array(select id from profiles where role in ('admin', 'superadmin') and status = 'active'),
    '📲 Yeni Android tester',
    new.email || coalesce(' · ' || new.name, '') || coalesce(' · ' || new.phone, '') || ' — Play Console-a əlavə edin',
    jsonb_build_object('screen', 'admin_testers', 'cat', 'system'));
  return null;
exception when others then return null;
end $$;

create or replace function public.admin_android_testers() returns json
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() then coalesce(json_agg(t order by t.created_at desc), '[]'::json) end
    from (select id, email, name, phone, created_at, added_at from android_testers) t;
$$;
