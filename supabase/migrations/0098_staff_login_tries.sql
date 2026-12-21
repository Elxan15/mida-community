-- İşçi girişi: səhv kodda cəhd sayı itməsin (əvvəl exception tranzaksiyanı geri qaytarırdı, limit işləmirdi)
CREATE OR REPLACE FUNCTION public.staff_quick_login(p_phone text, p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_ph text := public.phone9(p_phone); r place_staff; v_uid uuid; v_email text; v_pw text; v_n int; v_prof profiles;
begin
  if v_ph is null or length(v_ph) <> 9 then raise exception 'Nömrəni düzgün yazın'; end if;
  select count(*) into v_n from staff_login_tries where phone = v_ph and at > now() - interval '1 hour';
  if v_n >= 6 then raise exception 'Çox cəhd. 1 saatdan sonra yenidən yoxlayın'; end if;
  insert into staff_login_tries(phone) values (v_ph);
  select s.* into r from place_staff s
   where s.phone = v_ph and s.code = trim(coalesce(p_code, ''))
     and (s.user_id is null or exists (select 1 from profiles pr where pr.id = s.user_id and pr.staff_only))
   order by s.id desc limit 1;
  -- xəta atmırıq: atsaq, cəhd qeydi geri alınır və limit işləmir
  if r.id is null then return json_build_object('error', 'Kod səhvdir və ya bu nömrə üçün deyil'); end if;
  v_email := '994' || v_ph || '@users.midasakinleri.com';
  select id into v_uid from auth.users where lower(email) = v_email;
  if v_uid is null then select id into v_uid from profiles where phone = '994' || v_ph limit 1; end if;
  if v_uid is not null then
    select * into v_prof from profiles where id = v_uid;
    if not coalesce(v_prof.staff_only, false) then
      raise exception 'Bu nömrə ilə tətbiqdə hesabınız var. Öz şifrənizlə daxil olun, sonra Profil → İşçi girişi.';
    end if;
  end if;
  v_pw := encode(gen_random_bytes(18), 'base64');
  if v_uid is null then
    v_uid := gen_random_uuid();
    if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'instance_id') then
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                              created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email, crypt(v_pw, gen_salt('bf')), now(),
              '{"provider":"email","providers":["email"]}'::jsonb,
              jsonb_build_object('phone', '994' || v_ph, 'full_name', r.name, 'is_resident', false, 'staff', true),
              now(), now(), '', '', '', '');
      insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (v_uid::text, v_uid, jsonb_build_object('sub', v_uid::text, 'email', v_email, 'phone', '994' || v_ph, 'email_verified', true),
              'email', now(), now(), now());
    else
      insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
      values (v_uid, v_email, crypt(v_pw, gen_salt('bf')), jsonb_build_object('phone', '994' || v_ph, 'full_name', r.name, 'is_resident', false));
    end if;
    if not exists (select 1 from profiles where id = v_uid) then
      insert into profiles (id, full_name, phone, is_resident) values (v_uid, r.name, '994' || v_ph, false);
    end if;
    update profiles set staff_only = true, is_resident = false where id = v_uid;
  else
    update auth.users set encrypted_password = crypt(v_pw, gen_salt('bf')), updated_at = now() where id = v_uid;
  end if;
  update place_staff set user_id = v_uid, joined_at = coalesce(joined_at, now()) where id = r.id;
  delete from staff_login_tries where phone = v_ph;
  return json_build_object('email', v_email, 'password', v_pw, 'place', (select name from places where id = r.place_id));
end $function$;
