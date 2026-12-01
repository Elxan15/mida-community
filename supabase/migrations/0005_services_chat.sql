-- =====================================================================
-- MIDA Community v1.5
--  1. Xidmət göstərən: iş rejimi (aktiv/məşğul/fasilə/işləmir/rezerv), fasilə müddəti,
--     xidmət üzrə aktiv/deaktiv, xidmətdən imtina (tarixçə qalır)
--  2. Sifariş: ümumi/fərdi sorğu, tarix-saat, ünvan/məkan, çoxlu şəkil, qarşı təklif,
--     ikiqat rezervin qarşısı, vaxt dəyişmə razılığı, iş mərhələləri, müştəri təsdiqi
--  3. İş təqvimi: həftəlik qrafik, istirahət günləri, boş/dolu saatlar, xatırlatma
--  4. Mesajlaşma: söhbət, şəkil, məkan, cavab, redaktə, geri çək, oxundu, blok, şikayət,
--     çatdan sifariş kartı
--  5. Telefon kitabçası: istifadəçi nömrə təklifi + yeni kateqoriya (admin təsdiqi),
--     seçilmişlər, "bu mənim nömrəmdir", xidmət bölməsinə bağlama
--  6. Partnyorluq: statuslar, əlavə məlumat sorğusu, dayandırma/bərpa/ləğv, müddət, tarixçə
--  7. Admin: sayğaclar və əməliyyat tarixçəsi
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Admin əməliyyat tarixçəsi
-- ---------------------------------------------------------------------
create table if not exists admin_log (
  id         bigserial primary key,
  admin_id   uuid references profiles(id) on delete set null,
  action     text not null,
  target     text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_log_time_idx on admin_log(created_at desc);
alter table admin_log enable row level security;
drop policy if exists admin_log_read on admin_log;
create policy admin_log_read on admin_log for select using (public.is_admin());

create or replace function public.log_admin(p_action text, p_target text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), p_action, p_target, coalesce(p_details, '{}'::jsonb));
$$;

-- ---------------------------------------------------------------------
-- 1. Xidmət göstərən: iş rejimi, qrafik, imtina
-- ---------------------------------------------------------------------
alter table pros drop constraint if exists pros_status_check;
alter table pros add constraint pros_status_check check (status in ('pending','approved','rejected','blocked','left'));
alter table pros add column if not exists avail        text not null default 'active';
alter table pros drop constraint if exists pros_avail_check;
alter table pros add constraint pros_avail_check check (avail in ('active','busy','paused','off','booking'));
alter table pros add column if not exists pause_until   timestamptz;
alter table pros add column if not exists auto_resume   boolean not null default true;
alter table pros add column if not exists weekly        jsonb not null default
  '{"1":["09:00","19:00"],"2":["09:00","19:00"],"3":["09:00","19:00"],"4":["09:00","19:00"],"5":["09:00","19:00"],"6":["10:00","16:00"],"7":null}'::jsonb;
alter table pros add column if not exists slot_min      int not null default 60;
alter table pros add column if not exists travel_min    int not null default 15;
alter table pros add column if not exists approved_once boolean not null default false;
alter table pros add column if not exists title         text;   -- "Fotoqraf", "Repetitor" — boşdursa kateqoriyadan
update pros set approved_once = true where status = 'approved' and not approved_once;

alter table pro_categories add column if not exists is_active  boolean not null default true;
alter table pro_categories add column if not exists price_from text;

create table if not exists pro_days_off (
  user_id uuid not null references pros(user_id) on delete cascade,
  day     date not null,
  note    text,
  primary key (user_id, day)
);
alter table pro_days_off enable row level security;
drop policy if exists pdo_read on pro_days_off;
create policy pdo_read on pro_days_off for select using (true);

-- fasilə müddəti bitibsə avtomatik "aktiv" sayılır
create or replace function public.pro_avail_of(p_avail text, p_until timestamptz, p_auto boolean)
returns text language sql immutable as $$
  select case when p_avail = 'paused' and p_until is not null and p_until <= now()
              then case when p_auto then 'active' else 'off' end
              else coalesce(p_avail, 'active') end;
$$;

create or replace function public.pro_effective(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select public.pro_avail_of(avail, pause_until, auto_resume) from pros where user_id = p_user;
$$;

-- "Təsdiqlənmiş" hər hansı peşə üçün: approved_once
create or replace function public.admin_set_pro(p_user uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  update pros set status = p_status, admin_note = coalesce(p_note, admin_note), updated_at = now(),
                  approved_once = approved_once or p_status = 'approved'
   where user_id = p_user;
  perform public.log_admin('pro_status', p_user::text, jsonb_build_object('status', p_status, 'note', p_note));
  if p_status = 'approved' then
    perform public.notify_users(array[p_user], 'Təbriklər! ✅', 'Xidmət göstərən kimi təsdiqləndiniz. Artıq sorğular sizə gələcək.', '{"screen":"services"}');
  elsif p_status in ('rejected','blocked') then
    perform public.notify_users(array[p_user], 'Xidmət profili', coalesce('Admin qeydi: ' || p_note, 'Profiliniz təsdiqlənmədi.'), '{"screen":"services"}');
  end if;
end $$;

create or replace function public.admin_set_pro_status(p_user uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if p_status not in ('approved','blocked','pending','rejected') then raise exception 'Yanlış status'; end if;
  update pros set status = p_status, admin_note = coalesce(nullif(trim(p_reason), ''), admin_note), updated_at = now(),
                  approved_once = approved_once or p_status = 'approved'
   where user_id = p_user;
  if p_status = 'blocked' then
    update service_offers set status = 'withdrawn' where pro_id = p_user and status = 'sent';
  end if;
  perform public.log_admin('pro_status', p_user::text, jsonb_build_object('status', p_status, 'note', p_reason));
  perform public.notify_users(array[p_user],
    case p_status when 'blocked' then 'Xidmət profiliniz dayandırıldı' when 'approved' then 'Xidmət profiliniz aktivdir ✅' else 'Xidmət profiliniz yeniləndi' end,
    coalesce(nullif(trim(p_reason), ''), ''), jsonb_build_object('screen', 'services'));
end $$;

-- qeydiyyat / redaktə: kateqoriyaların aktivliyi qorunur; imtina etmiş əvvəl təsdiqlənibsə dərhal aktivdir
drop function if exists public.become_pro(text, text, text, int[]);
create or replace function public.become_pro(p_bio text, p_experience text, p_hours text, p_categories int[], p_title text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me profiles; was pros;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Giriş edin'; end if;
  if coalesce(array_length(p_categories, 1), 0) = 0 then raise exception 'Ən azı bir xidmət növü seçin'; end if;
  if array_length(p_categories, 1) > 5 then raise exception 'Ən çoxu 5 xidmət növü seçmək olar'; end if;
  select * into was from pros where user_id = me.id;
  insert into pros(user_id, bio, experience, work_hours, title)
    values (me.id, nullif(trim(p_bio), ''), nullif(trim(p_experience), ''), nullif(trim(p_hours), ''), nullif(trim(p_title), ''))
  on conflict (user_id) do update set bio = excluded.bio, experience = excluded.experience,
     work_hours = excluded.work_hours, title = excluded.title, updated_at = now(),
     status = case when pros.status = 'approved' then 'approved'
                   when pros.status = 'left' and pros.approved_once then 'approved'
                   when pros.status = 'blocked' then 'blocked'
                   else 'pending' end,
     avail = case when pros.status = 'left' then 'active' else pros.avail end;
  delete from pro_categories where user_id = me.id and category_id <> all(p_categories);
  insert into pro_categories(user_id, category_id) select me.id, c from unnest(p_categories) c
    on conflict (user_id, category_id) do nothing;
  perform public.sys_on();
  update profiles set is_pro = true where id = me.id;
  if was.user_id is null or (was.status not in ('approved') and not (was.status = 'left' and was.approved_once)) then
    perform public.notify_admins('Yeni xidmət göstərən', me.full_name || ' təsdiq gözləyir', '{"screen":"admin_approvals"}');
  end if;
end $$;

create or replace function public.set_pro_category(p_category int, p_active boolean, p_price text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update pro_categories set is_active = p_active, price_from = coalesce(nullif(trim(p_price), ''), price_from)
   where user_id = auth.uid() and category_id = p_category;
  if not found then raise exception 'Bu xidmət profilinizdə yoxdur'; end if;
end $$;

create or replace function public.set_availability(p_avail text, p_until timestamptz default null, p_auto boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_avail not in ('active','busy','paused','off','booking') then raise exception 'Yanlış status'; end if;
  if p_avail = 'paused' and p_until is not null and p_until <= now() then raise exception 'Fasilənin bitmə vaxtı gələcəkdə olmalıdır'; end if;
  update pros set avail = p_avail, pause_until = case when p_avail = 'paused' then p_until end,
                  auto_resume = coalesce(p_auto, true), updated_at = now()
   where user_id = auth.uid() and status in ('approved','pending');
  if not found then raise exception 'Xidmət profiliniz aktiv deyil'; end if;
end $$;

create or replace function public.set_schedule(p_weekly jsonb, p_slot int, p_travel int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_slot not between 15 and 600 then raise exception 'Xidmət müddəti 15–600 dəqiqə olmalıdır'; end if;
  if p_travel not between 0 and 180 then raise exception 'Yol vaxtı 0–180 dəqiqə olmalıdır'; end if;
  update pros set weekly = coalesce(p_weekly, weekly), slot_min = p_slot, travel_min = p_travel, updated_at = now()
   where user_id = auth.uid();
  if not found then raise exception 'Xidmət profiliniz yoxdur'; end if;
end $$;

create or replace function public.set_day_off(p_day date, p_off boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pros where user_id = auth.uid()) then raise exception 'Xidmət profiliniz yoxdur'; end if;
  if p_off then
    insert into pro_days_off(user_id, day, note) values (auth.uid(), p_day, nullif(trim(p_note), ''))
    on conflict (user_id, day) do update set note = excluded.note;
  else
    delete from pro_days_off where user_id = auth.uid() and day = p_day;
  end if;
end $$;

-- xidmət göstərməkdən imtina: hesab, sifarişlər, rəylər, mesajlar qalır
create or replace function public.quit_pro()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from service_requests r join service_offers o on o.id = r.chosen_offer
              where o.pro_id = auth.uid() and r.status = 'assigned') then
    raise exception 'Aktiv sifarişləriniz var. Əvvəlcə onları tamamlayın və ya ləğv edin.';
  end if;
  update service_offers set status = 'withdrawn' where pro_id = auth.uid() and status = 'sent';
  update pros set status = 'left', avail = 'off', updated_at = now() where user_id = auth.uid() and status <> 'blocked';
  perform public.sys_on();
  update profiles set is_pro = false where id = auth.uid();
end $$;

-- ---------------------------------------------------------------------
-- 2. Sifariş: yeni sahələr
-- ---------------------------------------------------------------------
alter table service_requests add column if not exists target_pro   uuid references profiles(id) on delete set null;
alter table service_requests add column if not exists slot_at      timestamptz;
alter table service_requests add column if not exists duration_min int;
alter table service_requests add column if not exists address      text;
alter table service_requests add column if not exists lat          double precision;
alter table service_requests add column if not exists lng          double precision;
alter table service_requests add column if not exists photos       text[] not null default '{}';
alter table service_requests add column if not exists budget_azn   numeric(10,2);
alter table service_requests add column if not exists phase        text;
alter table service_requests drop constraint if exists service_requests_phase_check;
alter table service_requests add constraint service_requests_phase_check
  check (phase is null or phase in ('confirmed','on_way','arrived','started','finished'));
alter table service_requests add column if not exists final_price   numeric(10,2);
alter table service_requests add column if not exists finish_note   text;
alter table service_requests add column if not exists finish_photos text[] not null default '{}';
alter table service_requests add column if not exists resched_at    timestamptz;
alter table service_requests add column if not exists resched_by    uuid;
alter table service_requests add column if not exists resched_note  text;
alter table service_requests add column if not exists reminded_at   timestamptz;
alter table service_requests add column if not exists cancel_reason text;
create index if not exists sr_target_idx on service_requests(target_pro, status);
create index if not exists sr_slot_idx on service_requests(slot_at) where status = 'assigned';

alter table service_offers add column if not exists slot_at      timestamptz;
alter table service_offers add column if not exists duration_min int;
alter table service_offers add column if not exists proposed_by  text not null default 'pro';
alter table service_offers drop constraint if exists service_offers_proposed_by_check;
alter table service_offers add constraint service_offers_proposed_by_check check (proposed_by in ('pro','customer'));
alter table service_offers add column if not exists updated_at   timestamptz not null default now();

-- fərdi sorğunun hədəf ustası sorğunu görə bilsin
drop policy if exists sr_read on service_requests;
create policy sr_read on service_requests for select using (
  customer_id = auth.uid() or public.is_admin() or target_pro = auth.uid()
  or (status = 'open' and target_pro is null and public.is_pro_in(category_id))
  or public.has_offer_on(id));

-- vaxt formatı (Bakı vaxtı)
create or replace function public.fmt_slot(p timestamptz) returns text language sql immutable as $$
  select to_char(p at time zone 'Asia/Baku', 'DD.MM HH24:MI');
$$;

-- ustanın həmin vaxtda başqa təsdiqlənmiş işi varmı? (yol vaxtı ilə birlikdə)
create or replace function public.slot_conflict(p_pro uuid, p_at timestamptz, p_dur int, p_except bigint default null)
returns bigint language sql stable security definer set search_path = public as $$
  select r.id from service_requests r
    join service_offers o on o.id = r.chosen_offer
    join pros p on p.user_id = o.pro_id
   where o.pro_id = p_pro and r.status = 'assigned' and r.slot_at is not null
     and r.id is distinct from p_except
     and tstzrange(r.slot_at - make_interval(mins => p.travel_min),
                   r.slot_at + make_interval(mins => coalesce(r.duration_min, p.slot_min) + p.travel_min))
         && tstzrange(p_at, p_at + make_interval(mins => coalesce(p_dur, p.slot_min)))
   limit 1;
$$;

create or replace function public.check_slot(p_pro uuid, p_at timestamptz, p_dur int, p_except bigint default null)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_at is null then return; end if;
  if p_at < now() - interval '5 minutes' then raise exception 'Keçmiş vaxt seçmək olmaz'; end if;
  if exists (select 1 from pro_days_off where user_id = p_pro and day = (p_at at time zone 'Asia/Baku')::date) then
    raise exception 'Xidmət göstərən həmin gün işləmir (istirahət günü)';
  end if;
  if public.slot_conflict(p_pro, p_at, p_dur, p_except) is not null then
    raise exception 'Bu vaxt artıq doludur. Başqa saat seçin.';
  end if;
end $$;

-- sorğuya bağlı söhbətə sistem mesajı (varsa)
create or replace function public.chat_system(p_a uuid, p_b uuid, p_text text, p_request bigint default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_conv bigint;
begin
  if p_a is null or p_b is null or p_a = p_b then return; end if;
  if exists (select 1 from user_blocks where (blocker = p_a and blocked = p_b) or (blocker = p_b and blocked = p_a)) then return; end if;
  insert into conversations(a, b) values (least(p_a, p_b), greatest(p_a, p_b)) on conflict (a, b) do nothing;
  select id into v_conv from conversations where (a = least(p_a, p_b) and b = greatest(p_a, p_b));
  if v_conv is null then return; end if;
  insert into messages(conv_id, sender_id, kind, body, request_id) values (v_conv, null, 'system', p_text, p_request);
  update conversations set last_at = now(), last_text = left(p_text, 120) where id = v_conv;
end $$;

-- ---------------------------------------------------------------------
-- 2a. Sorğu yaratmaq: ümumi və ya fərdi (konkret xidmət göstərənə)
-- ---------------------------------------------------------------------
create or replace function public.request_service(
  p_category int, p_title text, p_details text, p_photos text[], p_slot timestamptz, p_duration int,
  p_budget numeric, p_budget_text text, p_address text, p_lat double precision, p_lng double precision, p_target uuid
) returns bigint language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint; v_cat text; v_pros uuid[]; t pros;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Giriş edin'; end if;
  if trim(coalesce(p_title, '')) = '' then raise exception 'Nə lazım olduğunu yazın'; end if;
  select name into v_cat from service_categories where id = p_category and is_active;
  if v_cat is null then raise exception 'Xidmət növünü seçin'; end if;
  if p_slot is not null and p_slot < now() - interval '5 minutes' then raise exception 'Keçmiş vaxt seçmək olmaz'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 6 then raise exception 'Ən çoxu 6 şəkil'; end if;

  if p_target is not null then
    if p_target = me.id then raise exception 'Özünüzə sorğu göndərə bilməzsiniz'; end if;
    select * into t from pros where user_id = p_target;
    if t.user_id is null or t.status <> 'approved' then raise exception 'Bu xidmət göstərən hazırda sorğu qəbul etmir'; end if;
    if exists (select 1 from user_blocks where (blocker = p_target and blocked = me.id) or (blocker = me.id and blocked = p_target)) then
      raise exception 'Bu istifadəçi ilə əlaqə mümkün deyil';
    end if;
    if public.pro_avail_of(t.avail, t.pause_until, t.auto_resume) = 'off' then
      raise exception 'Xidmət göstərən hazırda işləmir. Ümumi sorğu göndərin və ya sonra yoxlayın.';
    end if;
    if not exists (select 1 from pro_categories where user_id = p_target and category_id = p_category and is_active) then
      raise exception 'Bu xidmət göstərən seçdiyiniz xidməti hazırda göstərmir';
    end if;
    if p_slot is not null then perform public.check_slot(p_target, p_slot, coalesce(p_duration, t.slot_min)); end if;
  end if;

  insert into service_requests(customer_id, category_id, title, details, photo_url, photos, when_text, budget, budget_azn,
                               area_id, building_id, target_pro, slot_at, duration_min, address, lat, lng)
  values (me.id, p_category, trim(p_title), nullif(trim(p_details), ''), (coalesce(p_photos, '{}'))[1], coalesce(p_photos, '{}'),
          case when p_slot is not null then public.fmt_slot(p_slot) end,
          coalesce(nullif(trim(p_budget_text), ''), case when p_budget is not null then trim(to_char(p_budget, 'FM999990.##')) || ' AZN' end),
          p_budget, me.area_id, me.building_id, p_target, p_slot, p_duration, nullif(trim(p_address), ''), p_lat, p_lng)
  returning id into v_id;

  if p_target is not null then
    perform public.notify_users(array[p_target], 'Sizə fərdi sorğu 📩',
      me.full_name || ': ' || trim(p_title) || coalesce(' · ' || public.fmt_slot(p_slot), ''),
      jsonb_build_object('screen', 'request', 'id', v_id, 'cat', 'service'));
    perform public.chat_system(me.id, p_target, '📩 Xidmət sorğusu: ' || trim(p_title), v_id);
  else
    v_pros := array(select p.user_id from pros p join pro_categories pc on pc.user_id = p.user_id
                     where p.status = 'approved' and pc.category_id = p_category and pc.is_active
                       and p.user_id <> me.id
                       and public.pro_avail_of(p.avail, p.pause_until, p.auto_resume) <> 'off'
                       and not (public.pro_avail_of(p.avail, p.pause_until, p.auto_resume) = 'paused')
                       and not exists (select 1 from user_blocks b where (b.blocker = p.user_id and b.blocked = me.id) or (b.blocker = me.id and b.blocked = p.user_id)));
    perform public.notify_users(v_pros, v_cat || ' axtarılır 🔔', trim(p_title) || coalesce(' · ' || public.fmt_slot(p_slot), ''),
                                jsonb_build_object('screen', 'request', 'id', v_id));
  end if;
  return v_id;
end $$;

-- köhnə versiyalar üçün uyğunluq
create or replace function public.create_service_request(
  p_category int, p_title text, p_details text, p_photo text, p_when text, p_budget text
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  v_id := public.request_service(p_category, p_title, p_details, case when p_photo is null then '{}'::text[] else array[p_photo] end,
                                 null, null, null, p_budget, null, null, null, null);
  update service_requests set when_text = nullif(trim(p_when), '') where id = v_id;
  return v_id;
end $$;

-- fərdi sorğu cavabsız qaldı / rədd edildi → hamıya aç
create or replace function public.open_to_all(p_request bigint)
returns void language plpgsql security definer set search_path = public as $$
declare r service_requests; v_cat text; v_pros uuid[];
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or r.customer_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if r.status <> 'open' then raise exception 'Sorğu artıq açıq deyil'; end if;
  if r.target_pro is null then return; end if;
  perform public.sys_on();
  update service_offers set status = 'withdrawn' where request_id = r.id and pro_id = r.target_pro and status = 'sent';
  update service_requests set target_pro = null, updated_at = now() where id = r.id;
  select name into v_cat from service_categories where id = r.category_id;
  v_pros := array(select p.user_id from pros p join pro_categories pc on pc.user_id = p.user_id
                   where p.status = 'approved' and pc.category_id = r.category_id and pc.is_active and p.user_id <> r.customer_id
                     and public.pro_avail_of(p.avail, p.pause_until, p.auto_resume) not in ('off','paused'));
  perform public.notify_users(v_pros, v_cat || ' axtarılır 🔔', r.title, jsonb_build_object('screen', 'request', 'id', r.id));
end $$;

-- ---------------------------------------------------------------------
-- 2b. Təklif / qarşı təklif / qəbul
-- ---------------------------------------------------------------------
create or replace function public.assign_offer(p_offer bigint)
returns void language plpgsql security definer set search_path = public as $$
declare o service_offers; r service_requests; v_slot timestamptz; v_dur int;
begin
  select * into o from service_offers where id = p_offer;
  select * into r from service_requests where id = o.request_id for update;
  if r.status <> 'open' then raise exception 'Bu sorğu artıq açıq deyil'; end if;
  v_slot := coalesce(o.slot_at, r.slot_at);
  v_dur := coalesce(o.duration_min, r.duration_min);
  if v_slot is not null then perform public.check_slot(o.pro_id, v_slot, v_dur, r.id); end if;
  update service_offers set status = case when id = p_offer then 'accepted' else 'rejected' end, updated_at = now()
   where request_id = r.id and status = 'sent';
  perform public.sys_on();
  update service_requests set status = 'assigned', chosen_offer = p_offer, phase = 'confirmed',
         slot_at = v_slot, duration_min = v_dur, when_text = coalesce(public.fmt_slot(v_slot), when_text),
         updated_at = now() where id = r.id;
  perform public.notify_users(array[o.pro_id, r.customer_id], 'Sifariş təsdiqləndi ✅',
    r.title || coalesce(' · ' || public.fmt_slot(v_slot), '') || coalesce(' · ' || trim(to_char(o.price, 'FM999990.##')) || ' AZN', ''),
    jsonb_build_object('screen', 'request', 'id', r.id));
  perform public.notify_users(array(select pro_id from service_offers where request_id = r.id and status = 'rejected'),
    'Sorğu bağlandı', 'Müştəri başqa xidmət göstərəni seçdi: ' || r.title, jsonb_build_object('screen', 'request', 'id', r.id));
  perform public.chat_system(o.pro_id, r.customer_id, '✅ Sifariş təsdiqləndi' || coalesce(': ' || public.fmt_slot(v_slot), ''), r.id);
end $$;
revoke execute on function public.assign_offer(bigint) from public, anon, authenticated;

-- usta təklif verir və ya qarşı təklif edir (vaxt + qiymət)
create or replace function public.make_offer(p_request bigint, p_price numeric, p_slot timestamptz, p_duration int, p_note text)
returns bigint language plpgsql security definer set search_path = public as $$
declare r service_requests; me profiles; v_id bigint; t pros;
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or r.status <> 'open' then raise exception 'Bu sorğu artıq açıq deyil'; end if;
  if r.customer_id = auth.uid() then raise exception 'Öz sorğunuza təklif verə bilməzsiniz'; end if;
  if r.target_pro is not null and r.target_pro <> auth.uid() then raise exception 'Bu sorğu başqa xidmət göstərənə göndərilib'; end if;
  if r.target_pro is null and not public.is_pro_in(r.category_id) then raise exception 'Bu kateqoriyada təsdiqlənmiş xidmət göstərən deyilsiniz'; end if;
  select * into t from pros where user_id = auth.uid();
  if t.status <> 'approved' then raise exception 'Xidmət profiliniz aktiv deyil'; end if;
  if p_price is not null and (p_price < 0 or p_price > 100000) then raise exception 'Qiymət düzgün deyil'; end if;
  if p_slot is not null then perform public.check_slot(auth.uid(), p_slot, coalesce(p_duration, t.slot_min)); end if;
  select * into me from profiles where id = auth.uid();
  insert into service_offers(request_id, pro_id, price, note, slot_at, duration_min, proposed_by)
    values (p_request, auth.uid(), p_price, nullif(trim(p_note), ''), coalesce(p_slot, r.slot_at), coalesce(p_duration, r.duration_min, t.slot_min), 'pro')
  on conflict (request_id, pro_id) do update set price = excluded.price, note = excluded.note, slot_at = excluded.slot_at,
     duration_min = excluded.duration_min, proposed_by = 'pro', status = 'sent', updated_at = now()
  returning id into v_id;
  perform public.sys_on();
  update service_requests set offers_count = (select count(*) from service_offers where request_id = p_request and status = 'sent'),
         updated_at = now() where id = p_request;
  perform public.notify_users(array[r.customer_id],
    case when r.slot_at is not null and p_slot is not null and p_slot <> r.slot_at then 'Qarşı təklif: başqa vaxt 🕒' else 'Yeni təklif 💬' end,
    me.full_name || coalesce(' — ' || trim(to_char(p_price, 'FM999990.##')) || ' AZN', '') || coalesce(' · ' || public.fmt_slot(coalesce(p_slot, r.slot_at)), '') || ': ' || r.title,
    jsonb_build_object('screen', 'request', 'id', p_request));
  perform public.chat_system(auth.uid(), r.customer_id, '💬 Təklif: ' || coalesce(trim(to_char(p_price, 'FM999990.##')) || ' AZN', 'razılaşma ilə') || coalesce(' · ' || public.fmt_slot(coalesce(p_slot, r.slot_at)), ''), r.id);
  return v_id;
end $$;

-- köhnə send_offer
create or replace function public.send_offer(p_request bigint, p_price numeric, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.make_offer(p_request, p_price, null, null, p_note);
end $$;

-- fərdi sorğunu usta olduğu kimi qəbul edir (vaxt və büdcə müştərinin)
create or replace function public.pro_accept_request(p_request bigint, p_price numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare r service_requests; v_id bigint;
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or r.status <> 'open' then raise exception 'Bu sorğu artıq açıq deyil'; end if;
  if r.target_pro is distinct from auth.uid() then raise exception 'Bu sorğu sizə göndərilməyib'; end if;
  insert into service_offers(request_id, pro_id, price, slot_at, duration_min, proposed_by)
    values (p_request, auth.uid(), coalesce(p_price, r.budget_azn), r.slot_at, r.duration_min, 'customer')
  on conflict (request_id, pro_id) do update set price = coalesce(excluded.price, service_offers.price), slot_at = excluded.slot_at,
     duration_min = excluded.duration_min, proposed_by = 'customer', status = 'sent', updated_at = now()
  returning id into v_id;
  perform public.assign_offer(v_id);
end $$;

-- müştəri təklifə cavab verir: qəbul / rədd / qarşı təklif
create or replace function public.customer_respond(p_offer bigint, p_action text, p_price numeric default null,
                                                   p_slot timestamptz default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o service_offers; r service_requests;
begin
  select * into o from service_offers where id = p_offer;
  select * into r from service_requests where id = o.request_id;
  if r.id is null or r.customer_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if r.status <> 'open' then raise exception 'Bu sorğu artıq açıq deyil'; end if;
  if o.status <> 'sent' then raise exception 'Bu təklif artıq aktiv deyil'; end if;
  if p_action = 'accept' then
    if o.proposed_by = 'customer' then raise exception 'Xidmət göstərənin cavabını gözləyin'; end if;
    perform public.assign_offer(p_offer);
  elsif p_action = 'reject' then
    update service_offers set status = 'rejected', updated_at = now() where id = p_offer;
    perform public.sys_on();
    update service_requests set offers_count = (select count(*) from service_offers where request_id = r.id and status = 'sent') where id = r.id;
    perform public.notify_users(array[o.pro_id], 'Təklifiniz qəbul edilmədi', r.title, jsonb_build_object('screen', 'request', 'id', r.id));
  elsif p_action = 'counter' then
    if p_slot is null and p_price is null then raise exception 'Yeni vaxt və ya qiymət yazın'; end if;
    if p_slot is not null then perform public.check_slot(o.pro_id, p_slot, o.duration_min); end if;
    update service_offers set slot_at = coalesce(p_slot, slot_at), price = coalesce(p_price, price),
           note = coalesce(nullif(trim(p_note), ''), note), proposed_by = 'customer', updated_at = now() where id = p_offer;
    perform public.notify_users(array[o.pro_id], 'Müştəri qarşı təklif etdi 🕒',
      r.title || coalesce(' · ' || public.fmt_slot(p_slot), '') || coalesce(' · ' || trim(to_char(p_price, 'FM999990.##')) || ' AZN', ''),
      jsonb_build_object('screen', 'request', 'id', r.id));
    perform public.chat_system(o.pro_id, r.customer_id, '🕒 Qarşı təklif' || coalesce(': ' || public.fmt_slot(p_slot), '') || coalesce(' · ' || trim(to_char(p_price, 'FM999990.##')) || ' AZN', ''), r.id);
  else
    raise exception 'Yanlış əməliyyat';
  end if;
end $$;

-- usta müştərinin qarşı təklifinə cavab verir
create or replace function public.pro_respond(p_offer bigint, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare o service_offers; r service_requests;
begin
  select * into o from service_offers where id = p_offer;
  select * into r from service_requests where id = o.request_id;
  if o.id is null or o.pro_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if r.status <> 'open' or o.status <> 'sent' then raise exception 'Bu təklif artıq aktiv deyil'; end if;
  if p_action = 'accept' then
    if o.proposed_by <> 'customer' then raise exception 'Müştərinin cavabını gözləyin'; end if;
    perform public.assign_offer(p_offer);
  elsif p_action = 'withdraw' then
    update service_offers set status = 'withdrawn', updated_at = now() where id = p_offer;
    perform public.sys_on();
    update service_requests set offers_count = (select count(*) from service_offers where request_id = r.id and status = 'sent') where id = r.id;
    perform public.notify_users(array[r.customer_id], 'Təklif geri çəkildi', r.title, jsonb_build_object('screen', 'request', 'id', r.id));
  else
    raise exception 'Yanlış əməliyyat';
  end if;
end $$;

-- usta sorğunu rədd edir (fərdi sorğuda müştəriyə xəbər gedir)
create or replace function public.decline_request(p_request bigint)
returns void language plpgsql security definer set search_path = public as $$
declare r service_requests; me profiles;
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or (not public.is_pro_in(r.category_id) and r.target_pro is distinct from auth.uid()) then raise exception 'İcazə yoxdur'; end if;
  insert into service_offers(request_id, pro_id, status) values (p_request, auth.uid(), 'declined')
  on conflict (request_id, pro_id) do update set status = 'declined', updated_at = now();
  perform public.sys_on();
  update service_requests set offers_count = (select count(*) from service_offers where request_id = p_request and status = 'sent')
   where id = p_request;
  if r.target_pro = auth.uid() then
    select * into me from profiles where id = auth.uid();
    perform public.notify_users(array[r.customer_id], 'Sorğu qəbul edilmədi',
      me.full_name || ' bu sorğunu qəbul edə bilmir. Başqa xidmət göstərən seçin və ya hamıya göndərin.',
      jsonb_build_object('screen', 'request', 'id', r.id));
  end if;
end $$;

-- köhnə accept_offer → yeni məntiq
create or replace function public.accept_offer(p_offer bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.customer_respond(p_offer, 'accept');
end $$;

-- ---------------------------------------------------------------------
-- 2c. Təsdiqlənmiş sifariş: vaxt dəyişmə (iki tərəfin razılığı), mərhələlər, ləğv
-- ---------------------------------------------------------------------
create or replace function public.request_parties(p_request bigint, out r service_requests, out pro uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  select * into r from service_requests where id = p_request;
  select o.pro_id into pro from service_offers o where o.id = r.chosen_offer;
end $$;
revoke execute on function public.request_parties(bigint) from public, anon, authenticated;

create or replace function public.propose_reschedule(p_request bigint, p_slot timestamptz, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare x record; v_other uuid;
begin
  select * into x from public.request_parties(p_request);
  if (x.r).status <> 'assigned' then raise exception 'Sifariş təsdiqlənməyib'; end if;
  if auth.uid() not in ((x.r).customer_id, x.pro) then raise exception 'İcazə yoxdur'; end if;
  perform public.check_slot(x.pro, p_slot, (x.r).duration_min, (x.r).id);
  perform public.sys_on();
  update service_requests set resched_at = p_slot, resched_by = auth.uid(), resched_note = nullif(trim(p_note), ''), updated_at = now()
   where id = p_request;
  v_other := case when auth.uid() = x.pro then (x.r).customer_id else x.pro end;
  perform public.notify_users(array[v_other], 'Vaxtın dəyişdirilməsi təklif olunur 🕒',
    (x.r).title || ': ' || public.fmt_slot(p_slot) || ' (razılığınız lazımdır)', jsonb_build_object('screen', 'request', 'id', p_request));
end $$;

create or replace function public.answer_reschedule(p_request bigint, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.request_parties(p_request);
  if (x.r).resched_at is null then raise exception 'Vaxt dəyişmə təklifi yoxdur'; end if;
  if auth.uid() not in ((x.r).customer_id, x.pro) or auth.uid() = (x.r).resched_by then raise exception 'Qarşı tərəfin cavabını gözləyin'; end if;
  perform public.sys_on();
  if p_accept then
    perform public.check_slot(x.pro, (x.r).resched_at, (x.r).duration_min, (x.r).id);
    update service_requests set slot_at = resched_at, when_text = public.fmt_slot(resched_at), resched_at = null, resched_by = null,
           resched_note = null, reminded_at = null, updated_at = now() where id = p_request;
  else
    update service_requests set resched_at = null, resched_by = null, resched_note = null, updated_at = now() where id = p_request;
  end if;
  perform public.notify_users(array[(x.r).resched_by], case when p_accept then 'Yeni vaxt qəbul edildi ✅' else 'Yeni vaxt qəbul edilmədi' end,
    (x.r).title || case when p_accept then ': ' || public.fmt_slot((x.r).resched_at) else ' — əvvəlki vaxt qüvvədədir' end,
    jsonb_build_object('screen', 'request', 'id', p_request));
end $$;

create or replace function public.set_phase(p_request bigint, p_phase text, p_note text default null,
                                            p_price numeric default null, p_photos text[] default null)
returns void language plpgsql security definer set search_path = public as $$
declare x record; v_title text;
begin
  select * into x from public.request_parties(p_request);
  if x.pro is distinct from auth.uid() then raise exception 'Yalnız seçilmiş xidmət göstərən'; end if;
  if (x.r).status <> 'assigned' then raise exception 'Sifariş aktiv deyil'; end if;
  if p_phase not in ('on_way','arrived','started','finished') then raise exception 'Yanlış mərhələ'; end if;
  perform public.sys_on();
  update service_requests set phase = p_phase, updated_at = now(),
         final_price = case when p_phase = 'finished' then coalesce(p_price, final_price) else final_price end,
         finish_note = case when p_phase = 'finished' then coalesce(nullif(trim(p_note), ''), finish_note) else finish_note end,
         finish_photos = case when p_phase = 'finished' and p_photos is not null then p_photos[1:6] else finish_photos end
   where id = p_request;
  v_title := case p_phase when 'on_way' then 'Xidmət göstərən yoldadır 🚗' when 'arrived' then 'Xidmət göstərən ünvana çatdı 📍'
                          when 'started' then 'İş başladı 🔧' else 'İş tamamlandı — təsdiqləyin ✅' end;
  perform public.notify_users(array[(x.r).customer_id], v_title,
    (x.r).title || case when p_phase = 'finished' and p_price is not null then ' · yekun qiymət ' || trim(to_char(p_price, 'FM999990.##')) || ' AZN' else '' end,
    jsonb_build_object('screen', 'request', 'id', p_request));
end $$;

-- müştəri işi təsdiqləyir → sifariş yekunlaşır, qarşılıqlı qiymətləndirmə açılır
create or replace function public.confirm_done(p_request bigint)
returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.request_parties(p_request);
  if (x.r).customer_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if (x.r).status <> 'assigned' then raise exception 'Sifariş aktiv deyil'; end if;
  if (x.r).phase is distinct from 'finished' then raise exception 'Xidmət göstərən işi bitirəndən sonra təsdiqləyə bilərsiniz (və ya QR kartınızı göstərin)'; end if;
  perform public.finish_request(p_request, true);
end $$;

-- usta təsdiqlənmiş sifarişdən imtina edir → sorğu yenidən açılır
create or replace function public.pro_cancel(p_request bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.request_parties(p_request);
  if x.pro is distinct from auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if (x.r).status <> 'assigned' then raise exception 'Sifariş aktiv deyil'; end if;
  if trim(coalesce(p_reason, '')) = '' then raise exception 'Səbəbi yazın'; end if;
  update service_offers set status = 'withdrawn', updated_at = now() where id = (x.r).chosen_offer;
  perform public.sys_on();
  update service_requests set status = 'open', chosen_offer = null, phase = null, target_pro = null,
         cancel_reason = trim(p_reason), updated_at = now() where id = p_request;
  perform public.notify_users(array[(x.r).customer_id], 'Xidmət göstərən sifarişdən imtina etdi',
    (x.r).title || ' — səbəb: ' || trim(p_reason) || '. Sorğunuz yenidən açıqdır.', jsonb_build_object('screen', 'request', 'id', p_request));
end $$;

drop function if exists public.cancel_request(bigint);
create or replace function public.cancel_request(p_request bigint, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r service_requests;
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or (r.customer_id <> auth.uid() and not public.is_admin()) then raise exception 'İcazə yoxdur'; end if;
  if r.status = 'done' then raise exception 'Tamamlanmış sorğunu ləğv etmək olmaz'; end if;
  perform public.sys_on();
  update service_requests set status = 'cancelled', cancel_reason = nullif(trim(p_reason), ''), updated_at = now() where id = p_request;
  perform public.notify_users(array(select pro_id from service_offers where request_id = p_request and status in ('sent','accepted')),
    'Sorğu ləğv olundu', r.title || coalesce(' — ' || nullif(trim(p_reason), ''), ''), jsonb_build_object('screen', 'request', 'id', p_request));
  if public.is_admin() and r.customer_id <> auth.uid() then
    perform public.log_admin('request_cancel', p_request::text, jsonb_build_object('reason', p_reason));
  end if;
end $$;

-- razılaşma kontaktı: ünvan və xəritə nöqtəsi də
create or replace function public.request_contact(p_request bigint)
returns json language plpgsql security definer set search_path = public as $$
declare r service_requests; o service_offers; c profiles; p profiles;
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or r.chosen_offer is null then raise exception 'Hələ razılaşma yoxdur'; end if;
  select * into o from service_offers where id = r.chosen_offer;
  if auth.uid() not in (r.customer_id, o.pro_id) and not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into c from profiles where id = r.customer_id;
  select * into p from profiles where id = o.pro_id;
  return json_build_object(
    'customer', json_build_object('id', c.id, 'name', c.full_name, 'phone', c.phone,
       'building', (select name from buildings where id = c.building_id), 'apartment', c.apartment,
       'entrance', c.entrance, 'floor', c.floor),
    'pro', json_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone),
    'price', o.price, 'address', r.address, 'lat', r.lat, 'lng', r.lng);
end $$;

-- ---------------------------------------------------------------------
-- 3. İş təqvimi (başqalarının detalları gizli)
-- ---------------------------------------------------------------------
create or replace function public.pro_calendar(p_pro uuid, p_from date, p_days int default 14)
returns json language plpgsql stable security definer set search_path = public as $$
declare t pros; v_full boolean; v_to timestamptz;
begin
  select * into t from pros where user_id = p_pro;
  if t.user_id is null then raise exception 'Xidmət göstərən tapılmadı'; end if;
  v_full := p_pro = auth.uid() or public.is_admin();
  v_to := (p_from + least(greatest(p_days, 1), 62))::timestamp at time zone 'Asia/Baku';
  return json_build_object(
    'weekly', t.weekly, 'slot_min', t.slot_min, 'travel_min', t.travel_min,
    'avail', public.pro_avail_of(t.avail, t.pause_until, t.auto_resume), 'pause_until', t.pause_until,
    'days_off', coalesce((select json_agg(json_build_object('day', day, 'note', case when v_full then note end) order by day)
                            from pro_days_off where user_id = p_pro and day >= p_from and day < p_from + p_days), '[]'::json),
    'busy', coalesce((select json_agg(x order by x->>'start') from (
        select json_build_object('start', r.slot_at,
               'end', r.slot_at + make_interval(mins => coalesce(r.duration_min, t.slot_min)),
               'kind', case when r.status = 'done' then 'done' when r.phase in ('on_way','arrived','started') then 'progress' else 'confirmed' end,
               'id', case when v_full or r.customer_id = auth.uid() then r.id end,
               'title', case when v_full or r.customer_id = auth.uid() then r.title end) x
          from service_requests r join service_offers o on o.id = r.chosen_offer
         where o.pro_id = p_pro and r.status in ('assigned','done') and r.slot_at >= p_from::timestamp at time zone 'Asia/Baku' and r.slot_at < v_to
        union all
        select json_build_object('start', so.slot_at, 'end', so.slot_at + make_interval(mins => coalesce(so.duration_min, t.slot_min)),
               'kind', 'pending', 'id', sr.id, 'title', sr.title)
          from service_offers so join service_requests sr on sr.id = so.request_id
         where v_full and so.pro_id = p_pro and so.status = 'sent' and sr.status = 'open' and so.slot_at is not null
           and so.slot_at >= p_from::timestamp at time zone 'Asia/Baku' and so.slot_at < v_to
      ) q), '[]'::json));
end $$;

-- xatırlatma: vaxtına ~1 saat qalmış hər iki tərəfə
create or replace function public.send_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare x record; n int := 0;
begin
  for x in select r.id, r.title, r.slot_at, r.customer_id, o.pro_id from service_requests r join service_offers o on o.id = r.chosen_offer
            where r.status = 'assigned' and r.reminded_at is null and r.slot_at between now() and now() + interval '70 minutes'
  loop
    perform public.notify_users(array[x.customer_id, x.pro_id], 'Xatırlatma ⏰',
      x.title || ' — ' || to_char(x.slot_at at time zone 'Asia/Baku', 'HH24:MI'), jsonb_build_object('screen', 'request', 'id', x.id));
    perform public.sys_on();
    update service_requests set reminded_at = now() where id = x.id;
    n := n + 1;
  end loop;
  -- partnyorluq müddəti bitənlər
  perform public.sys_on();
  update places set is_partner = false, partner_status = 'expired'
   where is_partner and partner_until is not null and partner_until < now();
  return n;
end $$;
revoke execute on function public.send_reminders() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Mesajlaşma
-- ---------------------------------------------------------------------
create table if not exists conversations (
  id         bigserial primary key,
  a          uuid not null references profiles(id) on delete cascade,
  b          uuid not null references profiles(id) on delete cascade,
  last_at    timestamptz not null default now(),
  last_text  text,
  a_read_at  timestamptz,
  b_read_at  timestamptz,
  created_at timestamptz not null default now(),
  check (a < b),
  unique (a, b)
);
create table if not exists messages (
  id         bigserial primary key,
  conv_id    bigint not null references conversations(id) on delete cascade,
  sender_id  uuid references profiles(id) on delete set null,
  kind       text not null default 'text' check (kind in ('text','photo','location','request','system')),
  body       text,
  photos     text[] not null default '{}',
  lat        double precision,
  lng        double precision,
  reply_to   bigint references messages(id) on delete set null,
  request_id bigint references service_requests(id) on delete set null,
  edited_at  timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists messages_conv_idx on messages(conv_id, id desc);
create index if not exists conv_a_idx on conversations(a, last_at desc);
create index if not exists conv_b_idx on conversations(b, last_at desc);

create table if not exists user_blocks (
  blocker    uuid not null references profiles(id) on delete cascade,
  blocked    uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
create table if not exists user_reports (
  id          bigserial primary key,
  reporter_id uuid references profiles(id) on delete set null,
  target_id   uuid references profiles(id) on delete cascade,
  message_id  bigint references messages(id) on delete set null,
  reason      text not null,
  status      text not null default 'open' check (status in ('open','resolved','dismissed')),
  admin_note  text,
  created_at  timestamptz not null default now()
);

alter table conversations enable row level security;
alter table messages enable row level security;
alter table user_blocks enable row level security;
alter table user_reports enable row level security;
drop policy if exists conv_read on conversations;
create policy conv_read on conversations for select using (auth.uid() in (a, b) or public.is_admin());
drop policy if exists msg_read on messages;
create policy msg_read on messages for select using (
  exists (select 1 from conversations c where c.id = conv_id and (auth.uid() in (c.a, c.b) or public.is_admin())));
drop policy if exists blocks_read on user_blocks;
create policy blocks_read on user_blocks for select using (blocker = auth.uid() or public.is_admin());
drop policy if exists reports_read on user_reports;
create policy reports_read on user_reports for select using (reporter_id = auth.uid() or public.is_admin());
drop policy if exists reports_admin on user_reports;
create policy reports_admin on user_reports for update using (public.is_admin()) with check (public.is_admin());

create or replace function public.is_blocked_between(p_x uuid, p_y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_blocks where (blocker = p_x and blocked = p_y) or (blocker = p_y and blocked = p_x));
$$;

create or replace function public.start_chat(p_user uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint; me uuid := auth.uid();
begin
  if me is null then raise exception 'Giriş edin'; end if;
  if p_user = me then raise exception 'Özünüzə yaza bilməzsiniz'; end if;
  if not exists (select 1 from profiles where id = p_user and status = 'active') then raise exception 'İstifadəçi tapılmadı'; end if;
  if public.is_blocked_between(me, p_user) then raise exception 'Bu istifadəçi ilə yazışma mümkün deyil'; end if;
  insert into conversations(a, b) values (least(me, p_user), greatest(me, p_user))
  on conflict (a, b) do update set a = excluded.a
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.send_message(p_conv bigint, p_kind text, p_body text, p_photos text[] default '{}',
                                               p_lat double precision default null, p_lng double precision default null,
                                               p_reply bigint default null, p_request bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare c conversations; v_other uuid; v_id bigint; me profiles; v_preview text;
begin
  select * into c from conversations where id = p_conv;
  if c.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  v_other := case when auth.uid() = c.a then c.b else c.a end;
  if public.is_blocked_between(auth.uid(), v_other) then raise exception 'Bu istifadəçi ilə yazışma mümkün deyil'; end if;
  if p_kind not in ('text','photo','location','request') then raise exception 'Yanlış mesaj növü'; end if;
  if p_kind = 'text' and trim(coalesce(p_body, '')) = '' then raise exception 'Mesaj boşdur'; end if;
  if p_kind = 'photo' and coalesce(array_length(p_photos, 1), 0) = 0 then raise exception 'Şəkil seçin'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 10 then raise exception 'Bir dəfəyə ən çoxu 10 şəkil'; end if;
  if p_kind = 'location' and (p_lat is null or p_lng is null) then raise exception 'Məkan yoxdur'; end if;
  if (select count(*) from messages where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Çox tez-tez yazırsınız, bir az gözləyin';
  end if;
  select * into me from profiles where id = auth.uid();
  insert into messages(conv_id, sender_id, kind, body, photos, lat, lng, reply_to, request_id)
  values (p_conv, auth.uid(), p_kind, nullif(left(trim(coalesce(p_body, '')), 4000), ''), coalesce(p_photos, '{}'), p_lat, p_lng,
          (select id from messages where id = p_reply and conv_id = p_conv), p_request)
  returning id into v_id;
  v_preview := case p_kind when 'photo' then '📷 Şəkil' || case when array_length(p_photos, 1) > 1 then ' (' || array_length(p_photos, 1) || ')' else '' end
                           when 'location' then '📍 Məkan' when 'request' then '📩 Sifariş' else left(trim(p_body), 120) end;
  update conversations set last_at = now(), last_text = v_preview,
         a_read_at = case when auth.uid() = a then now() else a_read_at end,
         b_read_at = case when auth.uid() = b then now() else b_read_at end
   where id = p_conv;
  perform public.notify_users(array[v_other], me.full_name, v_preview,
    jsonb_build_object('screen', 'chat', 'id', p_conv, 'cat', 'message'));
  return v_id;
end $$;

create or replace function public.edit_message(p_id bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if trim(coalesce(p_body, '')) = '' then raise exception 'Mesaj boşdur'; end if;
  update messages set body = left(trim(p_body), 4000), edited_at = now()
   where id = p_id and sender_id = auth.uid() and kind = 'text' and deleted_at is null and created_at > now() - interval '24 hours';
  if not found then raise exception 'Bu mesajı redaktə etmək olmaz (yalnız 24 saat ərzində öz mətn mesajınızı)'; end if;
end $$;

-- hər iki tərəf üçün geri çəkmək
create or replace function public.unsend_message(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update messages set deleted_at = now(), body = null, photos = '{}', lat = null, lng = null
   where id = p_id and sender_id = auth.uid() and deleted_at is null;
  if not found then raise exception 'Mesaj tapılmadı'; end if;
end $$;

create or replace function public.mark_read(p_conv bigint)
returns void language sql security definer set search_path = public as $$
  update conversations set a_read_at = case when auth.uid() = a then now() else a_read_at end,
                           b_read_at = case when auth.uid() = b then now() else b_read_at end
   where id = p_conv and auth.uid() in (a, b);
$$;

create or replace function public.block_user(p_user uuid, p_block boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user = auth.uid() then raise exception 'Özünüzü bloklaya bilməzsiniz'; end if;
  if p_block then insert into user_blocks(blocker, blocked) values (auth.uid(), p_user) on conflict do nothing;
  else delete from user_blocks where blocker = auth.uid() and blocked = p_user; end if;
end $$;

create or replace function public.report_user(p_user uuid, p_reason text, p_message bigint default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if trim(coalesce(p_reason, '')) = '' then raise exception 'Səbəbi yazın'; end if;
  if (select count(*) from user_reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Gündəlik şikayət limiti dolub';
  end if;
  insert into user_reports(reporter_id, target_id, message_id, reason) values (auth.uid(), p_user, p_message, left(trim(p_reason), 1000));
  perform public.notify_admins('Yeni şikayət ⚠️', left(trim(p_reason), 120), '{"screen":"admin_reports"}');
end $$;

create or replace function public.my_chats() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by (x->>'last_at') desc), '[]'::json) from (
    select json_build_object('id', c.id, 'last_at', c.last_at, 'last_text', c.last_text,
             'other', o.id, 'name', o.full_name, 'avatar', o.avatar_url, 'is_pro', o.is_pro,
             'unread', (select count(*) from messages m where m.conv_id = c.id and m.sender_id is distinct from auth.uid()
                         and m.created_at > coalesce(case when auth.uid() = c.a then c.a_read_at else c.b_read_at end, 'epoch'::timestamptz)),
             'blocked', public.is_blocked_between(c.a, c.b)) x
      from conversations c
      join profiles o on o.id = case when auth.uid() = c.a then c.b else c.a end
     where auth.uid() in (c.a, c.b)
       and exists (select 1 from messages m where m.conv_id = c.id)
  ) q;
$$;

create or replace function public.unread_chats() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from conversations c
   where auth.uid() in (c.a, c.b)
     and exists (select 1 from messages m where m.conv_id = c.id and m.sender_id is distinct from auth.uid() and m.sender_id is not null
                   and m.created_at > coalesce(case when auth.uid() = c.a then c.a_read_at else c.b_read_at end, 'epoch'::timestamptz));
$$;

-- realtime
do $$ begin
  begin alter publication supabase_realtime add table messages; exception when others then null; end;
  begin alter publication supabase_realtime add table conversations; exception when others then null; end;
end $$;

-- ---------------------------------------------------------------------
-- 5. Telefon kitabçası
-- ---------------------------------------------------------------------
alter table phonebook add column if not exists owner_id            uuid references profiles(id) on delete set null;
alter table phonebook add column if not exists service_category_id int references service_categories(id) on delete set null;
alter table phonebook add column if not exists submitted_by        uuid references profiles(id) on delete set null;
alter table phonebook_categories add column if not exists is_active boolean not null default true;

create table if not exists phonebook_submissions (
  id           bigserial primary key,
  user_id      uuid not null references profiles(id) on delete cascade,
  name         text not null,
  phone        text not null,
  whatsapp     text,
  description  text,
  work_hours   text,
  category_id  int references phonebook_categories(id) on delete set null,
  new_category text,
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note   text,
  entry_id     int references phonebook(id) on delete set null,
  created_at   timestamptz not null default now(),
  decided_at   timestamptz
);
create table if not exists phonebook_favorites (
  user_id  uuid not null references profiles(id) on delete cascade,
  entry_id int not null references phonebook(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);
create table if not exists phonebook_claims (
  id          bigserial primary key,
  entry_id    int not null references phonebook(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  phone_match boolean not null default false,
  note        text,
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note  text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  unique (entry_id, user_id)
);
alter table phonebook_submissions enable row level security;
alter table phonebook_favorites enable row level security;
alter table phonebook_claims enable row level security;
drop policy if exists pbs_read on phonebook_submissions;
create policy pbs_read on phonebook_submissions for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists pbf_own on phonebook_favorites;
create policy pbf_own on phonebook_favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists pbc_read on phonebook_claims;
create policy pbc_read on phonebook_claims for select using (user_id = auth.uid() or public.is_admin());

create or replace function public.digits(p text) returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 9);
$$;

create or replace function public.submit_phone(p_name text, p_phone text, p_whatsapp text, p_desc text, p_hours text,
                                               p_category int, p_new_category text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_cat int := p_category; v_new text := nullif(trim(p_new_category), '');
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  if trim(coalesce(p_name, '')) = '' or length(public.digits(p_phone)) < 7 then raise exception 'Ad və düzgün nömrə yazın'; end if;
  if exists (select 1 from phonebook where public.digits(phone) = public.digits(p_phone) or public.digits(phone2) = public.digits(p_phone)) then
    raise exception 'Bu nömrə artıq kitabçadadır';
  end if;
  if exists (select 1 from phonebook_submissions where status = 'pending' and public.digits(phone) = public.digits(p_phone)) then
    raise exception 'Bu nömrə artıq yoxlanılır';
  end if;
  if (select count(*) from phonebook_submissions where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Gündəlik limit dolub';
  end if;
  -- təklif olunan kateqoriya artıq varsa, ona bağla (təkrarın qarşısı)
  if v_cat is null and v_new is not null then
    select id into v_cat from phonebook_categories where lower(trim(name)) = lower(v_new) limit 1;
    if v_cat is not null then v_new := null; end if;
  end if;
  if v_cat is null and v_new is null then raise exception 'Kateqoriya seçin və ya yenisini təklif edin'; end if;
  insert into phonebook_submissions(user_id, name, phone, whatsapp, description, work_hours, category_id, new_category)
  values (auth.uid(), trim(p_name), trim(p_phone), nullif(trim(p_whatsapp), ''), nullif(trim(p_desc), ''), nullif(trim(p_hours), ''), v_cat, v_new)
  returning id into v_id;
  perform public.notify_admins(case when v_new is not null then 'Yeni kateqoriya təklifi: ' || v_new else 'Kitabçaya yeni nömrə' end,
    trim(p_name), '{"screen":"admin_phonebook"}');
  return v_id;
end $$;

-- admin: təsdiq (mövcud kateqoriyaya birləşdir / yeni adla yarat) və ya rədd
create or replace function public.admin_decide_phone(p_id bigint, p_approve boolean, p_category int, p_category_name text,
                                                     p_note text, p_name text default null)
returns int language plpgsql security definer set search_path = public as $$
declare s phonebook_submissions; v_cat int := p_category; v_entry int;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into s from phonebook_submissions where id = p_id;
  if s.id is null or s.status <> 'pending' then raise exception 'Müraciət tapılmadı'; end if;
  if not p_approve then
    if trim(coalesce(p_note, '')) = '' then raise exception 'Rədd səbəbini yazın'; end if;
    update phonebook_submissions set status = 'rejected', admin_note = trim(p_note), decided_at = now() where id = p_id;
    perform public.log_admin('phone_reject', p_id::text, jsonb_build_object('note', p_note));
    perform public.notify_users(array[s.user_id], 'Kitabça müraciəti qəbul edilmədi', s.name || ' — ' || trim(p_note), '{"screen":"phonebook"}');
    return null;
  end if;
  if v_cat is null then
    if trim(coalesce(p_category_name, s.new_category, '')) = '' then raise exception 'Kateqoriya seçin'; end if;
    select id into v_cat from phonebook_categories where lower(trim(name)) = lower(trim(coalesce(p_category_name, s.new_category)));
    if v_cat is null then
      insert into phonebook_categories(name, icon, sort_order)
      values (trim(coalesce(p_category_name, s.new_category)), 'call', coalesce((select max(sort_order) + 1 from phonebook_categories), 1))
      returning id into v_cat;
      perform public.log_admin('phone_category_create', v_cat::text, jsonb_build_object('name', coalesce(p_category_name, s.new_category)));
    end if;
  end if;
  insert into phonebook(category_id, name, phone, whatsapp, description, work_hours, submitted_by)
  values (v_cat, coalesce(nullif(trim(p_name), ''), s.name), s.phone, s.whatsapp, s.description, s.work_hours, s.user_id)
  returning id into v_entry;
  update phonebook_submissions set status = 'approved', category_id = v_cat, entry_id = v_entry, admin_note = nullif(trim(p_note), ''),
         decided_at = now() where id = p_id;
  perform public.log_admin('phone_approve', p_id::text, jsonb_build_object('entry', v_entry, 'category', v_cat));
  perform public.notify_users(array[s.user_id], 'Nömrə kitabçaya əlavə olundu ✅', s.name, '{"screen":"phonebook"}');
  return v_entry;
end $$;

create or replace function public.claim_phone(p_entry int, p_note text)
returns json language plpgsql security definer set search_path = public as $$
declare e phonebook; me profiles; v_match boolean;
begin
  select * into e from phonebook where id = p_entry;
  select * into me from profiles where id = auth.uid();
  if e.id is null or me.id is null then raise exception 'Tapılmadı'; end if;
  if e.owner_id = me.id then raise exception 'Bu profil artıq sizə bağlıdır'; end if;
  v_match := public.digits(me.phone) in (public.digits(e.phone), public.digits(e.phone2), public.digits(e.whatsapp));
  insert into phonebook_claims(entry_id, user_id, phone_match, note) values (p_entry, me.id, v_match, nullif(trim(p_note), ''))
  on conflict (entry_id, user_id) do update set note = excluded.note, phone_match = excluded.phone_match, status = 'pending', created_at = now();
  perform public.notify_admins('Profil sahibliyi müraciəti', me.full_name || ' → ' || e.name || case when v_match then ' (nömrə uyğundur ✅)' else ' (nömrə uyğun deyil ⚠️)' end,
    '{"screen":"admin_phonebook"}');
  return json_build_object('phone_match', v_match);
end $$;

create or replace function public.admin_decide_claim(p_id bigint, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare c phonebook_claims; e phonebook;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into c from phonebook_claims where id = p_id;
  if c.id is null or c.status <> 'pending' then raise exception 'Müraciət tapılmadı'; end if;
  select * into e from phonebook where id = c.entry_id;
  update phonebook_claims set status = case when p_approve then 'approved' else 'rejected' end, admin_note = nullif(trim(p_note), ''),
         decided_at = now() where id = p_id;
  if p_approve then
    update phonebook set owner_id = c.user_id where id = c.entry_id;
    update phonebook_claims set status = 'rejected', admin_note = 'Başqa müraciət təsdiqləndi', decided_at = now()
     where entry_id = c.entry_id and id <> p_id and status = 'pending';
  end if;
  perform public.log_admin('phone_claim', p_id::text, jsonb_build_object('approve', p_approve, 'entry', c.entry_id));
  perform public.notify_users(array[c.user_id],
    case when p_approve then 'Profil sizə bağlandı ✅' else 'Sahiblik müraciəti qəbul edilmədi' end,
    case when p_approve then e.name || ' — məlumatları redaktə edə və xidmət profilinizi aktivləşdirə bilərsiniz.' else coalesce(nullif(trim(p_note), ''), e.name) end,
    '{"screen":"phonebook"}');
end $$;

create or replace function public.update_my_phone(p_entry int, p_name text, p_whatsapp text, p_desc text, p_hours text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update phonebook set name = coalesce(nullif(trim(p_name), ''), name), whatsapp = nullif(trim(p_whatsapp), ''),
         description = nullif(trim(p_desc), ''), work_hours = nullif(trim(p_hours), '')
   where id = p_entry and owner_id = auth.uid();
  if not found then raise exception 'Bu profil sizə bağlı deyil'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 6. Partnyorluq idarəsi
-- ---------------------------------------------------------------------
alter table partner_applications drop constraint if exists partner_applications_status_check;
alter table partner_applications add constraint partner_applications_status_check
  check (status in ('pending','reviewing','info_requested','approved','rejected'));
alter table partner_applications add column if not exists info_request text;
alter table partner_applications add column if not exists reply        text;
alter table partner_applications add column if not exists replied_at   timestamptz;

alter table places add column if not exists partner_status text;
alter table places drop constraint if exists places_partner_status_check;
alter table places add constraint places_partner_status_check
  check (partner_status is null or partner_status in ('active','suspended','expired','cancelled'));
alter table places add column if not exists partner_until timestamptz;
alter table places add column if not exists partner_note  text;
update places set partner_status = 'active' where is_partner and partner_status is null;

create table if not exists partner_history (
  id         bigserial primary key,
  place_id   int references places(id) on delete cascade,
  app_id     bigint references partner_applications(id) on delete set null,
  action     text not null,
  note       text,
  admin_id   uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table partner_history enable row level security;
drop policy if exists ph_read on partner_history;
create policy ph_read on partner_history for select using (
  public.is_admin() or exists (select 1 from places p where p.id = place_id and p.owner_id = auth.uid()));

-- admin: baxılır / əlavə məlumat istə / rədd et
create or replace function public.admin_partner_app(p_id bigint, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare a partner_applications;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if p_status not in ('reviewing','info_requested','rejected') then raise exception 'Yanlış status'; end if;
  select * into a from partner_applications where id = p_id;
  if a.id is null or a.status in ('approved','rejected') then raise exception 'Müraciət artıq yekunlaşıb'; end if;
  if p_status in ('info_requested','rejected') and trim(coalesce(p_note, '')) = '' then raise exception 'Qeydi yazın'; end if;
  update partner_applications set status = p_status, admin_note = coalesce(nullif(trim(p_note), ''), admin_note),
         info_request = case when p_status = 'info_requested' then trim(p_note) else info_request end,
         decided_at = case when p_status = 'rejected' then now() else decided_at end
   where id = p_id;
  insert into partner_history(place_id, app_id, action, note, admin_id) values (a.place_id, p_id, p_status, nullif(trim(p_note), ''), auth.uid());
  perform public.log_admin('partner_app_' || p_status, p_id::text, jsonb_build_object('note', p_note));
  perform public.notify_users(array[a.user_id],
    case p_status when 'reviewing' then 'Partnyorluq müraciətinizə baxılır 👀'
                  when 'info_requested' then 'Partnyorluq: əlavə məlumat lazımdır'
                  else 'Partnyorluq müraciəti qəbul edilmədi' end,
    coalesce(nullif(trim(p_note), ''), coalesce(a.name, '')), '{"screen":"partner_apply","cat":"system"}');
end $$;

create or replace function public.partner_app_reply(p_id bigint, p_text text)
returns void language plpgsql security definer set search_path = public as $$
declare a partner_applications;
begin
  select * into a from partner_applications where id = p_id and user_id = auth.uid();
  if a.id is null then raise exception 'Müraciət tapılmadı'; end if;
  if a.status <> 'info_requested' then raise exception 'Admin əlavə məlumat istəməyib'; end if;
  if trim(coalesce(p_text, '')) = '' then raise exception 'Cavabı yazın'; end if;
  update partner_applications set reply = trim(p_text), replied_at = now(), status = 'reviewing' where id = p_id;
  insert into partner_history(place_id, app_id, action, note) values (a.place_id, p_id, 'reply', trim(p_text));
  perform public.notify_admins('Partnyor əlavə məlumat göndərdi', coalesce(a.name, '') || ': ' || left(trim(p_text), 100), '{"screen":"admin_partners"}');
end $$;

-- təsdiq: status 'pending' və ya 'reviewing' olanda
create or replace function public.admin_decide_partner(p_id bigint, p_approve boolean, p_note text, p_months int default 1)
returns int language plpgsql security definer set search_path = public as $$
declare a partner_applications; pk partner_packages; v_place int; v_complex int;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into a from partner_applications where id = p_id;
  if a.id is null or a.status not in ('pending','reviewing','info_requested') then raise exception 'Müraciət tapılmadı və ya artıq yekunlaşıb'; end if;
  if not p_approve then
    perform public.admin_partner_app(p_id, 'rejected', coalesce(nullif(trim(p_note), ''), 'Təsdiqlənmədi'));
    return null;
  end if;
  select * into pk from partner_packages where id = a.package_id;
  perform public.sys_on();
  v_place := a.place_id;
  if v_place is null then
    select coalesce(complex_id, 1) into v_complex from profiles where id = a.user_id;
    insert into places(complex_id, category, name, description, phone, address, lat, lng, photos, is_active)
    values (coalesce(v_complex, 1), coalesce((select slug from place_categories where slug = a.category), (select slug from place_categories order by (slug = 'diger') desc, slug limit 1)), a.name, a.description, a.phone, a.address,
            coalesce(a.lat, (select center_lat from complexes where id = coalesce(v_complex, 1)), 40.3777),
            coalesce(a.lng, (select center_lng from complexes where id = coalesce(v_complex, 1)), 49.8920),
            case when a.photo is null then '{}' else array[a.photo] end, true)
    returning id into v_place;
  end if;
  update places set owner_id = a.user_id, is_partner = true, partner_status = 'active', partner_since = coalesce(partner_since, now()),
         package_id = coalesce(a.package_id, (select id from partner_packages where code = 'start')),
         package_until = case when coalesce(pk.price, 0) > 0 then now() + make_interval(months => greatest(1, coalesce(p_months, 1))) else null end,
         featured_until = case when pk.featured then greatest(coalesce(featured_until, now()), now() + make_interval(months => greatest(1, coalesce(p_months, 1)))) else featured_until end,
         discount_percent = coalesce(a.discount_percent, discount_percent),
         discount_text = coalesce(a.offer, discount_text)
   where id = v_place;
  update profiles set is_owner = true where id = a.user_id;
  update partner_applications set status = 'approved', place_id = v_place, admin_note = nullif(trim(p_note), ''), decided_at = now() where id = p_id;
  insert into partner_history(place_id, app_id, action, note, admin_id) values (v_place, p_id, 'approved', nullif(trim(p_note), ''), auth.uid());
  perform public.log_admin('partner_approve', p_id::text, jsonb_build_object('place', v_place));
  perform public.notify_users(array[a.user_id], 'Təbriklər! Siz İcma partnyorusunuz 🤝',
    'Partnyor panelinizdən endirim və bonus qaydalarını tənzimləyin.', jsonb_build_object('screen', 'partner', 'id', v_place));
  return v_place;
end $$;

-- mövcud partnyor: dayandır / bərpa et / ləğv et / müddət
create or replace function public.admin_partner_set(p_place int, p_action text, p_until timestamptz, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare pl places;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into pl from places where id = p_place;
  if pl.id is null then raise exception 'Obyekt tapılmadı'; end if;
  if p_action in ('suspend','cancel') and trim(coalesce(p_note, '')) = '' then raise exception 'Səbəbi yazın'; end if;
  perform public.sys_on();
  if p_action = 'suspend' then
    update places set is_partner = false, partner_status = 'suspended', partner_note = trim(p_note) where id = p_place;
  elsif p_action = 'resume' then
    update places set is_partner = true, partner_status = 'active', partner_note = nullif(trim(p_note), ''),
           partner_since = coalesce(partner_since, now()),
           partner_until = case when partner_until is not null and partner_until < now() then null else partner_until end
     where id = p_place;
  elsif p_action = 'cancel' then
    update places set is_partner = false, partner_status = 'cancelled', partner_note = trim(p_note), featured_until = null where id = p_place;
  elsif p_action = 'dates' then
    update places set partner_until = p_until, partner_note = coalesce(nullif(trim(p_note), ''), partner_note) where id = p_place;
  else
    raise exception 'Yanlış əməliyyat';
  end if;
  insert into partner_history(place_id, action, note, admin_id)
  values (p_place, p_action, coalesce(nullif(trim(p_note), ''), case when p_action = 'dates' then 'Bitmə: ' || coalesce(to_char(p_until, 'DD.MM.YYYY'), 'müddətsiz') end), auth.uid());
  perform public.log_admin('partner_' || p_action, p_place::text, jsonb_build_object('note', p_note, 'until', p_until));
  if pl.owner_id is not null then
    perform public.notify_users(array[pl.owner_id],
      case p_action when 'suspend' then 'Partnyorluğunuz dayandırıldı' when 'resume' then 'Partnyorluğunuz bərpa olundu ✅'
                    when 'cancel' then 'Partnyorluğunuz ləğv edildi' else 'Partnyorluq müddəti yeniləndi' end,
      coalesce(nullif(trim(p_note), ''), pl.name) || case when p_action = 'dates' and p_until is not null then ' · bitmə: ' || to_char(p_until, 'DD.MM.YYYY') else '' end,
      jsonb_build_object('screen', 'partner', 'id', p_place));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Admin sayğacları, şikayətlər, bildiriş kateqoriyaları
-- ---------------------------------------------------------------------
create or replace function public.admin_counts() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return json_build_object(
    'pros', (select count(*) from pros where status = 'pending'),
    'partners', (select count(*) from partner_applications where status in ('pending','reviewing')),
    'phones', (select count(*) from phonebook_submissions where status = 'pending'),
    'claims', (select count(*) from phonebook_claims where status = 'pending'),
    'reports', (select count(*) from user_reports where status = 'open'),
    'incidents', (select count(*) from incidents where status = 'pending'),
    'requests', (select count(*) from service_requests where status in ('open','assigned')));
end $$;

create or replace function public.admin_report_set(p_id bigint, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  update user_reports set status = p_status, admin_note = nullif(trim(p_note), '') where id = p_id;
  perform public.log_admin('report_' || p_status, p_id::text, jsonb_build_object('note', p_note));
end $$;

-- istifadəçi bloku / silinməsi admin tarixçəsinə düşsün
create or replace function public.admin_log_user(p_action text, p_user uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  perform public.log_admin(p_action, p_user::text, jsonb_build_object('note', p_note));
end $$;

create or replace function public.notif_cat(p_data jsonb) returns text
language sql immutable as $$
  select coalesce(p_data->>'cat', case p_data->>'screen'
    when 'elanlar' then 'elan' when 'announcement' then 'elan'
    when 'problem' then 'problem' when 'problems' then 'problem' when 'incident' then 'problem'
    when 'services' then 'service' when 'request' then 'service' when 'review' then 'service' when 'pro' then 'service'
    when 'chat' then 'message'
    when 'post' then 'community' when 'community' then 'community'
    when 'poll' then 'poll'
    when 'bq' then 'building' when 'contacts' then 'contact'
    when 'place' then 'partner' when 'points' then 'bonus' when 'partner' then 'system'
    else 'system' end);
$$;

-- ---------------------------------------------------------------------
-- 7b. Fayl təmizliyi: yeni şəkil yerləri (çoxlu şəkil, mesaj) və kiçik nüsxələr (.t.jpg)
-- ---------------------------------------------------------------------
create or replace function public.admin_unused_files() returns json
language plpgsql security definer set search_path = public, storage as $$
declare refs text; r json;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select string_agg(x, ' ') into refs from (
    select image_url x from places union all
    select unnest(photos) from places union all
    select avatar_url from profiles union all
    select photo_url from announcements union all
    select unnest(photos) from listings union all
    select photo_url from service_requests union all
    select unnest(photos) from service_requests union all
    select unnest(finish_photos) from service_requests union all
    select unnest(photos) from messages where deleted_at is null union all
    select photo_url from incidents union all
    select photo_url from posts union all
    select photo from partner_applications union all
    select data->>'image' from notifications union all
    select value from app_settings
  ) z where x is not null;
  select json_build_object(
    'files', coalesce(json_agg(json_build_object('name', o.name, 'size', coalesce((o.metadata->>'size')::bigint, 0), 'at', o.created_at)
                 order by o.created_at), '[]'::json),
    'bytes', coalesce(sum(coalesce((o.metadata->>'size')::bigint, 0)), 0),
    'total', (select count(*) from storage.objects where bucket_id = 'uploads'),
    'total_bytes', (select coalesce(sum(coalesce((metadata->>'size')::bigint, 0)), 0) from storage.objects where bucket_id = 'uploads'))
  into r
  from storage.objects o
  where o.bucket_id = 'uploads' and o.created_at < now() - interval '1 day'
    and position(o.name in coalesce(refs, '')) = 0
    and position(replace(o.name, '.t.jpg', '.m.jpg') in coalesce(refs, '')) = 0;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 8. Cron (pg_cron varsa): xatırlatma və partnyor müddəti
-- ---------------------------------------------------------------------
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then raise notice 'pg_cron yoxdur: %', sqlerrm;
  end;
  begin
    perform cron.unschedule('mida_reminders');
  exception when others then null;
  end;
  begin
    perform cron.schedule('mida_reminders', '*/10 * * * *', 'select public.send_reminders()');
  exception when others then raise notice 'cron.schedule alınmadı: %', sqlerrm;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 9. Hüquqlar
-- ---------------------------------------------------------------------
revoke execute on function public.log_admin(text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.chat_system(uuid, uuid, text, bigint) from public, anon, authenticated;
grant execute on function
  public.pro_effective(uuid), public.become_pro(text, text, text, int[], text), public.set_pro_category(int, boolean, text),
  public.set_availability(text, timestamptz, boolean), public.set_schedule(jsonb, int, int), public.set_day_off(date, boolean, text),
  public.quit_pro(),
  public.request_service(int, text, text, text[], timestamptz, int, numeric, text, text, double precision, double precision, uuid),
  public.open_to_all(bigint), public.make_offer(bigint, numeric, timestamptz, int, text), public.pro_accept_request(bigint, numeric),
  public.customer_respond(bigint, text, numeric, timestamptz, text), public.pro_respond(bigint, text),
  public.propose_reschedule(bigint, timestamptz, text), public.answer_reschedule(bigint, boolean),
  public.set_phase(bigint, text, text, numeric, text[]), public.confirm_done(bigint), public.pro_cancel(bigint, text),
  public.cancel_request(bigint, text), public.pro_calendar(uuid, date, int),
  public.start_chat(uuid), public.send_message(bigint, text, text, text[], double precision, double precision, bigint, bigint),
  public.edit_message(bigint, text), public.unsend_message(bigint), public.mark_read(bigint), public.block_user(uuid, boolean),
  public.report_user(uuid, text, bigint), public.my_chats(), public.unread_chats(),
  public.submit_phone(text, text, text, text, text, int, text), public.admin_decide_phone(bigint, boolean, int, text, text, text),
  public.claim_phone(int, text), public.admin_decide_claim(bigint, boolean, text), public.update_my_phone(int, text, text, text, text),
  public.admin_partner_app(bigint, text, text), public.partner_app_reply(bigint, text), public.admin_partner_set(int, text, timestamptz, text),
  public.admin_counts(), public.admin_report_set(bigint, text, text), public.admin_log_user(text, uuid, text)
to authenticated;
