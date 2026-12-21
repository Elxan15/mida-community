-- Adminlər üçün iki addımlı giriş (TOTP: Google Authenticator, Microsoft Authenticator və s.) — pulsuz, xarici API yoxdur.
-- Könüllüdür: admin özü açır. Açılandan sonra hər yeni girişdə (sessiyada) 6 rəqəmli kod tələb olunur;
-- kod yazılmayan sessiyada is_admin() = false olur, yəni admin funksiyaları serverdə işləmir.

create table if not exists public.admin_mfa (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  secret text not null,                -- base32
  enabled_at timestamptz,
  last_step bigint not null default 0, -- eyni kodun təkrar istifadəsinə qarşı
  tries int not null default 0,
  tries_at timestamptz
);
create table if not exists public.admin_mfa_sessions (
  session_id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  verified_at timestamptz not null default now()
);
alter table public.admin_mfa enable row level security;
alter table public.admin_mfa_sessions enable row level security;
revoke all on public.admin_mfa, public.admin_mfa_sessions from anon, authenticated;

create or replace function public.jwt_session_id() returns text
language sql stable as $$
  select nullif(coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::json ->> 'session_id', '');
$$;

-- base32 (RFC 4648) → bytea
create or replace function public.b32_decode(p text) returns bytea
language plpgsql immutable as $$
declare a text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; s text := upper(regexp_replace(p, '[^A-Za-z2-7]', '', 'g'));
        bits text := ''; out bytea := ''::bytea; i int; v int;
begin
  for i in 1..length(s) loop
    v := strpos(a, substr(s, i, 1)) - 1;
    bits := bits || lpad(v::bit(5)::text, 5, '0');
  end loop;
  i := 1;
  while i + 7 <= length(bits) loop
    out := out || set_byte('\x00'::bytea, 0, (('b' || substr(bits, i, 8))::text)::bit(8)::int);
    i := i + 8;
  end loop;
  return out;
end $$;

create or replace function public.b32_encode(p bytea) returns text
language plpgsql immutable as $$
declare a text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; bits text := ''; out text := ''; i int;
begin
  for i in 0..length(p) - 1 loop bits := bits || get_byte(p, i)::bit(8)::text; end loop;
  while length(bits) % 5 <> 0 loop bits := bits || '0'; end loop;
  i := 1;
  while i <= length(bits) loop
    out := out || substr(a, ('b' || substr(bits, i, 5))::bit(5)::int + 1, 1);
    i := i + 5;
  end loop;
  return out;
end $$;

-- RFC 6238 TOTP (SHA1, 30 san, 6 rəqəm)
create or replace function public.totp_at(p_secret text, p_step bigint) returns text
language plpgsql immutable set search_path = public, extensions as $$
declare msg bytea := '\x0000000000000000'::bytea; h bytea; o int; bin bigint; i int;
begin
  for i in 0..7 loop
    msg := set_byte(msg, 7 - i, ((p_step >> (8 * i)) & 255)::int);
  end loop;
  h := hmac(msg, public.b32_decode(p_secret), 'sha1');
  o := get_byte(h, 19) & 15;
  bin := ((get_byte(h, o) & 127)::bigint << 24) | (get_byte(h, o + 1)::bigint << 16) | (get_byte(h, o + 2)::bigint << 8) | get_byte(h, o + 3)::bigint;
  return lpad((bin % 1000000)::text, 6, '0');
end $$;

-- kodu yoxla (±1 addım), təkrar istifadəni və çoxlu cəhdi kəs. Uğurlu addımı qaytarır, yoxsa null.
create or replace function public.mfa_check(p_uid uuid, p_code text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare m admin_mfa; now_step bigint := floor(extract(epoch from now()) / 30); d int; c text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
begin
  select * into m from admin_mfa where user_id = p_uid for update;
  if m.user_id is null then return null; end if;
  if m.tries >= 5 and m.tries_at > now() - interval '15 minutes' then return null; end if;
  for d in -1..1 loop
    if now_step + d > m.last_step and public.totp_at(m.secret, now_step + d) = c then
      update admin_mfa set last_step = now_step + d, tries = 0 where user_id = p_uid;
      return now_step + d;
    end if;
  end loop;
  update admin_mfa set tries = case when tries_at > now() - interval '15 minutes' then tries + 1 else 1 end, tries_at = now() where user_id = p_uid;
  return null;
end $$;
revoke all on function public.mfa_check(uuid, text) from public, anon, authenticated;

-- admin? (rol + aktiv + iki addımlı giriş açıqdırsa, bu sessiya təsdiqlənib)
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin','superadmin') and status = 'active')
     and (not exists (select 1 from admin_mfa m where m.user_id = auth.uid() and m.enabled_at is not null)
          or exists (select 1 from admin_mfa_sessions s where s.session_id = public.jwt_session_id() and s.user_id = auth.uid()
                       and s.verified_at > now() - interval '30 days'));
$function$;

-- rolu adminə aid olan (kod yazılmasa da) — tətbiq bu məlumatla kod ekranını göstərir
create or replace function public.mfa_status() returns json
language plpgsql stable security definer set search_path = public as $$
declare r text; m admin_mfa;
begin
  select role into r from profiles where id = auth.uid() and status = 'active';
  if r is null or r not in ('admin', 'superadmin') then return json_build_object('admin', false); end if;
  select * into m from admin_mfa where user_id = auth.uid();
  return json_build_object('admin', true, 'enabled', m.enabled_at is not null,
    'verified', exists (select 1 from admin_mfa_sessions s where s.session_id = public.jwt_session_id() and s.user_id = auth.uid()
                          and s.verified_at > now() - interval '30 days'));
end $$;

-- qurulma: yeni gizli açar (hələ aktiv deyil). Artıq aktivdirsə, yalnız təsdiqlənmiş sessiyadan dəyişmək olar.
create or replace function public.mfa_setup() returns json
language plpgsql security definer set search_path = public, extensions as $$
declare r text; v_secret text; v_phone text; m admin_mfa;
begin
  select role, phone into r, v_phone from profiles where id = auth.uid() and status = 'active';
  if r is null or r not in ('admin', 'superadmin') then raise exception 'İcazə yoxdur'; end if;
  select * into m from admin_mfa where user_id = auth.uid();
  if m.enabled_at is not null and not public.is_admin() then raise exception 'Əvvəlcə mövcud kodla təsdiqləyin'; end if;
  v_secret := public.b32_encode(gen_random_bytes(20));
  insert into admin_mfa(user_id, secret, enabled_at, last_step) values (auth.uid(), v_secret, null, 0)
  on conflict (user_id) do update set secret = excluded.secret, enabled_at = null, last_step = 0, tries = 0;
  return json_build_object('secret', v_secret,
    'uri', 'otpauth://totp/MIDA%20Admin:' || coalesce(v_phone, 'admin') || '?secret=' || v_secret || '&issuer=MIDA%20Admin&digits=6&period=30');
end $$;

-- ilk kodla aktivləşdirmə; bu sessiya da təsdiqlənmiş sayılır
create or replace function public.mfa_enable(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare r text; sid text := public.jwt_session_id();
begin
  select role into r from profiles where id = auth.uid() and status = 'active';
  if r is null or r not in ('admin', 'superadmin') then raise exception 'İcazə yoxdur'; end if;
  if public.mfa_check(auth.uid(), p_code) is null then return json_build_object('ok', false); end if;
  update admin_mfa set enabled_at = now() where user_id = auth.uid();
  if sid is not null then
    insert into admin_mfa_sessions(session_id, user_id) values (sid, auth.uid())
    on conflict (session_id) do update set verified_at = now();
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'mfa_enable', auth.uid()::text, '{}'::jsonb);
  return json_build_object('ok', true);
end $$;

-- hər yeni girişdə kod
create or replace function public.mfa_verify(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare sid text := public.jwt_session_id();
begin
  if sid is null then raise exception 'Sessiya tapılmadı, yenidən daxil olun'; end if;
  if not exists (select 1 from admin_mfa where user_id = auth.uid() and enabled_at is not null) then
    return json_build_object('ok', true);
  end if;
  if public.mfa_check(auth.uid(), p_code) is null then return json_build_object('ok', false); end if;
  insert into admin_mfa_sessions(session_id, user_id) values (sid, auth.uid())
  on conflict (session_id) do update set verified_at = now();
  delete from admin_mfa_sessions where user_id = auth.uid() and verified_at < now() - interval '30 days';
  return json_build_object('ok', true);
end $$;

-- söndürmək: yalnız təsdiqlənmiş sessiyadan və cari kodla
create or replace function public.mfa_disable(p_code text) returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if public.mfa_check(auth.uid(), p_code) is null then return json_build_object('ok', false); end if;
  delete from admin_mfa where user_id = auth.uid();
  delete from admin_mfa_sessions where user_id = auth.uid();
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'mfa_disable', auth.uid()::text, '{}'::jsonb);
  return json_build_object('ok', true);
end $$;

revoke all on function public.mfa_status(), public.mfa_setup(), public.mfa_enable(text), public.mfa_verify(text), public.mfa_disable(text) from public, anon;
grant execute on function public.mfa_status(), public.mfa_setup(), public.mfa_enable(text), public.mfa_verify(text), public.mfa_disable(text) to authenticated;
