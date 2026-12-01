-- =====================================================================
-- MIDA Community v3: İcma partnyorluğu, bonus qaydaları, bina sualları,
-- əlaqə istəkləri, bildiriş ayarları, geniş xidmət kateqoriyaları
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Partnyor paketləri
-- ---------------------------------------------------------------------
create table if not exists partner_packages (
  id            serial primary key,
  code          text unique not null,
  name          text not null,
  price         numeric(10,2) not null default 0,
  tagline       text,
  color         text not null default '#0D5C63',
  features      text[] not null default '{}',
  push_quota    int not null default 0,      -- ayda neçə push göndərə bilər
  photo_limit   int not null default 3,
  featured      boolean not null default false,  -- xəritədə seçilmiş pin + siyahıda yuxarıda
  home_banner   boolean not null default false,  -- ana səhifədə "Həftənin partnyoru"
  targeted_push boolean not null default false,  -- ərazi/bina üzrə hədəfli push
  sort_order    int not null default 0,
  is_active     boolean not null default true
);

insert into partner_packages (code, name, price, tagline, color, features, push_quota, photo_limit, featured, home_banner, targeted_push, sort_order) values
 ('start', 'Başlanğıc', 0, 'Pulsuz başlayın — sakinlər sizi tapsın', '#1E7A4F',
  array['Xəritədə obyektiniz və "İcma partnyoru" nişanı',
        'Sakin kartını QR ilə oxutmaq',
        'Öz endirim və bonus qaydalarınız',
        'Partnyor paneli: ziyarət, oxutma, satış sayları',
        '3 şəkil'], 0, 3, false, false, false, 1),
 ('plus', 'Plus', 29, 'Daha çox sakinə görünün', '#0D5C63',
  array['Başlanğıc paketindəki hər şey',
        'Xəritədə böyük "Seçilmiş" pin və siyahıda ilk yerlər',
        'Ayda 2 push bildiriş bütün sakinlərə',
        'Ətraflı statistika: günlər üzrə qrafik, təkrar gələn müştərilər',
        '10 şəkil'], 2, 10, true, false, false, 2),
 ('premium', 'Premium', 59, 'Kompleksin ən görünən biznesi olun', '#B8860B',
  array['Plus paketindəki hər şey',
        'Ana səhifədə "Həftənin partnyoru" bölməsi',
        'Ayda 6 push, ərazi və bina üzrə hədəfli göndərmə',
        'Aylıq hesabat və prioritet dəstək',
        '25 şəkil'], 6, 25, true, true, true, 3)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- 2. Obyektlərə partnyor sahələri
-- ---------------------------------------------------------------------
alter table places add column if not exists package_id       int references partner_packages(id) on delete set null;
alter table places add column if not exists package_until    timestamptz;
alter table places add column if not exists partner_since    timestamptz;
alter table places add column if not exists discount_percent numeric(5,2) not null default 0;   -- sakinə endirim %
alter table places add column if not exists bonus_per_azn    numeric(6,2) not null default 1;   -- hər 1 AZN-ə neçə bonus
alter table places add column if not exists bonus_accept     boolean not null default true;     -- bonusla ödəniş qəbul edir
alter table places add column if not exists bonus_rate       numeric(8,4) not null default 0.01;-- 1 bonus = neçə AZN
alter table places add column if not exists bonus_max_pct    numeric(5,2) not null default 50;  -- hesabın max neçə %-i bonusla
alter table places add column if not exists address          text;
alter table places add column if not exists push_month       text;
alter table places add column if not exists push_used        int not null default 0;

create or replace function public.guard_place() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and not public.is_sys() then
    new.owner_id := old.owner_id; new.is_partner := old.is_partner; new.featured_until := old.featured_until;
    new.category := old.category; new.lat := old.lat; new.lng := old.lng; new.is_active := old.is_active;
    new.complex_id := old.complex_id; new.area_id := old.area_id; new.building_id := old.building_id;
    new.package_id := old.package_id; new.package_until := old.package_until; new.partner_since := old.partner_since;
    new.push_month := old.push_month; new.push_used := old.push_used;
    new.discount_percent := greatest(0, least(90, coalesce(new.discount_percent, 0)));
    new.bonus_per_azn := greatest(0, least(100, coalesce(new.bonus_per_azn, 0)));
    new.bonus_rate := greatest(0.001, least(1, coalesce(new.bonus_rate, 0.01)));
    new.bonus_max_pct := greatest(0, least(100, coalesce(new.bonus_max_pct, 0)));
    if coalesce(array_length(new.photos, 1), 0) > coalesce((select photo_limit from partner_packages where id = old.package_id), 3) then
      raise exception 'Paketinizdə şəkil limiti dolub';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- ziyarət, yol, zəng statistikası
create table if not exists place_events (
  id         bigserial primary key,
  place_id   int not null references places(id) on delete cascade,
  kind       text not null check (kind in ('view','route','call','share','whatsapp')),
  user_id    uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists place_events_idx on place_events(place_id, created_at desc);
alter table place_events enable row level security;

create or replace function public.log_place_event(p_place int, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_kind not in ('view','route','call','share','whatsapp') then return; end if;
  if exists (select 1 from place_events where place_id = p_place and kind = p_kind and user_id = auth.uid()
               and created_at > now() - interval '10 minutes') then return; end if;
  -- sahibin öz baxışları sayılmır
  if exists (select 1 from places where id = p_place and owner_id = auth.uid()) then return; end if;
  insert into place_events(place_id, kind, user_id) values (p_place, p_kind, auth.uid());
end $$;

-- ---------------------------------------------------------------------
-- 3. Partnyorluq müraciətləri (obyekt sahibi özü göndərir)
-- ---------------------------------------------------------------------
create table if not exists partner_applications (
  id               bigserial primary key,
  user_id          uuid not null references profiles(id) on delete cascade,
  place_id         int references places(id) on delete set null,   -- mövcud obyekt: "bu mənimdir"
  name             text,
  category         text,
  phone            text,
  address          text,
  description      text,
  lat              double precision,
  lng              double precision,
  photo            text,
  package_id       int references partner_packages(id),
  offer            text,          -- "Sakinlərə 10% endirim"
  discount_percent numeric(5,2),
  status           text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note       text,
  created_at       timestamptz not null default now(),
  decided_at       timestamptz
);
alter table partner_applications enable row level security;
drop policy if exists pa_read on partner_applications;
create policy pa_read on partner_applications for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists pa_admin on partner_applications;
create policy pa_admin on partner_applications for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.apply_partner(
  p_place int, p_name text, p_category text, p_phone text, p_address text, p_desc text,
  p_lat double precision, p_lng double precision, p_photo text, p_package int, p_offer text, p_discount numeric
) returns bigint language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint; pl places;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Giriş edin'; end if;
  if p_place is not null then
    select * into pl from places where id = p_place;
    if pl.id is null then raise exception 'Obyekt tapılmadı'; end if;
    if pl.owner_id is not null and pl.owner_id <> me.id then raise exception 'Bu obyekt artıq başqa hesaba bağlıdır. Admin ilə əlaqə saxlayın'; end if;
  else
    if coalesce(trim(p_name), '') = '' then raise exception 'Obyektin adını yazın'; end if;
    if p_lat is null or p_lng is null then raise exception 'Xəritədə yerini seçin'; end if;
  end if;
  if exists (select 1 from partner_applications where user_id = me.id and status = 'pending'
               and coalesce(place_id, -1) = coalesce(p_place, -1) and coalesce(name, '') = coalesce(trim(p_name), '')) then
    raise exception 'Bu obyekt üçün müraciətiniz artıq yoxlanılır';
  end if;
  insert into partner_applications(user_id, place_id, name, category, phone, address, description, lat, lng, photo, package_id, offer, discount_percent)
  values (me.id, p_place, nullif(trim(p_name), ''), nullif(p_category, ''), nullif(trim(p_phone), ''), nullif(trim(p_address), ''),
          nullif(trim(p_desc), ''), p_lat, p_lng, nullif(p_photo, ''), p_package, nullif(trim(p_offer), ''), p_discount)
  returning id into v_id;
  perform public.notify_admins('Yeni partnyorluq müraciəti 🤝',
    me.full_name || ' — ' || coalesce(pl.name, trim(p_name)), jsonb_build_object('screen', 'admin_partners'));
  return v_id;
end $$;

create or replace function public.admin_decide_partner(p_id bigint, p_approve boolean, p_note text, p_months int default 1)
returns int language plpgsql security definer set search_path = public as $$
declare a partner_applications; pk partner_packages; v_place int; v_complex int;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into a from partner_applications where id = p_id;
  if a.id is null or a.status <> 'pending' then raise exception 'Müraciət tapılmadı'; end if;
  if not p_approve then
    update partner_applications set status = 'rejected', admin_note = nullif(trim(p_note), ''), decided_at = now() where id = p_id;
    perform public.notify_users(array[a.user_id], 'Partnyorluq müraciəti', coalesce('Admin: ' || nullif(trim(p_note), ''), 'Müraciətiniz təsdiqlənmədi.'),
      '{"screen":"partner"}');
    return null;
  end if;
  select * into pk from partner_packages where id = a.package_id;
  perform public.sys_on();
  v_place := a.place_id;
  if v_place is null then
    select coalesce(complex_id, 1) into v_complex from profiles where id = a.user_id;
    insert into places(complex_id, category, name, description, phone, address, lat, lng, photos, is_active)
    values (coalesce(v_complex, 1), coalesce(a.category, 'diger'), a.name, a.description, a.phone, a.address, a.lat, a.lng,
            case when a.photo is null then '{}' else array[a.photo] end, true)
    returning id into v_place;
  end if;
  update places set owner_id = a.user_id, is_partner = true, partner_since = coalesce(partner_since, now()),
         package_id = coalesce(a.package_id, (select id from partner_packages where code = 'start')),
         package_until = case when coalesce(pk.price, 0) > 0 then now() + make_interval(months => greatest(1, coalesce(p_months, 1))) else null end,
         featured_until = case when pk.featured then greatest(coalesce(featured_until, now()), now() + make_interval(months => greatest(1, coalesce(p_months, 1)))) else featured_until end,
         discount_percent = coalesce(a.discount_percent, discount_percent),
         discount_text = coalesce(a.offer, discount_text)
   where id = v_place;
  update profiles set is_owner = true where id = a.user_id;
  update partner_applications set status = 'approved', place_id = v_place, admin_note = nullif(trim(p_note), ''), decided_at = now() where id = p_id;
  perform public.notify_users(array[a.user_id], 'Təbriklər! Siz İcma partnyorusunuz 🤝',
    'Partnyor panelinizdən endirim və bonus qaydalarını tənzimləyin.', jsonb_build_object('screen', 'partner', 'id', v_place));
  return v_place;
end $$;

-- ---------------------------------------------------------------------
-- 4. Sakinin bonus istifadəsi niyyəti (kartı göstərməzdən əvvəl seçir)
-- ---------------------------------------------------------------------
alter table profiles add column if not exists redeem_points int not null default 0;
alter table profiles add column if not exists redeem_until  timestamptz;
alter table profiles add column if not exists cust_rating_avg   numeric(3,2) not null default 0;
alter table profiles add column if not exists cust_rating_count int not null default 0;
alter table profiles add column if not exists notif_prefs jsonb not null default '{}'::jsonb;

create or replace function public.set_redeem(p_points int) returns json
language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Giriş edin'; end if;
  if coalesce(p_points, 0) < 0 or p_points > me.points then raise exception 'Bu qədər bonusunuz yoxdur'; end if;
  perform public.sys_on();
  update profiles set redeem_points = coalesce(p_points, 0),
         redeem_until = case when coalesce(p_points, 0) > 0 then now() + interval '15 minutes' else null end
   where id = me.id;
  return json_build_object('points', coalesce(p_points, 0));
end $$;

alter table card_scans add column if not exists discount   numeric(10,2) not null default 0;
alter table card_scans add column if not exists bonus_used int not null default 0;
alter table card_scans add column if not exists bonus_azn  numeric(10,2) not null default 0;
alter table card_scans add column if not exists paid       numeric(10,2);

-- ---------------------------------------------------------------------
-- 5. QR oxutma — partnyorun öz qaydaları ilə
-- ---------------------------------------------------------------------
create or replace function public.scan_card(p_token text, p_mode text, p_place int, p_amount numeric, p_note text)
returns json language plpgsql security definer set search_path = public as $$
declare v_uid uuid; u profiles; pl places; v_req bigint; v_title text;
        v_amt numeric := round(coalesce(p_amount, 0), 2); v_disc numeric := 0; v_rest numeric := 0;
        v_use int := 0; v_use_azn numeric := 0; v_paid numeric := 0; v_earn int := 0; v_msg text;
begin
  v_uid := public.card_user(p_token);
  if v_uid = auth.uid() then raise exception 'Öz kartınızı oxuda bilməzsiniz'; end if;
  select * into u from profiles where id = v_uid;

  if p_mode = 'partner' then
    select * into pl from places where id = p_place;
    if pl.id is null or (pl.owner_id is distinct from auth.uid() and not public.is_admin()) then
      raise exception 'Bu obyekt sizin hesabınıza bağlı deyil';
    end if;
    if not pl.is_partner then raise exception 'Bu obyekt hələ İcma partnyoru deyil'; end if;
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
                             'apartment', u.apartment);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 6. Partnyor paneli statistikası
-- ---------------------------------------------------------------------
create or replace function public.partner_stats(p_place int, p_days int default 30) returns json
language plpgsql security definer set search_path = public as $$
declare pl places; v_from timestamptz := now() - make_interval(days => greatest(1, least(365, coalesce(p_days, 30)))); v_res json;
begin
  select * into pl from places where id = p_place;
  if pl.id is null or (pl.owner_id is distinct from auth.uid() and not public.is_admin()) then raise exception 'İcazə yoxdur'; end if;
  select json_build_object(
    'scans',       (select count(*) from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from),
    'customers',   (select count(distinct user_id) from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from),
    'returning',   (select count(*) from (select user_id from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from
                                          group by user_id having count(*) > 1) x),
    'sales',       (select coalesce(sum(amount), 0) from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from),
    'paid',        (select coalesce(sum(paid), 0) from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from),
    'discounts',   (select coalesce(sum(discount), 0) from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from),
    'bonus_used',  (select coalesce(sum(bonus_used), 0) from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from),
    'bonus_azn',   (select coalesce(sum(bonus_azn), 0) from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from),
    'bonus_given', (select coalesce(sum(points), 0) from card_scans where kind = 'partner' and place_id = p_place and created_at >= v_from),
    'views',       (select count(*) from place_events where place_id = p_place and kind = 'view' and created_at >= v_from),
    'routes',      (select count(*) from place_events where place_id = p_place and kind = 'route' and created_at >= v_from),
    'calls',       (select count(*) from place_events where place_id = p_place and kind in ('call','whatsapp') and created_at >= v_from),
    'shares',      (select count(*) from place_events where place_id = p_place and kind = 'share' and created_at >= v_from),
    'all_time_scans', (select count(*) from card_scans where kind = 'partner' and place_id = p_place),
    'daily', (select coalesce(json_agg(json_build_object('d', d::date, 'n', n) order by d), '[]'::json) from (
                select gs d, (select count(*) from card_scans c where c.kind = 'partner' and c.place_id = p_place
                               and c.created_at >= gs and c.created_at < gs + interval '1 day') n
                  from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') gs) z),
    'areas', (select coalesce(json_agg(json_build_object('name', a.name, 'n', x.n) order by x.n desc), '[]'::json) from (
                select pr.area_id, count(distinct c.user_id) n from card_scans c join profiles pr on pr.id = c.user_id
                 where c.kind = 'partner' and c.place_id = p_place and c.created_at >= v_from group by pr.area_id) x
                left join areas a on a.id = x.area_id),
    'recent', (select coalesce(json_agg(r order by r.created_at desc), '[]'::json) from (
                select c.created_at, c.amount, c.discount, c.bonus_used, c.paid, c.points,
                       split_part(pr.full_name, ' ', 1) as name, b.name as building
                  from card_scans c join profiles pr on pr.id = c.user_id left join buildings b on b.id = pr.building_id
                 where c.kind = 'partner' and c.place_id = p_place order by c.created_at desc limit 20) r),
    'push_left', greatest(0, coalesce((select push_quota from partner_packages where id = pl.package_id), 0)
                   - case when pl.push_month = to_char(now(), 'YYYY-MM') then pl.push_used else 0 end)
  ) into v_res;
  return v_res;
end $$;

-- partnyorun öz push-u (paket limitinə görə)
create or replace function public.partner_push(p_place int, p_title text, p_body text, p_area int default null)
returns int language plpgsql security definer set search_path = public as $$
declare pl places; pk partner_packages; v_used int; n int;
begin
  select * into pl from places where id = p_place;
  if pl.id is null or (pl.owner_id is distinct from auth.uid() and not public.is_admin()) then raise exception 'İcazə yoxdur'; end if;
  select * into pk from partner_packages where id = pl.package_id;
  if coalesce(pk.push_quota, 0) = 0 then raise exception 'Push göndərmək Plus və Premium paketlərinə daxildir'; end if;
  if pl.package_until is not null and pl.package_until < now() then raise exception 'Paketinizin müddəti bitib'; end if;
  if p_area is not null and not pk.targeted_push then raise exception 'Hədəfli push Premium paketinə daxildir'; end if;
  v_used := case when pl.push_month = to_char(now(), 'YYYY-MM') then pl.push_used else 0 end;
  if v_used >= pk.push_quota then raise exception 'Bu ay üçün push limitiniz bitib'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Başlıq yazın'; end if;
  perform public.sys_on();
  update places set push_month = to_char(now(), 'YYYY-MM'), push_used = v_used + 1 where id = p_place;
  n := public.notify_users(public.audience(case when p_area is null then 'all' else 'area' end, p_area, null),
         left(pl.name || ': ' || trim(p_title), 120), left(coalesce(trim(p_body), ''), 400),
         jsonb_build_object('screen', 'place', 'id', p_place, 'cat', 'partner'));
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 7. Xidmətlər: rəy yalnız QR ilə təsdiqlənmiş işə; usta da müştərini qiymətləndirir
-- ---------------------------------------------------------------------
alter table service_categories add column if not exists grp text not null default 'Digər';
alter table service_requests add column if not exists pro_stars    int;
alter table service_requests add column if not exists pro_comment  text;
alter table service_requests add column if not exists pro_rated_at timestamptz;

create or replace function public.complete_request(p_request bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  raise exception 'İşi bitirmək üçün usta sizin sakin kartınızın QR kodunu oxutmalıdır';
end $$;

create or replace function public.submit_service_review(p_request bigint, p_stars int, p_price text, p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare r service_requests; o service_offers;
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or r.customer_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if r.status <> 'done' or not r.verified then raise exception 'Qiymətləndirmə yalnız usta QR kodu oxudub işi bitirəndən sonra mümkündür'; end if;
  if p_stars < 1 or p_stars > 5 then raise exception 'Ulduz seçin'; end if;
  if exists (select 1 from service_reviews where request_id = r.id) then raise exception 'Bu işə artıq rəy yazmısınız'; end if;
  select * into o from service_offers where id = r.chosen_offer;
  insert into service_reviews(request_id, pro_id, customer_id, stars, price_fair, comment, verified)
    values (r.id, o.pro_id, r.customer_id, p_stars, coalesce(p_price, 'normal'), nullif(trim(p_comment), ''), true);
  perform public.recalc_pro(o.pro_id);
  perform public.give_points(r.customer_id, 5, 'Rəy yazdınız', 'req:' || p_request);
  perform public.notify_users(array[o.pro_id], 'Yeni rəy ' || repeat('⭐', p_stars), coalesce(nullif(trim(p_comment), ''), r.title),
    jsonb_build_object('screen', 'pro', 'id', o.pro_id));
end $$;

create or replace function public.rate_customer(p_request bigint, p_stars int, p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare r service_requests; o service_offers;
begin
  select * into r from service_requests where id = p_request;
  select * into o from service_offers where id = r.chosen_offer;
  if r.id is null or o.pro_id is distinct from auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if r.status <> 'done' or not r.verified then raise exception 'Əvvəlcə işi QR ilə bitirin'; end if;
  if r.pro_stars is not null then raise exception 'Artıq qiymətləndirmisiniz'; end if;
  if p_stars < 1 or p_stars > 5 then raise exception 'Ulduz seçin'; end if;
  perform public.sys_on();
  update service_requests set pro_stars = p_stars, pro_comment = nullif(trim(p_comment), ''), pro_rated_at = now() where id = p_request;
  update profiles x set cust_rating_count = s.c, cust_rating_avg = coalesce(s.a, 0)
    from (select count(*) c, round(avg(pro_stars)::numeric, 2) a from service_requests where customer_id = r.customer_id and pro_stars is not null) s
   where x.id = r.customer_id;
end $$;

-- müştəri reytinqi ustalara görünsün
create or replace function public.customer_rating(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('avg', cust_rating_avg, 'count', cust_rating_count) from profiles where id = p_user;
$$;

-- geniş kateqoriya siyahısı
insert into service_categories (name, icon, color, grp, sort_order) values
 ('Santexnik', 'water', '#1565C0', 'Təmir və quraşdırma', 10),
 ('Elektrik', 'flash', '#F9A825', 'Təmir və quraşdırma', 11),
 ('Kombi və qızdırıcı ustası', 'flame', '#E64A19', 'Təmir və quraşdırma', 12),
 ('Kondisioner ustası', 'snow', '#0288D1', 'Təmir və quraşdırma', 13),
 ('Məişət texnikası təmiri', 'construct', '#5D4037', 'Təmir və quraşdırma', 14),
 ('Qapı və qıfıl ustası', 'key', '#6D4C41', 'Təmir və quraşdırma', 15),
 ('Mebel yığılması və təmiri', 'hammer', '#8D6E63', 'Təmir və quraşdırma', 16),
 ('Boyaqçı və malyar', 'color-palette', '#7B1FA2', 'Təmir və quraşdırma', 17),
 ('Kafel və laminat ustası', 'grid', '#455A64', 'Təmir və quraşdırma', 18),
 ('Alçıpan və suvaq', 'layers', '#78909C', 'Təmir və quraşdırma', 19),
 ('Pəncərə və PVC ustası', 'browsers', '#00838F', 'Təmir və quraşdırma', 20),
 ('Şüşə və güzgü', 'square', '#26A69A', 'Təmir və quraşdırma', 21),
 ('Tam təmir (briqada)', 'business', '#37474F', 'Təmir və quraşdırma', 22),
 ('Peyk və TV quraşdırma', 'tv', '#3949AB', 'Texnologiya', 30),
 ('İnternet və Wi-Fi qurulması', 'wifi', '#1E88E5', 'Texnologiya', 31),
 ('Kompüter və noutbuk təmiri', 'laptop', '#546E7A', 'Texnologiya', 32),
 ('Telefon təmiri', 'phone-portrait', '#5E35B1', 'Texnologiya', 33),
 ('Kamera və domofon', 'videocam', '#00695C', 'Texnologiya', 34),
 ('Ağıllı ev sistemləri', 'bulb', '#FFB300', 'Texnologiya', 35),
 ('Ev təmizliyi', 'sparkles', '#00ACC1', 'Ev xidmətləri', 40),
 ('Xalça və mebel yuma', 'water-outline', '#039BE5', 'Ev xidmətləri', 41),
 ('Pəncərə yuma', 'sunny', '#29B6F6', 'Ev xidmətləri', 42),
 ('Dezinfeksiya və həşərat', 'bug', '#558B2F', 'Ev xidmətləri', 43),
 ('Yükdaşıma və köçmə', 'cube', '#EF6C00', 'Ev xidmətləri', 44),
 ('Dayə və uşaq baxıcısı', 'happy', '#EC407A', 'Ev xidmətləri', 45),
 ('Yaşlılara qulluq', 'heart', '#D81B60', 'Ev xidmətləri', 46),
 ('Aşpaz və ev yeməkləri', 'restaurant', '#F4511E', 'Ev xidmətləri', 47),
 ('Bağban və yaşıllaşdırma', 'leaf', '#43A047', 'Ev xidmətləri', 48),
 ('Ev heyvanlarına baxım', 'paw', '#8D6E63', 'Ev xidmətləri', 49),
 ('Bərbər', 'cut', '#6A1B9A', 'Gözəllik və sağlamlıq', 50),
 ('Qadın bərbəri və stilist', 'color-wand', '#AD1457', 'Gözəllik və sağlamlıq', 51),
 ('Manikür və pedikür', 'hand-left', '#F06292', 'Gözəllik və sağlamlıq', 52),
 ('Kosmetoloq', 'flower', '#BA68C8', 'Gözəllik və sağlamlıq', 53),
 ('Masaj', 'body', '#8E24AA', 'Gözəllik və sağlamlıq', 54),
 ('Tibb bacısı (evdə)', 'medkit', '#C62828', 'Gözəllik və sağlamlıq', 55),
 ('Fitnes məşqçisi', 'barbell', '#2E7D32', 'Gözəllik və sağlamlıq', 56),
 ('Repetitor: riyaziyyat', 'calculator', '#283593', 'Təhsil', 60),
 ('Repetitor: xarici dil', 'language', '#1565C0', 'Təhsil', 61),
 ('Repetitor: ibtidai sinif', 'school', '#3949AB', 'Təhsil', 62),
 ('Abituriyent hazırlığı', 'ribbon', '#5C6BC0', 'Təhsil', 63),
 ('Musiqi müəllimi', 'musical-notes', '#7E57C2', 'Təhsil', 64),
 ('Rəsm və dizayn dərsləri', 'brush', '#AB47BC', 'Təhsil', 65),
 ('Proqramlaşdırma dərsləri', 'code-slash', '#00897B', 'Təhsil', 66),
 ('Avtomobil ustası', 'car', '#424242', 'Avto', 70),
 ('Təkər və vulkanizasiya', 'disc', '#616161', 'Avto', 71),
 ('Avtoyuma (evə gəlir)', 'car-sport', '#0277BD', 'Avto', 72),
 ('Sürücü və taksi', 'navigate', '#FFA000', 'Avto', 73),
 ('Fotoqraf və video', 'camera', '#3E2723', 'Tədbir və digər', 80),
 ('Tədbir təşkili və dekor', 'balloon', '#E91E63', 'Tədbir və digər', 81),
 ('Tort və şirniyyat', 'ice-cream', '#F48FB1', 'Tədbir və digər', 82),
 ('Dərzi və paltar təmiri', 'shirt', '#795548', 'Tədbir və digər', 83),
 ('Hüquqşünas', 'briefcase', '#263238', 'Tədbir və digər', 84),
 ('Mühasib', 'stats-chart', '#00695C', 'Tədbir və digər', 85),
 ('Tərcüməçi', 'chatbubbles', '#0097A7', 'Tədbir və digər', 86),
 ('Kuryer və çatdırılma', 'bicycle', '#FB8C00', 'Tədbir və digər', 87)
on conflict (name) do nothing;
update service_categories set grp = 'Təmir və quraşdırma' where grp = 'Digər' and name ~* '(santex|elektrik|usta|təmir|boya|mebel|kombi|kondisioner)';

-- ---------------------------------------------------------------------
-- 8. Bildiriş ayarları: istifadəçi növləri açıb bağlaya bilər
-- ---------------------------------------------------------------------
create or replace function public.notif_cat(p_data jsonb) returns text
language sql immutable as $$
  select coalesce(p_data->>'cat', case p_data->>'screen'
    when 'elanlar' then 'elan' when 'announcement' then 'elan'
    when 'problem' then 'problem' when 'problems' then 'problem'
    when 'services' then 'service' when 'request' then 'service' when 'review' then 'service' when 'pro' then 'service'
    when 'post' then 'community' when 'community' then 'community'
    when 'poll' then 'poll'
    when 'bq' then 'building' when 'contacts' then 'contact'
    when 'place' then 'partner' when 'points' then 'bonus' when 'partner' then 'system'
    else 'system' end);
$$;

create or replace function public.notify_users(p_users uuid[], p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int; v_cat text := public.notif_cat(coalesce(p_data, '{}'::jsonb));
begin
  insert into notifications(user_id, title, body, data)
    select distinct u, p_title, coalesce(p_body, ''), coalesce(p_data, '{}'::jsonb)
      from unnest(p_users) u
      join profiles p on p.id = u and p.status = 'active'
     where u is not null
       and (v_cat in ('system','contact','bonus') or coalesce((p.notif_prefs->>v_cat)::boolean, true));
  get diagnostics n = row_count;
  return n;
end $$;

-- admin elanı: şəkil və link ilə
drop function if exists public.admin_broadcast(text, int, int, int, text, text);
create or replace function public.admin_broadcast(p_target text, p_area int, p_building int, p_category int,
  p_title text, p_body text, p_url text default null, p_image text default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_users uuid[]; v_data jsonb := jsonb_build_object('screen', 'notifications', 'cat', 'system');
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Başlıq yazın'; end if;
  v_users := case p_target
    when 'pros' then array(select user_id from pros where status = 'approved')
    when 'category' then array(select p.user_id from pros p join pro_categories pc on pc.user_id = p.user_id
                                where p.status = 'approved' and pc.category_id = p_category)
    when 'owners' then array(select distinct owner_id from places where owner_id is not null)
    when 'partners' then array(select distinct owner_id from places where is_partner and owner_id is not null)
    else public.audience(coalesce(p_target, 'all'), p_area, p_building) end;
  if nullif(trim(p_url), '') is not null then v_data := v_data || jsonb_build_object('url', trim(p_url)); end if;
  if nullif(trim(p_image), '') is not null then v_data := v_data || jsonb_build_object('image', trim(p_image)); end if;
  return public.notify_users(v_users, trim(p_title), coalesce(trim(p_body), ''), v_data);
end $$;

-- ---------------------------------------------------------------------
-- 9. Bina sualları: "Su gəlir?" — qonşular Hə/Yox cavab verir
-- ---------------------------------------------------------------------
create table if not exists building_questions (
  id          bigserial primary key,
  building_id int not null references buildings(id) on delete cascade,
  author_id   uuid not null references profiles(id) on delete cascade,
  question    text not null,
  yes_count   int not null default 0,
  no_count    int not null default 0,
  created_at  timestamptz not null default now(),
  closes_at   timestamptz not null default now() + interval '24 hours'
);
create index if not exists bq_building_idx on building_questions(building_id, created_at desc);
create table if not exists building_answers (
  question_id bigint not null references building_questions(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  answer      boolean not null,
  comment     text,
  created_at  timestamptz not null default now(),
  primary key (question_id, user_id)
);
alter table building_questions enable row level security;
alter table building_answers enable row level security;
drop policy if exists bq_read on building_questions;
create policy bq_read on building_questions for select using (
  public.is_admin() or building_id = (select building_id from profiles where id = auth.uid()));
drop policy if exists bq_del on building_questions;
create policy bq_del on building_questions for delete using (author_id = auth.uid() or public.is_admin());
drop policy if exists ba_read on building_answers;
create policy ba_read on building_answers for select using (
  public.is_admin() or exists (select 1 from building_questions q where q.id = question_id
                                 and q.building_id = (select building_id from profiles where id = auth.uid())));

create or replace function public.ask_building(p_question text) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.building_id is null then raise exception 'Profilinizdə binanızı seçin'; end if;
  if length(trim(coalesce(p_question, ''))) < 3 then raise exception 'Sualı yazın'; end if;
  if (select count(*) from building_questions where author_id = me.id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Gündə ən çoxu 5 sual vermək olar';
  end if;
  insert into building_questions(building_id, author_id, question) values (me.building_id, me.id, left(trim(p_question), 200))
  returning id into v_id;
  perform public.notify_users(array(select id from profiles where building_id = me.building_id and id <> me.id and status = 'active'),
    'Qonşunuz soruşur 🏢', left(trim(p_question), 200), jsonb_build_object('screen', 'bq', 'id', v_id));
  return v_id;
end $$;

create or replace function public.answer_building(p_question bigint, p_answer boolean, p_comment text default null) returns json
language plpgsql security definer set search_path = public as $$
declare q building_questions; me profiles;
begin
  select * into q from building_questions where id = p_question;
  select * into me from profiles where id = auth.uid();
  if q.id is null or me.building_id is distinct from q.building_id then raise exception 'Bu sual sizin binanız üçün deyil'; end if;
  if q.closes_at < now() then raise exception 'Sual bağlanıb'; end if;
  insert into building_answers(question_id, user_id, answer, comment) values (q.id, me.id, p_answer, nullif(trim(p_comment), ''))
  on conflict (question_id, user_id) do update set answer = excluded.answer, comment = excluded.comment, created_at = now();
  update building_questions set
    yes_count = (select count(*) from building_answers where question_id = q.id and answer),
    no_count  = (select count(*) from building_answers where question_id = q.id and not answer)
   where id = q.id returning * into q;
  return json_build_object('yes', q.yes_count, 'no', q.no_count);
end $$;

-- cavab verənlərin adları (telefon YOX — telefon yalnız əlaqə istəyi qəbul olunanda)
create or replace function public.building_answers_list(p_question bigint) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('user_id', a.user_id, 'name', p.full_name, 'avatar', p.avatar_url,
           'answer', a.answer, 'comment', a.comment, 'at', a.created_at) order by a.created_at desc), '[]'::json)
    from building_answers a join profiles p on p.id = a.user_id
   where a.question_id = p_question
     and exists (select 1 from building_questions q where q.id = p_question
                   and (public.is_admin() or q.building_id = (select building_id from profiles where id = auth.uid())));
$$;

-- ---------------------------------------------------------------------
-- 10. Əlaqə istəyi: telefon yalnız qarşı tərəf razılaşanda görünür
-- ---------------------------------------------------------------------
create table if not exists contact_requests (
  id          bigserial primary key,
  from_id     uuid not null references profiles(id) on delete cascade,
  to_id       uuid not null references profiles(id) on delete cascade,
  context     text,
  status      text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create unique index if not exists contact_requests_uniq on contact_requests(from_id, to_id) where status = 'pending';
alter table contact_requests enable row level security;
drop policy if exists cr_read on contact_requests;
create policy cr_read on contact_requests for select using (from_id = auth.uid() or to_id = auth.uid() or public.is_admin());

create or replace function public.ask_contact(p_to uuid, p_context text) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Giriş edin'; end if;
  if p_to = me.id then raise exception 'Özünüzə istək göndərə bilməzsiniz'; end if;
  if exists (select 1 from contact_requests where status = 'accepted'
               and ((from_id = me.id and to_id = p_to) or (from_id = p_to and to_id = me.id))) then
    raise exception 'Bu şəxslə artıq əlaqə məlumatı paylaşılıb — "Əlaqələrim" bölməsinə baxın';
  end if;
  if exists (select 1 from contact_requests where from_id = me.id and to_id = p_to and status = 'pending') then
    raise exception 'İstək artıq göndərilib, cavab gözlənilir';
  end if;
  insert into contact_requests(from_id, to_id, context) values (me.id, p_to, left(nullif(trim(p_context), ''), 200)) returning id into v_id;
  perform public.notify_users(array[p_to], 'Əlaqə istəyi 📇',
    me.full_name || ' sizinlə əlaqə məlumatı paylaşmaq istəyir' || coalesce(' — ' || left(trim(p_context), 80), ''),
    jsonb_build_object('screen', 'contacts'));
  return v_id;
end $$;

create or replace function public.answer_contact(p_id bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c contact_requests; me profiles;
begin
  select * into c from contact_requests where id = p_id;
  if c.id is null or c.to_id <> auth.uid() or c.status <> 'pending' then raise exception 'İstək tapılmadı'; end if;
  select * into me from profiles where id = auth.uid();
  update contact_requests set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now() where id = p_id;
  if p_accept then
    perform public.notify_users(array[c.from_id], 'Əlaqə istəyi qəbul olundu ✅', me.full_name || ' nömrəsini sizinlə paylaşdı',
      jsonb_build_object('screen', 'contacts'));
  end if;
end $$;

create or replace function public.my_contacts() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'incoming', (select coalesce(json_agg(json_build_object('id', c.id, 'name', p.full_name, 'avatar', p.avatar_url,
                   'context', c.context, 'at', c.created_at, 'building', b.name) order by c.created_at desc), '[]'::json)
                   from contact_requests c join profiles p on p.id = c.from_id left join buildings b on b.id = p.building_id
                  where c.to_id = auth.uid() and c.status = 'pending'),
    'outgoing', (select coalesce(json_agg(json_build_object('id', c.id, 'name', p.full_name, 'status', c.status,
                   'context', c.context, 'at', c.created_at) order by c.created_at desc), '[]'::json)
                   from contact_requests c join profiles p on p.id = c.to_id
                  where c.from_id = auth.uid() and c.status <> 'accepted'),
    'contacts', (select coalesce(json_agg(json_build_object('id', c.id, 'user_id', p.id, 'name', p.full_name, 'avatar', p.avatar_url,
                   'phone', p.phone, 'building', b.name, 'apartment', case when p.hide_address then null else p.apartment end,
                   'context', c.context, 'at', c.decided_at) order by c.decided_at desc), '[]'::json)
                   from contact_requests c
                   join profiles p on p.id = case when c.from_id = auth.uid() then c.to_id else c.from_id end
                   left join buildings b on b.id = p.building_id
                  where (c.from_id = auth.uid() or c.to_id = auth.uid()) and c.status = 'accepted'));
$$;

-- ---------------------------------------------------------------------
-- 11. Şəkillər: istifadə olunmayan faylları tapmaq (admin), öz faylını silmək
-- ---------------------------------------------------------------------
drop policy if exists "uploads_delete_own" on storage.objects;
create policy "uploads_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text);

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
    and position(o.name in coalesce(refs, '')) = 0;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 12. Komplekslər: admin gələcəkdə yeni MİDA kompleksi əlavə edə bilsin
-- ---------------------------------------------------------------------
alter table complexes add column if not exists description text;
alter table complexes add column if not exists color text not null default '#0D5C63';

-- ---------------------------------------------------------------------
-- 13. Admin statistikası: partnyorlar
-- ---------------------------------------------------------------------
create or replace function public.admin_partner_overview() returns json
language plpgsql security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select json_build_object(
    'pending', (select count(*) from partner_applications where status = 'pending'),
    'partners', (select count(*) from places where is_partner),
    'scans30', (select count(*) from card_scans where kind = 'partner' and created_at > now() - interval '30 days'),
    'bonus30', (select coalesce(sum(points), 0) from card_scans where kind = 'partner' and created_at > now() - interval '30 days'),
    'redeemed30', (select coalesce(sum(bonus_used), 0) from card_scans where kind = 'partner' and created_at > now() - interval '30 days'),
    'top', (select coalesce(json_agg(t), '[]'::json) from (
              select p.id, p.name, count(c.id) scans, coalesce(sum(c.amount), 0) sales
                from places p left join card_scans c on c.place_id = p.id and c.kind = 'partner' and c.created_at > now() - interval '30 days'
               where p.is_partner group by p.id order by count(c.id) desc limit 10) t)
  ) into r;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 14. Oxuma icazələri (yeni cədvəllər)
-- ---------------------------------------------------------------------
alter table partner_packages enable row level security;
drop policy if exists pp_read on partner_packages;
create policy pp_read on partner_packages for select using (true);
drop policy if exists pp_admin on partner_packages;
create policy pp_admin on partner_packages for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists pe_admin on place_events;
create policy pe_admin on place_events for select using (public.is_admin());

grant execute on function public.log_place_event(int, text), public.apply_partner(int, text, text, text, text, text, double precision, double precision, text, int, text, numeric),
  public.admin_decide_partner(bigint, boolean, text, int), public.set_redeem(int), public.partner_stats(int, int), public.partner_push(int, text, text, int),
  public.rate_customer(bigint, int, text), public.customer_rating(uuid), public.ask_building(text), public.answer_building(bigint, boolean, text),
  public.building_answers_list(bigint), public.ask_contact(uuid, text), public.answer_contact(bigint, boolean), public.my_contacts(),
  public.admin_unused_files(), public.admin_partner_overview(), public.admin_broadcast(text, int, int, int, text, text, text, text)
  to authenticated;
