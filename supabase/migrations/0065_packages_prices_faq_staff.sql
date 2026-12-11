-- 0065: paketlər düzgün (imkanlar paketə görə), qiymət cədvəli, ustanın ağıllı avto-cavabı,
--       işçinin qeydiyyatsız girişi (nömrə + kod), asistanda nömrə axtarışı

-- ═══ 1. PAKETLƏR ═══
alter table partner_packages add column if not exists stats_full boolean not null default false;
update partner_packages set stats_full = (featured or push_quota > 0);
alter table places add column if not exists pkg_reminded_at timestamptz;

-- admin partnyorun paketini bir toxunuşla dəyişir
create or replace function public.admin_partner_set_package(p_place int, p_package int) returns void
language plpgsql security definer set search_path = public as $$
declare pl places; pk partner_packages;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into pl from places where id = p_place;
  select * into pk from partner_packages where id = p_package;
  if pl.id is null or pk.id is null then raise exception 'Tapılmadı'; end if;
  update places set package_id = pk.id,
         -- seçilmiş pin yalnız paketdə varsa; aşağı paketə keçəndə götürülür
         featured_until = case when pk.featured then greatest(coalesce(featured_until, now()), coalesce(package_until, partner_until, now() + interval '1 month'))
                               else null end,
         pkg_reminded_at = null, updated_at = now()
   where id = pl.id;
  if pl.owner_id is not null then
    perform public.notify_users(array[pl.owner_id], '📦 Paketiniz dəyişdi: ' || pk.name, pl.name || ' — yeni imkanlar paneldə',
      jsonb_build_object('screen', 'partner', 'id', pl.id, 'cat', 'system'));
  end if;
end $$;
grant execute on function public.admin_partner_set_package(int, int) to authenticated;

-- "Həftənin partnyoru": ana səhifə banneri olan paketlərdən, hər həftə növbə ilə biri
create or replace function public.week_partner() returns json
language sql stable security definer set search_path = public as $$
  with c as (
    select p.id, p.name, p.category, coalesce(p.image_url, p.photos[1]) img, p.discount_text, p.flash_text, p.orders_on,
           row_number() over (order by p.id) - 1 rn, count(*) over () n
      from places p join partner_packages k on k.id = p.package_id
     where p.is_active and p.is_partner and k.home_banner and coalesce(p.partner_status, 'active') = 'active'
       and (p.package_until is null or p.package_until > now()))
  select row_to_json(x) from (
    select id, name, category, img, discount_text, flash_text, orders_on from c
     where rn = (extract(week from now() at time zone 'Asia/Baku')::int % greatest(n, 1))) x;
$$;
grant execute on function public.week_partner() to authenticated;

-- paketin bitməsinə 3 gün qalanda partnyora xatırlatma (gündə bir dəfə)
create or replace function public.partner_package_remind() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0;
begin
  for r in select p.id, p.name, p.owner_id, p.package_until, k.name kname from places p join partner_packages k on k.id = p.package_id
            where p.is_partner and p.owner_id is not null and p.package_until between now() and now() + interval '3 days'
              and (p.pkg_reminded_at is null or p.pkg_reminded_at < p.package_until - interval '4 days') loop
    perform public.notify_users(array[r.owner_id], '⏳ ' || r.kname || ' paketi ' || to_char(r.package_until at time zone 'Asia/Baku', 'DD.MM') || ' bitir',
      r.name || ' — yeniləmək üçün paneldə «Paket» bölməsinə keçin', jsonb_build_object('screen', 'partner', 'id', r.id, 'cat', 'system'));
    perform public.notify_admins('⏳ Paket bitir: ' || r.name, r.kname || ' · ' || to_char(r.package_until at time zone 'Asia/Baku', 'DD.MM'),
      jsonb_build_object('screen', 'admin_partners'));
    update places set pkg_reminded_at = now() where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
do $$ begin
  perform cron.schedule('mida_pkg_remind', '7 5 * * *', 'select public.partner_package_remind()');
exception when others then raise notice 'cron.schedule alınmadı: %', sqlerrm;
end $$;

-- ═══ 2. QİYMƏT CƏDVƏLİ ═══
create table if not exists pro_prices (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 80),
  price numeric(10,2) check (price is null or price >= 0),
  price_from boolean not null default false,
  unit text check (unit is null or length(unit) <= 24),
  note text check (note is null or length(note) <= 160),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pro_prices_user on pro_prices(user_id, sort_order);
alter table pro_prices enable row level security;
drop policy if exists pro_prices_read on pro_prices;
create policy pro_prices_read on pro_prices for select using (true);
drop policy if exists pro_prices_own on pro_prices;
create policy pro_prices_own on pro_prices for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
grant select, insert, update, delete on pro_prices to authenticated;
grant usage, select on sequence pro_prices_id_seq to authenticated;

-- mesajda göndərmək üçün qiymətlər mətni
create or replace function public.pro_price_text(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select '💰 Qiymətlərim:' || chr(10) || string_agg('• ' || x.title || ' — ' ||
           case when x.price is null then 'razılaşma ilə'
                else case when x.price_from then x.price::numeric(10,0)::text || ' ₼-dan' else trim(to_char(x.price, 'FM999990.##')) || ' ₼' end
                     || coalesce(' / ' || nullif(trim(x.unit), ''), '') end, chr(10) order by x.sort_order, x.id)
    from pro_prices x where x.user_id = p_user
  having count(*) > 0;
$$;
grant execute on function public.pro_price_text(uuid) to authenticated;

-- ═══ 3. USTANIN AĞILLI AVTO-CAVABI ═══
create table if not exists pro_faq (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  question text not null check (length(trim(question)) between 2 and 120),
  keywords text[] not null default '{}',
  answer text not null check (length(trim(answer)) between 1 and 800),
  enabled boolean not null default true,
  hits int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pro_faq_user on pro_faq(user_id);
alter table pro_faq enable row level security;
drop policy if exists pro_faq_own on pro_faq;
create policy pro_faq_own on pro_faq for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
grant select, insert, update, delete on pro_faq to authenticated;
grant usage, select on sequence pro_faq_id_seq to authenticated;
alter table pros add column if not exists faq_on boolean not null default true;

-- müştəri yazanda: uyğun sual tapılsa — ustanın adından dərhal cavab; "neçəyə" soruşulsa — qiymət cədvəli
create or replace function public.pro_faq_auto(p_conv bigint, p_pro uuid, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare q text := ' ' || public.ai_norm(coalesce(p_text, '')) || ' '; f pro_faq; v_best int := 0; v_sc int; r pro_faq; v_prices text;
begin
  if p_pro is null or auth.uid() = p_pro or length(trim(coalesce(p_text, ''))) < 2 then return; end if;
  if not exists (select 1 from pros p where p.user_id = p_pro and p.status = 'approved' and p.faq_on) then return; end if;
  for r in select * from pro_faq where user_id = p_pro and enabled loop
    select count(*) into v_sc from unnest(r.keywords) k where length(trim(k)) >= 2 and position(' ' || public.ai_norm(k) in q) > 0;
    if v_sc > v_best then v_best := v_sc; f := r; end if;
  end loop;
  if f.id is not null then
    if exists (select 1 from messages m where m.conv_id = p_conv and m.sender_id = p_pro and (m.meta ->> 'faq') = f.id::text
                and m.created_at > now() - interval '12 hours') then return; end if;
    insert into messages(conv_id, sender_id, kind, body, meta)
    values (p_conv, p_pro, 'text', f.answer, jsonb_build_object('auto', true, 'faq', f.id::text));
    update pro_faq set hits = hits + 1 where id = f.id;
    update conversations set last_at = now(), last_text = left(f.answer, 120) where id = p_conv;
    return;
  end if;
  -- qiymət soruşulub, amma uyğun sual yazılmayıb → qiymət cədvəli
  if q ~ '(qiymet|necey|nece manat|nece pul|neceye|qiymeti|price|сколько|цен|стоим)' then
    v_prices := public.pro_price_text(p_pro);
    if v_prices is null then return; end if;
    if exists (select 1 from messages m where m.conv_id = p_conv and m.sender_id = p_pro and (m.meta ->> 'faq') = 'prices'
                and m.created_at > now() - interval '12 hours') then return; end if;
    insert into messages(conv_id, sender_id, kind, body, meta)
    values (p_conv, p_pro, 'text', v_prices || chr(10) || 'Dəqiq qiyməti işə baxandan sonra deyəcəm.', jsonb_build_object('auto', true, 'faq', 'prices'));
    update conversations set last_at = now(), last_text = '💰 Qiymətlərim' where id = p_conv;
  end if;
end $$;

-- send_message_x-ə qoşulur (mətn mesajından sonra, köhnə "işdəyəm" avto-cavabından əvvəl)
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.send_message_x(bigint, text, text, text[], double precision, double precision, bigint, bigint, jsonb)'::regprocedure) into d;
  if position('pro_faq_auto' in d) > 0 then return; end if;
  n := replace(d, '  -- avto-cavab: xidmət göstərən',
    '  if p_kind = ''text'' then perform public.pro_faq_auto(p_conv, v_other, p_body); end if;' || chr(10) || '  -- avto-cavab: xidmət göstərən');
  if n = d then raise exception 'send_message_x: yer tapılmadı'; end if;
  execute n;
end $$;

-- ═══ 4. İŞÇİ GİRİŞİ: nömrə + kod, qeydiyyatsız ═══
alter table profiles add column if not exists staff_only boolean not null default false;
create table if not exists staff_login_tries (phone text not null, at timestamptz not null default now());
create index if not exists staff_login_tries_p on staff_login_tries(phone, at);
alter table staff_login_tries enable row level security;

create or replace function public.staff_quick_login(p_phone text, p_code text) returns json
language plpgsql security definer set search_path = public, extensions as $$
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
  if r.id is null then raise exception 'Kod səhvdir və ya bu nömrə üçün deyil'; end if;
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
end $$;
revoke all on function public.staff_quick_login(text, text) from public;
grant execute on function public.staff_quick_login(text, text) to anon, authenticated;

-- ═══ 5. ASİSTAN: nömrə yazılanda kimin nömrəsidir ═══
create or replace function public.ai_phone_lookup(p_text text, p_ru boolean) returns json
language plpgsql stable security definer set search_path = public as $$
declare v9 text := right(regexp_replace(coalesce(p_text, ''), '\D', '', 'g'), 9); v_cards json;
begin
  if length(regexp_replace(coalesce(p_text, ''), '[\s\d\+\-\(\)]', '', 'g')) > 0 or length(regexp_replace(coalesce(p_text, ''), '\D', '', 'g')) not between 9 and 13 then
    return null;
  end if;
  select coalesce(json_agg(x), '[]'::json) into v_cards from (
    (select 'phone' as type, b.id::text as id, b.name as title, b.phone as sub, '📞' as emoji from phonebook b
      where b.is_active and (right(regexp_replace(coalesce(b.phone, ''), '\D', '', 'g'), 9) = v9 or right(regexp_replace(coalesce(b.phone2, ''), '\D', '', 'g'), 9) = v9
                              or right(regexp_replace(coalesce(b.whatsapp, ''), '\D', '', 'g'), 9) = v9) limit 3)
    union all
    (select 'pro', pr.user_id::text, coalesce(nullif(pr.title, ''), p.full_name), p.full_name, '🛠' from pros pr join profiles p on p.id = pr.user_id
      where pr.status = 'approved' and not coalesce(p.hide_phone, false) and right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 9) = v9 limit 3)
    union all
    (select 'place', pl.id::text, pl.name, coalesce(pl.address, ''), '📍' from places pl
      where pl.is_active and (right(regexp_replace(coalesce(pl.phone, ''), '\D', '', 'g'), 9) = v9 or right(regexp_replace(coalesce(pl.whatsapp, ''), '\D', '', 'g'), 9) = v9) limit 3)
  ) x;
  if json_array_length(v_cards) > 0 then
    return json_build_object('reply', public.ai_l(p_ru, 'Bu nömrə 👇', 'Этот номер 👇'), 'cards', v_cards, 'actions', '[]'::json, 'intent', 'phone');
  end if;
  return json_build_object('reply', public.ai_l(p_ru, 'Bu nömrə telefon kitabçasında, ustalar və obyektlər arasında yoxdur. Sakinlərin nömrələri gizli saxlanılır.',
                                               'Этого номера нет в справочнике, среди мастеров и объектов. Номера жителей скрыты.'),
                           'cards', '[]'::json, 'intent', 'phone',
                           'actions', json_build_array(json_build_object('label', public.ai_l(p_ru, '📞 Telefon kitabçası', '📞 Справочник'), 'route', '/phonebook')));
end $$;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.ai_ask(text)'::regprocedure) into d;
  if position('ai_phone_lookup' in d) > 0 then return; end if;
  n := replace(d, '  select name into v_bname from buildings where id = me.building_id;',
    '  select name into v_bname from buildings where id = me.building_id;' || chr(10) ||
    '  -- 0) yalnız nömrə yazılıb → kimin nömrəsidir' || chr(10) ||
    '  v_cards := public.ai_phone_lookup(p_text, v_ru);' || chr(10) ||
    '  if v_cards is not null then insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), ''phone''); return v_cards; end if;' || chr(10) ||
    '  v_cards := ''[]'';');
  if n = d then raise exception 'ai_ask: yer tapılmadı'; end if;
  execute n;
end $$;

-- köhnə "cavabsız" siyahısından təkcə nömrə yazılanlar çıxır (artıq asistan özü tapır)
update ai_unanswered set status = 'answered', answer = '(nömrə axtarışı)'
 where coalesce(status, 'new') <> 'answered' and regexp_replace(text, '[\s\d\+\-\(\)]', '', 'g') = '' and length(regexp_replace(text, '\D', '', 'g')) between 9 and 13;

create or replace function public.pro_set_faq_on(p_on boolean) returns void
language sql security definer set search_path = public as $$
  update pros set faq_on = coalesce(p_on, true), updated_at = now() where user_id = auth.uid();
$$;
grant execute on function public.pro_set_faq_on(boolean) to authenticated;
