-- 0081: partnyorlar — sadə panel, kassada QR (tərs QR), həftəlik nəticə, xatırlatmalar, flash təklif şəkli, məkan reytinqi
-- Yalnız yeni cədvəl/sütun/funksiya/cron. Mövcud sakin/partnyor sətirləri dəyişdirilmir
-- (yeni sütunlar default dəyərlə doldurulur: places.till_code — hər obyektə təsadüfi kassa kodu).

-- ───────────── sütunlar ─────────────
alter table partner_packages add column if not exists duration_months int not null default 1;
alter table places add column if not exists till_code text not null default substr(md5(gen_random_uuid()::text), 1, 10);
alter table places add column if not exists flash_photo text;
alter table places add column if not exists flash_pct numeric;
alter table partner_applications add column if not exists admin_reminded_at timestamptz;

-- obyekt silinəndə partnyorluq tarixçəsi itməsin (əvvəl cascade ilə silinirdi)
do $$ begin
  alter table partner_history drop constraint if exists partner_history_place_id_fkey;
  alter table partner_history add constraint partner_history_place_id_fkey foreign key (place_id) references places(id) on delete set null;
end $$;

-- ───────────── kassada QR: sakin oxudur, partnyor bir toxunuşla təsdiqləyir ─────────────
create table if not exists till_claims (
  id bigint generated always as identity primary key,
  place_id int not null references places(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  amount numeric,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'expired')),
  result jsonb,
  decided_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists till_claims_place_idx on till_claims(place_id, status, created_at desc);
create index if not exists till_claims_user_idx on till_claims(user_id, created_at desc);
alter table till_claims enable row level security;   -- yalnız funksiyalar vasitəsilə

-- QR oxunanda sakinə obyekt haqqında qısa məlumat
create or replace function public.till_info(p_place int, p_code text)
returns json language plpgsql stable security definer set search_path = public as $$
declare pl places;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  select * into pl from places where id = p_place;
  if pl.id is null or pl.till_code is distinct from trim(coalesce(p_code, '')) then raise exception 'QR kod tanınmadı'; end if;
  return json_build_object('id', pl.id, 'name', pl.name, 'is_partner', pl.is_partner and coalesce(pl.partner_status, 'active') = 'active',
    'card_on', pl.card_on, 'discount_percent', pl.discount_percent, 'discount_text', pl.discount_text, 'bonus_per_azn', pl.bonus_per_azn,
    'resident_ok', public.resident_ok(auth.uid()), 'mine', public.can_work_place(pl.id) and not public.is_admin(),
    'pending', (select id from till_claims where place_id = pl.id and user_id = auth.uid() and status = 'pending'
                  and created_at > now() - interval '30 minutes' order by id desc limit 1));
end $$;

create or replace function public.till_claim(p_place int, p_code text, p_amount numeric)
returns bigint language plpgsql security definer set search_path = public as $$
declare pl places; me profiles; v_id bigint; v_amt numeric := round(coalesce(p_amount, 0), 2); v_staff uuid[];
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Giriş edin'; end if;
  select * into pl from places where id = p_place;
  if pl.id is null or pl.till_code is distinct from trim(coalesce(p_code, '')) then raise exception 'QR kod tanınmadı'; end if;
  if not pl.is_partner or coalesce(pl.partner_status, 'active') <> 'active' then raise exception 'Bu obyekt hələ İcma partnyoru deyil'; end if;
  if not pl.card_on then raise exception 'Bu partnyorda sakin kartı hazırda bağlıdır'; end if;
  if not public.resident_ok(me.id) then
    raise exception 'Hesabınız hələ təsdiqlənməyib — admin ünvanınızı yoxlayandan sonra endirimdən istifadə edə bilərsiniz';
  end if;
  if pl.owner_id = me.id or exists (select 1 from place_staff where place_id = pl.id and user_id = me.id) then
    raise exception 'Öz obyektinizdə endirim ala bilməzsiniz';
  end if;
  if v_amt < 0 or v_amt > 100000 then raise exception 'Məbləğ düzgün deyil'; end if;
  update till_claims set status = 'expired', decided_at = now()
   where user_id = me.id and status = 'pending' and created_at < now() - interval '30 minutes';
  if exists (select 1 from till_claims where user_id = me.id and place_id = pl.id and status = 'pending') then
    raise exception 'Bu obyektdə təsdiq gözləyən sorğunuz var — kassirdən təsdiqləməsini xahiş edin';
  end if;
  if (select count(*) from till_claims where user_id = me.id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Çox sorğu göndərdiniz, bir az sonra yenidən cəhd edin';
  end if;
  insert into till_claims(place_id, user_id, amount) values (pl.id, me.id, nullif(v_amt, 0)) returning id into v_id;
  select array_agg(user_id) into v_staff from place_staff where place_id = pl.id;
  perform public.notify_users(array_remove(array[pl.owner_id] || coalesce(v_staff, '{}'::uuid[]), null),
    'Sakin endirim aldı 🎁',
    split_part(coalesce(me.full_name, ''), ' ', 1) || case when v_amt > 0 then ' · ' || v_amt || ' ₼' else '' end || ' — bir toxunuşla təsdiqləyin',
    jsonb_build_object('screen', 'partner', 'id', pl.id, 'cat', 'system', 'till', v_id));
  return v_id;
end $$;

-- sakin öz sorğusunun vəziyyətini izləyir
create or replace function public.till_status(p_id bigint)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', c.id, 'status', case when c.status = 'pending' and c.created_at < now() - interval '30 minutes' then 'expired' else c.status end,
                           'result', c.result, 'place', p.name, 'amount', c.amount)
    from till_claims c join places p on p.id = c.place_id where c.id = p_id and c.user_id = auth.uid();
$$;

-- partnyor: gözləyən sorğular
create or replace function public.till_pending(p_place int)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_work_place(p_place) then raise exception 'İcazə yoxdur'; end if;
  return (select coalesce(json_agg(json_build_object('id', c.id, 'amount', c.amount, 'at', c.created_at,
            'name', split_part(pr.full_name, ' ', 1), 'building', b.name, 'avatar', pr.avatar_url) order by c.id desc), '[]'::json)
            from till_claims c join profiles pr on pr.id = c.user_id left join buildings b on b.id = pr.building_id
           where c.place_id = p_place and c.status = 'pending' and c.created_at > now() - interval '30 minutes');
end $$;

-- partnyor təsdiqləyir: endirim/bonus sakin kartı oxutmadakı kimi hesablanır və yazılır
create or replace function public.till_decide(p_id bigint, p_ok boolean)
returns json language plpgsql security definer set search_path = public as $$
declare c till_claims; pl places; u profiles; v_amt numeric; v_disc numeric := 0; v_rest numeric := 0;
        v_use int := 0; v_use_azn numeric := 0; v_paid numeric := 0; v_earn int := 0; v_msg text; v_res jsonb;
begin
  select * into c from till_claims where id = p_id for update;
  if c.id is null or not public.can_work_place(c.place_id) then raise exception 'İcazə yoxdur'; end if;
  if c.status <> 'pending' then raise exception 'Bu sorğu artıq bağlanıb'; end if;
  if c.created_at < now() - interval '30 minutes' then
    update till_claims set status = 'expired', decided_at = now() where id = c.id;
    raise exception 'Sorğunun vaxtı keçib (30 dəqiqə). Sakindən yenidən oxutmasını xahiş edin';
  end if;
  if not p_ok then
    update till_claims set status = 'rejected', decided_at = now(), decided_by = auth.uid() where id = c.id;
    perform public.notify_users(array[c.user_id], (select name from places where id = c.place_id),
      'Kassada endirim sorğunuz təsdiqlənmədi', '{"screen":"points"}');
    return json_build_object('ok', false);
  end if;
  select * into pl from places where id = c.place_id;
  select * into u from profiles where id = c.user_id;
  if not pl.is_partner then raise exception 'Bu obyekt hələ İcma partnyoru deyil'; end if;
  if not public.resident_ok(u.id) then raise exception 'Bu sakinin hesabı hələ təsdiqlənməyib — kart aktiv deyil'; end if;
  v_amt := coalesce(c.amount, 0);
  if v_amt > 0 then
    v_disc := round(v_amt * coalesce(pl.discount_percent, 0) / 100, 2);
    v_rest := v_amt - v_disc;
    if pl.bonus_accept and u.redeem_until > now() and u.redeem_points > 0 and u.points > 0 then
      v_use := floor(least(v_rest * pl.bonus_max_pct / 100, least(u.redeem_points, u.points) * pl.bonus_rate) / pl.bonus_rate);
      v_use_azn := round(v_use * pl.bonus_rate, 2);
    end if;
    v_paid := v_rest - v_use_azn;
    v_earn := least(1000, floor(v_paid * coalesce(pl.bonus_per_azn, 0)))::int;
  elsif not exists (select 1 from card_scans where kind = 'partner' and user_id = u.id and place_id = pl.id
                      and created_at > now() - interval '12 hours') then
    v_earn := 2;   -- məbləğsiz ziyarət bonusu (kart oxutmadakı kimi)
  end if;
  if v_use > 0 then perform public.give_points(u.id, -v_use, pl.name || ' — bonusla ödəniş', 'place:' || pl.id); end if;
  if v_earn > 0 then perform public.give_points(u.id, v_earn, pl.name || ' — alış bonusu', 'place:' || pl.id); end if;
  perform public.sys_on();
  update profiles set redeem_points = 0, redeem_until = null where id = u.id and v_use > 0;
  insert into card_scans(kind, scanner_id, user_id, place_id, amount, discount, bonus_used, bonus_azn, paid, points, note)
    values ('partner', auth.uid(), u.id, pl.id, nullif(v_amt, 0), v_disc, v_use, v_use_azn, case when v_amt > 0 then v_paid end, v_earn, 'kassa QR');
  v_res := jsonb_build_object('ok', true, 'name', u.full_name, 'building', (select name from buildings where id = u.building_id),
    'amount', v_amt, 'discount', v_disc, 'discount_percent', pl.discount_percent, 'bonus_used', v_use, 'bonus_azn', v_use_azn,
    'to_pay', v_paid, 'earned', v_earn, 'offer', pl.discount_text);
  update till_claims set status = 'confirmed', decided_at = now(), decided_by = auth.uid(), result = v_res where id = c.id;
  v_msg := case when v_amt > 0 then
             'Hesab ' || v_amt || ' ₼' || case when v_disc > 0 then ' · endirim ' || v_disc || ' ₼' else '' end ||
             case when v_use > 0 then ' · ' || v_use || ' bonus (' || v_use_azn || ' ₼)' else '' end || ' · ödəniləcək ' || v_paid || ' ₼'
           else coalesce(pl.discount_text, 'Sakin kartınız istifadə olundu') end ||
           case when v_earn > 0 then ' · +' || v_earn || ' bonus' else '' end;
  perform public.notify_users(array[u.id], pl.name || ' 🎁', v_msg, '{"screen":"points"}');
  return v_res::json;
end $$;

-- QR sızsa — yeni kod (köhnə çap olunmuş QR işləməz)
create or replace function public.till_new_code(p_place int)
returns text language plpgsql security definer set search_path = public as $$
declare v text := substr(md5(gen_random_uuid()::text), 1, 10);
begin
  if not exists (select 1 from places where id = p_place and owner_id = auth.uid()) and not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  perform public.sys_on();
  update places set till_code = v where id = p_place;
  return v;
end $$;

-- ───────────── 📷 Təklif çək: şəkil + böyük faiz + bu gün / bu həftə ─────────────
create or replace function public.partner_flash(p_place int, p_text text, p_pct numeric, p_photo text, p_days int)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare pl places; v_until timestamptz; v_text text; v_pct numeric := nullif(round(greatest(0, least(90, coalesce(p_pct, 0)))), 0);
begin
  select * into pl from places where id = p_place;
  if pl.id is null or not public.can_work_place(pl.id) then raise exception 'İcazə yoxdur'; end if;
  perform public.sys_on();
  if coalesce(p_days, 0) < 0 then
    update places set flash_text = null, flash_until = null, flash_photo = null, flash_pct = null where id = pl.id;
    return null;
  end if;
  if not pl.is_partner or coalesce(pl.partner_status, 'active') <> 'active' then raise exception 'Təklif yalnız aktiv partnyorlar üçündür'; end if;
  v_until := case when coalesce(p_days, 0) = 0
               then (date_trunc('day', now() at time zone 'Asia/Baku') + interval '1 day' - interval '1 minute') at time zone 'Asia/Baku'
               else now() + make_interval(days => least(7, p_days)) end;
  v_text := nullif(left(trim(coalesce(p_text, '')), 120), '');
  if v_text is null and v_pct is null then raise exception 'Endirim faizini seçin və ya təklifi yazın'; end if;
  v_text := coalesce(v_text, case when coalesce(p_days, 0) = 0 then 'Bu gün ' else 'Bu həftə ' end || v_pct || '% endirim');
  update places set flash_text = v_text, flash_until = v_until, flash_photo = nullif(trim(coalesce(p_photo, '')), ''), flash_pct = v_pct
   where id = pl.id;
  return v_until;
end $$;

-- ───────────── partnyor kabineti: həftə / ay rəqəmləri ─────────────
create or replace function public.partner_week(p_place int)
returns json language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not public.can_work_place(p_place) then raise exception 'İcazə yoxdur'; end if;
  select json_object_agg(k, x) into v from (
    select k, json_build_object(
      'views',  (select count(distinct user_id) from place_events where place_id = p_place and kind = 'view' and created_at >= now() - d),
      'calls',  (select count(*) from place_events where place_id = p_place and kind in ('call', 'whatsapp') and created_at >= now() - d),
      'routes', (select count(*) from place_events where place_id = p_place and kind = 'route' and created_at >= now() - d),
      'scans',  (select count(*) from card_scans where kind = 'partner' and place_id = p_place and created_at >= now() - d),
      'served', (select count(distinct user_id) from card_scans where kind = 'partner' and place_id = p_place and created_at >= now() - d)
    ) x from (values ('week', interval '7 days'), ('month', interval '30 days')) t(k, d)) z;
  return v;
end $$;

-- ───────────── həftəlik nəticə kartı (bazar ertəsi push) ─────────────
-- p_dry = true: heç kimə göndərmir, yalnız kimə nə gedəcəyini qaytarır (test üçün)
create or replace function public.partner_weekly_tick(p_dry boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare r record; v_body text; v_out jsonb := '[]'::jsonb;
begin
  if not p_dry and not public.auto_on('partner_weekly') then return json_build_object('off', true); end if;  -- admin Avtomatlaşdırmada açana qədər sönülü
  for r in
    select p.id, p.name, p.owner_id,
           (select count(distinct user_id) from place_events e where e.place_id = p.id and e.kind = 'view' and e.created_at >= now() - interval '7 days') v,
           (select count(*) from place_events e where e.place_id = p.id and e.kind = 'route' and e.created_at >= now() - interval '7 days') ro,
           (select count(*) from place_events e where e.place_id = p.id and e.kind in ('call', 'whatsapp') and e.created_at >= now() - interval '7 days') ca,
           (select count(*) from card_scans c where c.kind = 'partner' and c.place_id = p.id and c.created_at >= now() - interval '7 days') sc
      from places p join profiles o on o.id = p.owner_id
     where p.is_partner and coalesce(p.partner_status, 'active') = 'active' and o.status = 'active' and not coalesce(o.is_demo, false)
  loop
    if r.v + r.ro + r.ca + r.sc = 0 then continue; end if;
    v_body := 'Bu həftə səhifənizə ' || r.v || ' sakin baxdı'
           || case when r.ro > 0 then ', ' || r.ro || ' nəfər yol soruşdu' else '' end
           || case when r.ca > 0 then ', ' || r.ca || ' nəfər zəng etdi' else '' end
           || case when r.sc > 0 then ', ' || r.sc || ' kart oxundu' else '' end;
    v_out := v_out || jsonb_build_object('place', r.id, 'owner', r.owner_id, 'body', v_body);
    if not coalesce(p_dry, false) then
      perform public.notify_users(array[r.owner_id], '📊 ' || r.name || ' — həftənin nəticəsi', v_body,
        jsonb_build_object('screen', 'partner', 'id', r.id, 'cat', 'system'));
    end if;
  end loop;
  return v_out::json;
end $$;

-- ───────────── gündəlik: partnyorluq bitməyə 7 gün qalıb + 48 saat baxılmamış müraciətlər ─────────────
create or replace function public.partner_daily_tick(p_dry boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare r record; v_out jsonb := '[]'::jsonb; v_n int; v_names text; v_until timestamptz;
begin
  if not p_dry and not public.auto_on('partner_remind') then return json_build_object('off', true); end if;  -- admin Avtomatlaşdırmada açana qədər sönülü
  for r in
    select p.id, p.name, p.owner_id, k.name kname,
           least(coalesce(p.partner_until, 'infinity'::timestamptz), coalesce(p.package_until, 'infinity'::timestamptz)) u, p.pkg_reminded_at
      from places p join profiles o on o.id = p.owner_id left join partner_packages k on k.id = p.package_id
     where p.is_partner and coalesce(p.partner_status, 'active') = 'active' and o.status = 'active' and not coalesce(o.is_demo, false)
  loop
    v_until := r.u;
    if v_until = 'infinity'::timestamptz or v_until < now() or v_until > now() + interval '7 days' then continue; end if;
    if r.pkg_reminded_at is not null and r.pkg_reminded_at >= v_until - interval '8 days' then continue; end if;
    v_out := v_out || jsonb_build_object('kind', 'expiry', 'place', r.id, 'owner', r.owner_id, 'until', v_until);
    if not coalesce(p_dry, false) then
      perform public.notify_users(array[r.owner_id],
        '⏳ Partnyorluğunuz ' || to_char(v_until at time zone 'Asia/Baku', 'DD.MM') || ' bitir',
        r.name || coalesce(' · ' || r.kname || ' paketi', '') || ' — uzatmaq üçün paneldə «Paket» bölməsinə keçin və ya adminə yazın',
        jsonb_build_object('screen', 'partner', 'id', r.id, 'cat', 'system'));
      perform public.notify_admins('⏳ Partnyorluq bitir: ' || r.name, to_char(v_until at time zone 'Asia/Baku', 'DD.MM'),
        jsonb_build_object('screen', 'admin_partners'));
      perform public.sys_on();
      update places set pkg_reminded_at = now() where id = r.id;
    end if;
  end loop;

  select count(*), string_agg(coalesce(a.name, pl.name, '#' || a.id), ', ') into v_n, v_names
    from partner_applications a left join places pl on pl.id = a.place_id
   where a.status in ('pending', 'reviewing') and a.created_at < now() - interval '48 hours' and a.admin_reminded_at is null;
  if v_n > 0 then
    v_out := v_out || jsonb_build_object('kind', 'apps48', 'n', v_n, 'names', v_names);
    if not coalesce(p_dry, false) then
      perform public.notify_admins('⏰ ' || v_n || ' partnyorluq müraciəti 48 saatdır gözləyir', left(v_names, 200),
        jsonb_build_object('screen', 'admin_partners'));
      update partner_applications set admin_reminded_at = now()
       where status in ('pending', 'reviewing') and created_at < now() - interval '48 hours' and admin_reminded_at is null;
    end if;
  end if;
  return v_out::json;
end $$;

-- köhnə 3 günlük xatırlatma yenisinə yönəlir (cron-dan çıxarılır, funksiya uyğunluq üçün qalır)
create or replace function public.partner_package_remind()
returns int language plpgsql security definer set search_path = public as $$
begin
  return coalesce(json_array_length(public.partner_daily_tick(false)), 0);
end $$;

revoke execute on function public.partner_weekly_tick(boolean) from public, anon, authenticated;
revoke execute on function public.partner_daily_tick(boolean) from public, anon, authenticated;
revoke execute on function public.partner_package_remind() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('mida_pkg_remind');
exception when others then raise notice 'cron.unschedule: %', sqlerrm; end $$;
do $$ begin
  perform cron.schedule('mida_partner_daily', '7 5 * * *', 'select public.partner_daily_tick()');
  perform cron.schedule('mida_partner_weekly', '0 6 * * 1', 'select public.partner_weekly_tick()');   -- bazar ertəsi 10:00 Bakı
exception when others then raise notice 'cron.schedule: %', sqlerrm; end $$;

-- ───────────── məkan reytinqi: yalnız təsdiqlənmiş sakin, hər məkana bir rəy (dəyişmək olar) ─────────────
create or replace function public.review_place(p_place int, p_stars int, p_body text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v places;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  if p_stars not between 1 and 5 then raise exception 'Ulduz seçin'; end if;
  select * into v from places where id = p_place and is_active;
  if v.id is null then raise exception 'Obyekt tapılmadı'; end if;
  if not public.resident_ok(auth.uid()) then
    raise exception 'Qiymət vermək üçün hesabınız təsdiqlənməlidir (admin ünvanınızı yoxlayır)';
  end if;
  if v.owner_id = auth.uid() or exists (select 1 from place_staff where place_id = p_place and user_id = auth.uid()) then
    raise exception 'Öz obyektinizə qiymət verə bilməzsiniz';
  end if;
  insert into place_reviews(place_id, user_id, stars, body) values (p_place, auth.uid(), p_stars, nullif(left(trim(coalesce(p_body, '')), 160), ''))
    on conflict (place_id, user_id) do update set stars = excluded.stars, body = excluded.body, created_at = now();
  if v.owner_id is not null then
    perform public.notify_users(array[v.owner_id], '⭐ Yeni rəy: ' || p_stars || '/5', coalesce(left(trim(p_body), 100), v.name),
      jsonb_build_object('screen', 'place', 'id', v.id, 'cat', 'system'));
  end if;
end $$;

create or replace function public.place_reviews_list(p_place int)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'avg', (select rating_avg from places where id = p_place), 'count', (select rating_count from places where id = p_place),
    'can_review', auth.uid() is not null and public.resident_ok(auth.uid())
                  and not exists (select 1 from places where id = p_place and owner_id = auth.uid())
                  and not exists (select 1 from place_staff where place_id = p_place and user_id = auth.uid()),
    'resident_ok', auth.uid() is not null and public.resident_ok(auth.uid()),
    'mine', (select json_build_object('stars', stars, 'body', body) from place_reviews where place_id = p_place and user_id = auth.uid()),
    'items', (select coalesce(json_agg(json_build_object('id', r.id, 'stars', r.stars, 'body', r.body, 'reply', r.reply, 'at', r.created_at,
                     'user_id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'title', p.title) order by r.created_at desc), '[]'::json)
                from place_reviews r join profiles p on p.id = r.user_id where r.place_id = p_place));
$$;

-- ───────────── obyekt silinəndə iz qalsın ─────────────
create or replace function public.place_delete_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.owner_id is not null or old.is_partner or exists (select 1 from partner_applications where place_id = old.id) then
    insert into partner_history(place_id, app_id, action, note, admin_id)
      values (null, (select max(id) from partner_applications where place_id = old.id), 'deleted', old.name, auth.uid());
    if auth.uid() is not null then
      perform public.log_admin('place_delete', old.id::text, jsonb_build_object('name', old.name, 'owner', old.owner_id));
    end if;
  end if;
  return old;
end $$;
drop trigger if exists place_delete_log on places;
create trigger place_delete_log before delete on places for each row execute function public.place_delete_log();

grant execute on function public.till_info(int, text), public.till_claim(int, text, numeric), public.till_status(bigint),
  public.till_pending(int), public.till_decide(bigint, boolean), public.till_new_code(int),
  public.partner_flash(int, text, numeric, text, int), public.partner_week(int),
  public.review_place(int, int, text), public.place_reviews_list(int) to authenticated;
revoke execute on function public.till_info(int, text), public.till_claim(int, text, numeric), public.till_status(bigint),
  public.till_pending(int), public.till_decide(bigint, boolean), public.till_new_code(int),
  public.partner_flash(int, text, numeric, text, int), public.partner_week(int) from public, anon;
