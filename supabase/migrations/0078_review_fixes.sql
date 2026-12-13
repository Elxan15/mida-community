-- 0078: yoxlamada tapılan xətalar (Dek 13)
--  1) Yeni qeydiyyatlar: sakin kartı və bütün kompleksə problem yazmaq admin təsdiqindən sonra.
--     Mövcud bütün hesablar avtomatik təsdiqli sayılır (heç kim bağlanmır).
--     Yoxlama Avtomatlaşdırma ayarında "resident_review" ilə açılır (default bağlı — admin ekranı yeni versiyada gəlir).
--  2) Problem təsdiqi yalnız həmin binanın/ərazinin sakinləri tərəfindən.
--  3) Ümumi söhbət: yeni sakinə köhnə mesajlar "oxunmamış" sayılmasın.
--  4) content_reach (paylaşım statistikası) yenidən.
--  5) Şifrə sorğuları: limit, müvəqqəti şifrə bazada saxlanmasın, 8 rəqəm.
--  6) MİDA 1-də təkrarlanan "29" binası birləşdirilir + eyni nömrə qadağası.

-- ── 1. Sakin təsdiqi ──
-- default true ilə əlavə olunur ki, mövcud hesablar dərhal təsdiqli olsun (trigger işə düşmür), sonra default false.
alter table public.profiles add column if not exists resident_ok boolean not null default true;
alter table public.profiles alter column resident_ok set default false;
alter table public.profiles add column if not exists resident_ok_at timestamptz;

CREATE OR REPLACE FUNCTION public.auto_cfg()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v jsonb := '{}'::jsonb;
begin
  begin
    select coalesce(nullif(trim(value), ''), '{}')::jsonb into v from app_settings where key = 'automation';
  exception when others then v := '{}'::jsonb;
  end;
  return jsonb_build_object(
    'incident_auto_activate', true,
    'incident_confirm_threshold', 3,
    'incident_mass_threshold', 10,
    'incident_mass_notify', true,
    'incident_cluster', true,
    'incident_cluster_min', 2,
    'incident_cluster_notify_area', true,
    'incident_auto_restore', true,
    'incident_auto_close', true,
    'incident_close_hours', 24,
    'incident_fade_hours', 6,             -- bu qədər vaxt yeni təsdiq yoxdursa problem "solur"
    'incident_pending_expire_hours', 12,
    'phonebook_auto_merge', true,
    'phonebook_auto_approve', false,
    'phonebook_approve_votes', 3,
    'flash_max_hours', 24,
    'password_auto', true,                -- şifrə bərpası: tətbiq quraşdırılıbsa yeni şifrə bildirişlə gedir
    'resident_review', false              -- yeni qeydiyyat admin təsdiqi gözləsin (kart, bütün kompleksə problem)
  ) || coalesce(v, '{}'::jsonb);
end $function$;

create or replace function public.guard_resident() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() or public.is_sys() then return new; end if;
  if tg_op = 'INSERT' then
    new.resident_ok := not coalesce((public.auto_cfg() ->> 'resident_review')::boolean, false);
    new.resident_ok_at := null;
  else
    new.resident_ok := old.resident_ok; new.resident_ok_at := old.resident_ok_at;
  end if;
  return new;
end $$;
drop trigger if exists guard_resident on public.profiles;
create trigger guard_resident before insert or update on public.profiles
  for each row execute function public.guard_resident();

create or replace function public.resident_ok(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select resident_ok or role in ('admin', 'superadmin') from profiles where id = p_user), false);
$$;
grant execute on function public.resident_ok(uuid) to authenticated;

create or replace function public.admin_residents_pending()
returns table(id uuid, full_name text, phone text, building_id int, apartment text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return query
    select p.id, p.full_name, p.phone, p.building_id, p.apartment::text, p.created_at
      from profiles p
     where not p.resident_ok and p.status = 'active' and p.role not in ('admin', 'superadmin')
     order by p.created_at;
end $$;
grant execute on function public.admin_residents_pending() to authenticated;

create or replace function public.admin_resident_approve(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare v uuid[];
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  perform public.sys_on();
  with u as (
    update profiles set resident_ok = true, resident_ok_at = now()
     where id = any(p_ids) and not resident_ok returning id)
  select array_agg(id) into v from u;
  if v is not null then
    perform public.notify_users(v, '✅ Hesabınız təsdiqləndi',
      'Sakin kartınız aktivdir. İndi partnyorlarda endirimdən istifadə edə bilərsiniz.',
      jsonb_build_object('screen', 'card'));
    insert into admin_log(admin_id, action, target, details)
      values (auth.uid(), 'resident_approve', array_length(v, 1)::text, jsonb_build_object('ids', to_jsonb(v)));
  end if;
  return coalesce(array_length(v, 1), 0);
end $$;
grant execute on function public.admin_resident_approve(uuid[]) to authenticated;

-- admin paneli sayğacı
create or replace function public.admin_stats()
 returns json language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return json_build_object(
    'users', (select count(*) from profiles where status = 'active'),
    'users_week', (select count(*) from profiles where created_at > now() - interval '7 days'),
    'residents_pending', (select count(*) from profiles where not resident_ok and status = 'active' and role not in ('admin', 'superadmin')),
    'pros_pending', (select count(*) from pros where status = 'pending'),
    'pros', (select count(*) from pros where status = 'approved'),
    'incidents_pending', (select count(*) from incidents where status = 'pending'),
    'incidents_active', (select count(*) from incidents where status = 'active'),
    'requests_open', (select count(*) from service_requests where status = 'open'),
    'requests_done', (select count(*) from service_requests where status = 'done'),
    'scans_today', (select count(*) from card_scans where created_at > date_trunc('day', now())),
    'scans_month', (select count(*) from card_scans where created_at > date_trunc('month', now())),
    'points_total', (select coalesce(sum(points), 0) from profiles),
    'password_requests', (select count(*) from password_requests where status = 'new'),
    'posts_week', (select count(*) from posts where created_at > now() - interval '7 days'));
end $function$;

-- sakin kartı: təsdiqlənməmiş hesab partnyorda istifadə olunmur
CREATE OR REPLACE FUNCTION public.scan_card(p_token text, p_mode text, p_place integer, p_amount numeric, p_note text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid; u profiles; pl places; v_req bigint; v_title text;
        v_amt numeric := round(coalesce(p_amount, 0), 2); v_disc numeric := 0; v_rest numeric := 0;
        v_use int := 0; v_use_azn numeric := 0; v_paid numeric := 0; v_earn int := 0; v_msg text;
begin
  v_uid := public.card_user(p_token);
  if v_uid = auth.uid() then raise exception 'Öz kartınızı oxuda bilməzsiniz'; end if;
  select * into u from profiles where id = v_uid;

  if p_mode = 'partner' then
    select * into pl from places where id = p_place;
    if pl.id is null or not public.can_work_place(pl.id) then
      raise exception 'Bu obyekt sizin hesabınıza bağlı deyil';
    end if;
    if not pl.is_partner then raise exception 'Bu obyekt hələ İcma partnyoru deyil'; end if;
    if not pl.card_on then raise exception 'Sakin kartı bu partnyorda bağlıdır. Panel → Ayarlar-dan açın.'; end if;
    if not public.resident_ok(v_uid) then
      raise exception 'Bu sakinin hesabı hələ təsdiqlənməyib — kart aktiv deyil';
    end if;
    if v_amt < 0 or v_amt > 100000 then raise exception 'Məbləğ düzgün deyil'; end if;

    if v_amt > 0 then
      v_disc := round(v_amt * pl.discount_percent / 100, 2);
      v_rest := v_amt - v_disc;
      if pl.bonus_accept and u.redeem_until > now() and u.redeem_points > 0 and u.points > 0 then
        v_use := floor(least(v_rest * pl.bonus_max_pct / 100, least(u.redeem_points, u.points) * pl.bonus_rate) / pl.bonus_rate);
        v_use_azn := round(v_use * pl.bonus_rate, 2);
      end if;
      v_paid := v_rest - v_use_azn;
      v_earn := least(1000, floor(v_paid * pl.bonus_per_azn))::int;
    elsif not exists (select 1 from card_scans where kind = 'partner' and user_id = v_uid and place_id = p_place
                        and created_at > now() - interval '12 hours') then
      v_earn := 2;   -- məbləğsiz ziyarət bonusu
    end if;

    if v_use > 0 then
      perform public.give_points(v_uid, -v_use, pl.name || ' — bonusla ödəniş', 'place:' || p_place);
    end if;
    if v_earn > 0 then
      perform public.give_points(v_uid, v_earn, pl.name || ' — alış bonusu', 'place:' || p_place);
    end if;
    perform public.sys_on();
    update profiles set redeem_points = 0, redeem_until = null where id = v_uid and v_use > 0;

    insert into card_scans(kind, scanner_id, user_id, place_id, amount, discount, bonus_used, bonus_azn, paid, points, note)
      values ('partner', auth.uid(), v_uid, p_place, nullif(v_amt, 0), v_disc, v_use, v_use_azn, case when v_amt > 0 then v_paid end, v_earn, nullif(trim(p_note), ''));

    v_msg := case when v_amt > 0 then
               'Hesab ' || v_amt || ' ₼' ||
               case when v_disc > 0 then ' · endirim ' || v_disc || ' ₼' else '' end ||
               case when v_use > 0 then ' · ' || v_use || ' bonus (' || v_use_azn || ' ₼)' else '' end ||
               ' · ödədiniz ' || v_paid || ' ₼'
             else coalesce(pl.discount_text, 'Sakin kartınız istifadə olundu') end ||
             case when v_earn > 0 then ' · +' || v_earn || ' bonus' else '' end;
    perform public.notify_users(array[v_uid], pl.name || ' 🎁', v_msg, '{"screen":"points"}');
    return json_build_object('ok', true, 'mode', 'partner', 'name', u.full_name,
      'building', (select name from buildings where id = u.building_id),
      'amount', v_amt, 'discount', v_disc, 'discount_percent', pl.discount_percent,
      'bonus_used', v_use, 'bonus_azn', v_use_azn, 'to_pay', v_paid, 'earned', v_earn, 'offer', pl.discount_text);

  elsif p_mode = 'job' then
    select r.id, r.title into v_req, v_title from service_requests r join service_offers o on o.id = r.chosen_offer
     where r.customer_id = v_uid and o.pro_id = auth.uid() and r.status = 'assigned'
     order by r.updated_at desc limit 1;
    if v_req is null then raise exception 'Bu sakinlə aktiv razılaşmanız yoxdur'; end if;
    insert into card_scans(kind, scanner_id, user_id, request_id, amount, note)
      values ('job', auth.uid(), v_uid, v_req, nullif(v_amt, 0), nullif(trim(p_note), ''));
    perform public.finish_request(v_req, true);
    return json_build_object('ok', true, 'mode', 'job', 'name', u.full_name, 'request', v_title, 'request_id', v_req);
  else
    if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
    return json_build_object('ok', true, 'mode', 'verify', 'name', u.full_name, 'building', (select name from buildings where id = u.building_id),
                             'apartment', u.apartment, 'resident_ok', u.resident_ok);
  end if;
end $function$;

-- ── 2. Problemlər ──
CREATE OR REPLACE FUNCTION public.report_incident(p_kind text, p_scope text, p_area integer, p_building integer, p_title text, p_note text, p_photo text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me profiles; v_id bigint; v_merged boolean := false; v_b int; v_a int; v_scope text := coalesce(p_scope, 'building');
begin
  perform public.rl_hit('inc_h', 10, 3600); perform public.rl_hit('inc_d', 30, 86400);
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Giriş edin'; end if;
  if v_scope in ('global', 'area') and not public.resident_ok(me.id) then
    raise exception 'Bütün kompleks və ya ərazi üçün problemi hesabınız təsdiqləndikdən sonra yaza bilərsiniz. Hələlik öz binanızı seçin.';
  end if;
  v_b := case when v_scope = 'building' then coalesce(p_building, me.building_id) end;
  v_a := case when v_scope = 'global' then null
              else coalesce(p_area, (select area_id from buildings where id = v_b), me.area_id) end;
  if v_scope = 'building' and v_b is null then raise exception 'Binanı seçin'; end if;

  if p_kind <> 'diger' then
    select id into v_id from incidents
     where kind = p_kind and status in ('pending','active')
       and coalesce(last_report_at, created_at) > now() - interval '12 hours'
       and (scope = 'global'
            or (scope = 'area' and area_id is not distinct from v_a and v_scope <> 'global')
            or (scope = 'building' and v_scope = 'building' and building_id = v_b))
     order by (scope = 'global') desc, (scope = 'area') desc, id desc limit 1;
  end if;

  if v_id is not null then
    insert into incident_reports(incident_id, user_id, type) values (v_id, me.id, 'down') on conflict do nothing;
    if found then
      perform public.sys_on();
      update incidents set confirm_count = confirm_count + 1 where id = v_id;
    else
      perform public.sys_on();
      update incidents set last_report_at = now() where id = v_id;
    end if;
    v_merged := true;
  else
    insert into incidents(kind, scope, area_id, building_id, title, note, photo_url, created_by, last_report_at)
    values (p_kind, v_scope, v_a, v_b, nullif(trim(p_title), ''), nullif(trim(p_note), ''), nullif(p_photo, ''), me.id, now())
    returning id into v_id;
    insert into incident_reports(incident_id, user_id, type) values (v_id, me.id, 'down');
    perform public.notify_admins('Yeni problem: ' || public.incident_label(p_kind),
      coalesce(nullif(trim(p_title), ''), nullif(trim(p_note), ''), me.full_name),
      jsonb_build_object('screen', 'incident', 'id', v_id));
  end if;
  return json_build_object('id', v_id, 'merged', v_merged);
end $function$;

CREATE OR REPLACE FUNCTION public.confirm_incident(p_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c int;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  if not public.can_vote_incident(p_id) then raise exception 'Yalnız bu binanın sakinləri təsdiq edə bilər'; end if;
  insert into incident_reports(incident_id, user_id, type) values (p_id, auth.uid(), 'down') on conflict do nothing;
  if found then perform public.sys_on(); update incidents set confirm_count = confirm_count + 1 where id = p_id; end if;
  select confirm_count into c from incidents where id = p_id;
  return c;
end $function$;

-- ── 3. Ümumi söhbət: qeydiyyatdan əvvəlki mesajlar oxunmamış sayılmır ──
CREATE OR REPLACE FUNCTION public.hall_unread()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select least(count(*), 999)::int from hall_messages m join profiles me on me.id = auth.uid() and me.complex_id = m.complex_id
   where m.deleted_at is null and m.hidden_at is null and m.sender_id is distinct from auth.uid()
     and m.kind not in ('notice')
     and m.created_at > greatest(now() - interval '30 days', me.created_at)
     and m.id > coalesce((select last_read_id from hall_reads r where r.complex_id = me.complex_id and r.user_id = me.id), 0);
$function$;

-- ── 4. Paylaşım statistikası ──
create or replace function public.content_reach(p_target text, p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() or auth.uid() = (case p_target when 'post' then (select author_id from posts where id = p_id) else (select created_by from announcements where id = p_id) end)
    then (select json_build_object('notified', count(distinct n.user_id),
                                   'phones', count(distinct n.user_id) filter (where exists (select 1 from push_tokens t where t.user_id = n.user_id)),
                                   'opened', count(distinct n.user_id) filter (where n.read_at is not null))
            from notifications n
           where n.data->>'id' = p_id::text and (case p_target when 'post' then n.data->>'screen' = 'post' else n.data->>'screen' in ('ann', 'announcement') end)) end;
$$;
grant execute on function public.content_reach(text, bigint) to authenticated;

-- ── 5. Şifrə sorğuları ──
-- limit: eyni nömrədən 24 saatda 3, ümumilikdə saatda 60; səhv nömrə səssizcə atılır (köhnə tətbiqlər də işləyir)
create or replace function public.password_request_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_digits text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9);
begin
  if public.is_admin() then return new; end if;
  if length(v_digits) < 9 then return null; end if;
  if (select count(*) from password_requests where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Hazırda çox sorğu var. Bir azdan yenidən cəhd edin.';
  end if;
  if (select count(*) from password_requests
       where right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9) = v_digits
         and created_at > now() - interval '24 hours') >= 3 then
    return null;
  end if;
  new.full_name := left(nullif(trim(new.full_name), ''), 80);
  new.note := left(nullif(trim(new.note), ''), 300);
  new.status := 'new'; new.user_id := null; new.temp_password := null; new.handled_at := null;
  return new;
end $$;
drop trigger if exists password_request_guard on public.password_requests;
create trigger password_request_guard before insert on public.password_requests
  for each row execute function public.password_request_guard();

-- müvəqqəti şifrə 8 rəqəm; bazada (sorğu və admin jurnalı) saxlanmır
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
  -- adminlərə, telefonunda tətbiq olmayanlara və 12 saatda ikinci dəfə — avtomatik yox, admin baxır
  if t.id is null or t.role in ('admin', 'superadmin')
     or not exists (select 1 from push_tokens k where k.user_id = t.id and k.updated_at > now() - interval '120 days')
     or exists (select 1 from password_requests r where r.user_id = t.id and r.status = 'auto' and r.handled_at > now() - interval '12 hours') then
    return null;
  end if;
  v := lpad(floor(random() * 100000000)::bigint::text, 8, '0');
  update auth.users set encrypted_password = crypt(v, gen_salt('bf')), updated_at = now() where id = t.id;
  update password_requests set status = 'auto', user_id = t.id, temp_password = null, handled_at = now() where id = new.id;
  update password_requests set status = 'done' where phone = new.phone and status = 'new' and id <> new.id;
  perform public.notify_users(array[t.id],
    case when t.lang = 'ru' then '🔑 Новый временный пароль' else '🔑 Yeni müvəqqəti şifrə' end,
    case when t.lang = 'ru' then 'Пароль: ' || v || ' · Войдите и смените его в Профиле.'
         else 'Şifrə: ' || v || ' · Daxil olub Profildən dəyişin.' end,
    jsonb_build_object('screen', 'profile'));
  insert into admin_log(admin_id, action, target, details)
  values (null, 'password_auto', t.id::text, jsonb_build_object('name', t.full_name, 'phone', t.phone));
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_reset_password(p_user uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v text := lpad(floor(random() * 100000000)::bigint::text, 8, '0'); t profiles;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into t from profiles where id = p_user;
  if t.id is null then raise exception 'İstifadəçi tapılmadı'; end if;
  if t.role in ('admin','superadmin') and t.id <> auth.uid()
     and not exists (select 1 from profiles where id = auth.uid() and role = 'superadmin') then
    raise exception 'Adminin şifrəsini yalnız baş admin dəyişə bilər';
  end if;
  update auth.users set encrypted_password = crypt(v, gen_salt('bf')), updated_at = now() where id = p_user;
  update password_requests set status = 'done', user_id = p_user, temp_password = null, handled_at = now()
   where phone = t.phone and status = 'new';
  insert into admin_log(admin_id, action, target, details)
  values (auth.uid(), 'password_reset', p_user::text, jsonb_build_object('name', t.full_name, 'phone', t.phone));
  return v;
end $function$;

-- köhnə qeydlərdən şifrələri təmizlə
update public.password_requests set temp_password = null where temp_password is not null;
update public.admin_log set details = details - 'password' where details ? 'password';

-- ── 6. Təkrarlanan bina ──
do $$
declare r record; v_from int; v_to int;
begin
  select min(id), max(id) into v_from, v_to from buildings where area_id = 1 and number = '29';
  if v_from is null or v_from = v_to then return; end if;
  -- istifadəçilər daha yeni olana (v_to) bağlıdır; köhnəni ona köçür
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'public.buildings'::regclass and array_length(c.conkey, 1) = 1
  loop
    execute format('update %s set %I = $1 where %I = $2', r.tbl, r.col, r.col) using v_to, v_from;
  end loop;
  update buildings set is_active = false where id = v_from;
end $$;
create unique index if not exists buildings_area_number_uniq on public.buildings(area_id, number) where is_active and number is not null;
