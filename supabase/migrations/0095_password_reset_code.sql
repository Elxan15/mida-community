-- Şifrə bərpası: artıq heç kimin şifrəsi avtomatik dəyişmir.
-- Əvvəl: istənilən nömrə yazılanda həmin adamın şifrəsi dərhal dəyişir, müvəqqəti şifrə bildirişlə gedirdi.
-- İndi: hesabın sahibinə 10 dəqiqəlik 6 rəqəmli kod gedir; şifrə yalnız kod düzgün yazılanda dəyişir.
-- Kod bazada yalnız hash kimi saxlanır, 5 səhv cəhddən sonra yanır. Pullu SMS/xarici API yoxdur.
-- Köhnə versiyalar üçün sorğu «new» statusunda qalır — admin əvvəlki kimi kömək edə bilər.

create table if not exists public.pw_codes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  tries int not null default 0
);
alter table public.pw_codes enable row level security;
revoke all on public.pw_codes from anon, authenticated;

alter table public.password_requests add column if not exists code_sent_at timestamptz;

CREATE OR REPLACE FUNCTION public.password_auto_reset()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare t profiles; v text; v_digits text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9);
begin
  if length(v_digits) < 9 or not coalesce((public.auto_cfg() ->> 'password_auto')::boolean, true) then
    return null;
  end if;
  select * into t from profiles p
   where right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 9) = v_digits and p.status = 'active'
   limit 1;
  -- adminlərə və telefonunda tətbiq olmayanlara kod getmir — admin baxır
  if t.id is null or t.role in ('admin', 'superadmin')
     or not exists (select 1 from push_tokens k where k.user_id = t.id and k.updated_at > now() - interval '120 days') then
    return null;
  end if;
  -- 1 dəqiqədə bir koddan çox yox; saatda ən çox 5
  if exists (select 1 from pw_codes c where c.user_id = t.id and c.created_at > now() - interval '1 minute')
     or (select count(*) from password_requests r where r.user_id = t.id and r.code_sent_at > now() - interval '1 hour') >= 5 then
    return null;
  end if;
  v := lpad(floor(random() * 1000000)::int::text, 6, '0');
  insert into pw_codes(user_id, code_hash, created_at, expires_at, tries)
  values (t.id, crypt(v, gen_salt('bf')), now(), now() + interval '10 minutes', 0)
  on conflict (user_id) do update set code_hash = excluded.code_hash, created_at = now(), expires_at = excluded.expires_at, tries = 0;
  update password_requests set user_id = t.id, code_sent_at = now() where id = new.id;
  perform public.notify_users(array[t.id],
    case when t.lang = 'ru' then 'Код восстановления пароля' else 'Şifrə bərpa kodu' end,
    case when t.lang = 'ru' then 'Код: ' || v || ' · действует 10 минут. Если это были не вы — ничего не делайте, пароль не изменён.'
         else 'Kod: ' || v || ' · 10 dəqiqə etibarlıdır. Siz istəməmisinizsə, heç nə etməyin — şifrəniz dəyişməyib.' end,
    '{}'::jsonb);
  insert into admin_log(admin_id, action, target, details)
  values (null, 'password_code', t.id::text, jsonb_build_object('name', t.full_name));
  return null;
end $function$;

-- kod + yeni şifrə. Səhv cəhd sayı itməsin deyə xəta atmır, nəticə qaytarır.
CREATE OR REPLACE FUNCTION public.pw_reset_confirm(p_phone text, p_code text, p_password text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_digits text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9); v_uid uuid; c pw_codes;
begin
  if length(v_digits) < 9 then return json_build_object('ok', false, 'err', 'code'); end if;
  if length(coalesce(p_password, '')) < 8 then return json_build_object('ok', false, 'err', 'short'); end if;
  select id into v_uid from profiles p
   where right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 9) = v_digits and p.status = 'active'
     and p.role not in ('admin', 'superadmin')
   limit 1;
  if v_uid is null then return json_build_object('ok', false, 'err', 'code'); end if;
  select * into c from pw_codes where user_id = v_uid for update;
  if c.user_id is null or c.expires_at < now() then return json_build_object('ok', false, 'err', 'expired'); end if;
  if c.tries >= 5 then
    delete from pw_codes where user_id = v_uid;
    return json_build_object('ok', false, 'err', 'tries');
  end if;
  if c.code_hash <> crypt(regexp_replace(coalesce(p_code, ''), '\D', '', 'g'), c.code_hash) then
    update pw_codes set tries = tries + 1 where user_id = v_uid;
    return json_build_object('ok', false, 'err', 'code', 'left', greatest(0, 4 - c.tries));
  end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = v_uid;
  delete from pw_codes where user_id = v_uid;
  update password_requests set status = 'auto', handled_at = now(), temp_password = null
   where user_id = v_uid and status = 'new';
  update password_requests set status = 'done' where status = 'new'
   and right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9) = v_digits;
  insert into admin_log(admin_id, action, target, details) values (null, 'password_reset_by_code', v_uid::text, '{}'::jsonb);
  return json_build_object('ok', true);
end $function$;

revoke all on function public.pw_reset_confirm(text, text, text) from public;
grant execute on function public.pw_reset_confirm(text, text, text) to anon, authenticated;
