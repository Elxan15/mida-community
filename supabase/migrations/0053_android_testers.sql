-- 0053: saytdan (midasakinleri.com/android) Android test istifadəçisi kimi Gmail qeydiyyatı
create table if not exists android_testers (
  id bigserial primary key,
  email text not null unique,
  name text,
  created_at timestamptz not null default now(),
  added_at timestamptz            -- admin Play Console-a əlavə edəndə
);
alter table android_testers enable row level security;
drop policy if exists at_admin on android_testers;
create policy at_admin on android_testers for all using (public.is_admin()) with check (public.is_admin());

-- hamı (giriş etmədən də) yalnız bu funksiya ilə yaza bilər
create or replace function public.android_tester_join(p_email text, p_name text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(coalesce(p_email, '')));
begin
  if v !~ '^[a-z0-9._%+-]+@(gmail|googlemail)\.com$' then
    raise exception 'Yalnız Gmail ünvanı (…@gmail.com) yazın';
  end if;
  if (select count(*) from android_testers where created_at > now() - interval '1 minute') > 30 then
    raise exception 'Bir az sonra yenidən yoxlayın';
  end if;
  insert into android_testers(email, name) values (v, nullif(left(trim(coalesce(p_name, '')), 80), ''))
    on conflict (email) do nothing;
  return case when found then 'ok' else 'exists' end;
end $$;
revoke all on function public.android_tester_join(text, text) from public;
grant execute on function public.android_tester_join(text, text) to anon, authenticated;
