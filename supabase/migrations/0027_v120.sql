-- 0027 · v1.20: onlayn sifariş (menyu / sərbəst mətn / səs), kuryer linki, anti-fırıldaq,
-- modul açarları (admin), partnyor açarları və xidmət səhifəsi, statistika, widget

-- ── Modul açarları (admin) ───────────────────────────────────────────────
insert into app_settings(key, value) values ('modules', '{"orders": true, "delivery": true, "voice": true}')
  on conflict (key) do nothing;

create or replace function public.modules_cfg() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(trim(value), '')::jsonb from app_settings where key = 'modules'), '{}'::jsonb);
$$;

create or replace function public.modules() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'orders', coalesce((public.modules_cfg() ->> 'orders')::boolean, true),
    'delivery', coalesce((public.modules_cfg() ->> 'delivery')::boolean, true),
    'voice', coalesce((public.modules_cfg() ->> 'voice')::boolean, true));
$$;
grant execute on function public.modules() to anon, authenticated;

create or replace function public.admin_modules_set(p jsonb) returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  insert into app_settings(key, value) values ('modules', (public.modules_cfg() || p)::text)
    on conflict (key) do update set value = excluded.value;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'modules', null, p);
  return public.modules();
end $$;
grant execute on function public.admin_modules_set(jsonb) to authenticated;

-- ── Partnyor: rejim, açarlar, çatdırılma, xidmətlər ──────────────────────
alter table places add column if not exists order_mode text not null default 'none';
alter table places drop constraint if exists places_order_mode_check;
alter table places add constraint places_order_mode_check check (order_mode in ('none', 'sell', 'service', 'both'));
alter table places add column if not exists orders_on boolean not null default false;
alter table places add column if not exists orders_admin_off boolean not null default false;
alter table places add column if not exists orders_admin_note text;
alter table places add column if not exists voice_on boolean not null default true;
alter table places add column if not exists apply_on boolean not null default true;
alter table places add column if not exists min_order numeric(10,2);
alter table places add column if not exists delivery_fee numeric(10,2) not null default 0;
alter table places add column if not exists free_from numeric(10,2);
alter table places add column if not exists prep_min int not null default 30;
alter table places add column if not exists pause_until timestamptz;
alter table places add column if not exists services jsonb not null default '[]'::jsonb;

-- admin açarını yalnız admin dəyişir
create or replace function public.guard_place_orders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and not public.is_sys() then
    new.orders_admin_off := old.orders_admin_off; new.orders_admin_note := old.orders_admin_note;
  end if;
  new.delivery_fee := greatest(0, least(50, coalesce(new.delivery_fee, 0)));
  new.prep_min := greatest(5, least(240, coalesce(new.prep_min, 30)));
  if jsonb_typeof(new.services) <> 'array' then new.services := '[]'::jsonb; end if;
  return new;
end $$;
drop trigger if exists guard_place_orders on places;
create trigger guard_place_orders before update on places for each row execute function public.guard_place_orders();

alter table partner_packages add column if not exists order_limit int;
update partner_packages set order_limit = 50 where sort_order = (select min(sort_order) from partner_packages) and order_limit is null;

-- ── Menyu və kuryerlər ───────────────────────────────────────────────────
create table if not exists menu_items (
  id bigserial primary key,
  place_id int not null references places(id) on delete cascade,
  name text not null,
  price numeric(10,2) not null check (price >= 0),
  note text,
  photo text,
  category text,
  is_active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists menu_items_place on menu_items(place_id, sort);
alter table menu_items enable row level security;
drop policy if exists mi_read on menu_items;
create policy mi_read on menu_items for select using (true);
drop policy if exists mi_write on menu_items;
create policy mi_write on menu_items for all
  using (public.is_admin() or exists (select 1 from places p where p.id = place_id and p.owner_id = auth.uid()))
  with check (public.is_admin() or exists (select 1 from places p where p.id = place_id and p.owner_id = auth.uid()));
grant select on menu_items to anon, authenticated;
grant insert, update, delete on menu_items to authenticated;
grant usage, select on sequence menu_items_id_seq to authenticated;

create table if not exists couriers (
  id bigserial primary key,
  place_id int not null references places(id) on delete cascade,
  name text not null,
  phone text not null,
  created_at timestamptz not null default now()
);
alter table couriers enable row level security;
drop policy if exists cr_owner on couriers;
create policy cr_owner on couriers for all
  using (public.is_admin() or exists (select 1 from places p where p.id = place_id and p.owner_id = auth.uid()))
  with check (public.is_admin() or exists (select 1 from places p where p.id = place_id and p.owner_id = auth.uid()));
grant select, insert, update, delete on couriers to authenticated;
grant usage, select on sequence couriers_id_seq to authenticated;

-- ── Sifarişlər ───────────────────────────────────────────────────────────
create table if not exists orders (
  id bigserial primary key,
  place_id int not null references places(id) on delete cascade,
  customer_id uuid not null references profiles(id) on delete cascade,
  building_id int,
  area_id int,
  addr_note text,
  call_ok boolean not null default true,
  items jsonb not null default '[]'::jsonb,
  free_text text,
  voice_url text,
  voice_heard_at timestamptz,
  subtotal numeric(10,2) not null default 0,
  delivery_fee numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  status text not null default 'new',
  pending jsonb,
  eta_min int,
  eta_at timestamptz,
  code text not null default lpad((floor(random() * 10000))::int::text, 4, '0'),
  code_tries int not null default 0,
  courier_token text not null default replace(replace(encode(gen_random_bytes(9), 'base64'), '/', '_'), '+', '-'),
  courier_name text,
  courier_phone text,
  cancel_reason text,
  cancelled_by text,
  rating int,
  rating_note text,
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  on_way_at timestamptz,
  arrived_at timestamptz,
  delivered_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint orders_status_check check (status in ('new', 'confirm', 'accepted', 'on_way', 'arrived', 'delivered', 'cancelled', 'rejected'))
);
create unique index if not exists orders_token on orders(courier_token);
create index if not exists orders_place on orders(place_id, created_at desc);
create index if not exists orders_customer on orders(customer_id, created_at desc);
alter table orders enable row level security;
drop policy if exists ord_read on orders;
create policy ord_read on orders for select using (
  customer_id = auth.uid() or public.is_admin()
  or exists (select 1 from places p where p.id = place_id and p.owner_id = auth.uid()));
grant select on orders to authenticated;

create or replace function public.order_active_status() returns text[]
language sql immutable as $$ select array['new', 'confirm', 'accepted', 'on_way', 'arrived'] $$;

-- partnyor sifariş qəbul edirmi
create or replace function public.place_orders_open(p_place int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((public.modules() ->> 'orders')::boolean, true)
     and exists (select 1 from places p
                  where p.id = p_place and p.is_active and p.is_partner and p.owner_id is not null
                    and p.order_mode in ('sell', 'both') and p.orders_on and not p.orders_admin_off
                    and (p.partner_until is null or p.partner_until > now())
                    and (p.pause_until is null or p.pause_until < now()));
$$;
grant execute on function public.place_orders_open(int) to anon, authenticated;

-- sifariş qəbul edən partnyorlar (Sifariş bölməsi)
create or replace function public.order_places() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.open desc, x.orders desc, x.name), '[]'::json) from (
    select p.id, p.name, p.category, p.image_url, p.photos, p.prep_min, p.delivery_fee, p.min_order, p.free_from,
           p.rating_avg, p.rating_count, p.discount_text, p.flash_text, p.flash_until, p.voice_on,
           public.place_orders_open(p.id) as open,
           (p.pause_until is not null and p.pause_until > now()) as paused,
           (select count(*) from menu_items m where m.place_id = p.id and m.is_active) as menu_n,
           (select count(*) from orders o where o.place_id = p.id and o.status = 'delivered' and o.created_at > now() - interval '30 days') as orders
      from places p
     where p.is_active and p.is_partner and p.order_mode in ('sell', 'both') and p.orders_on and not p.orders_admin_off
       and (p.partner_until is null or p.partner_until > now())) x
   where coalesce((public.modules() ->> 'orders')::boolean, true);
$$;
grant execute on function public.order_places() to anon, authenticated;

-- müştəri etibarlılığı (partnyora göstərilir)
create or replace function public.customer_trust(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'delivered', (select count(*) from orders where customer_id = p_user and status = 'delivered'),
    'late_cancel', (select count(*) from orders where customer_id = p_user and status = 'cancelled' and cancelled_by = 'customer' and accepted_at is not null),
    'noshow', (select count(*) from orders where customer_id = p_user and cancelled_by = 'noshow' and created_at > now() - interval '60 days'),
    'verified', (select verified from profiles where id = p_user),
    'since', (select created_at from profiles where id = p_user));
$$;

create or replace function public.order_notify(o orders, p_to text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if p_to = 'partner' then
    select owner_id into v_owner from places where id = o.place_id;
    if v_owner is not null then
      perform public.notify_users(array[v_owner], p_title, p_body, jsonb_build_object('screen', 'partner_order', 'id', o.id, 'cat', 'system'));
    end if;
  else
    perform public.notify_users(array[o.customer_id], p_title, p_body, jsonb_build_object('screen', 'order', 'id', o.id, 'cat', 'system'));
  end if;
end $$;

create or replace function public.place_order(p_place int, p_items jsonb default '[]'::jsonb, p_text text default null,
  p_voice text default null, p_note text default null, p_call_ok boolean default true)
returns json language plpgsql security definer set search_path = public as $$
declare me profiles; pl places; v_items jsonb := '[]'::jsonb; v_sub numeric := 0; v_fee numeric := 0; it jsonb; mi menu_items;
        v_qty int; o orders; v_limit int; v_used int; v_text text := nullif(left(trim(coalesce(p_text, '')), 600), '');
        v_bname text;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Hesabınız aktiv deyil'; end if;
  if me.building_id is null then raise exception 'Sifariş üçün profildə binanızı seçin'; end if;
  select * into pl from places where id = p_place;
  if pl.id is null then raise exception 'Partnyor tapılmadı'; end if;
  if pl.owner_id = me.id then raise exception 'Öz məkanınıza sifariş verə bilməzsiniz'; end if;
  if not public.place_orders_open(p_place) then raise exception 'Bu partnyor hazırda sifariş qəbul etmir'; end if;
  if p_voice is not null and (not coalesce((public.modules() ->> 'voice')::boolean, true) or not pl.voice_on) then
    raise exception 'Səsli sifariş hazırda bağlıdır';
  end if;
  -- anti-fırıldaq: aktiv sifariş, saatlıq limit, gəlməmə cəzası, yeni hesab
  if (select count(*) from orders where customer_id = me.id and status = any(public.order_active_status())) >= 2 then
    raise exception 'Eyni anda ən çox 2 aktiv sifariş ola bilər';
  end if;
  if (select count(*) from orders where customer_id = me.id and created_at > now() - interval '1 hour') >= 4 then
    raise exception 'Çox tez-tez sifariş verirsiniz. Bir az sonra yenidən cəhd edin';
  end if;
  if (select count(*) from orders where customer_id = me.id and cancelled_by = 'noshow' and created_at > now() - interval '30 days') >= 3 then
    raise exception 'Son vaxtlar 3 sifarişi götürməmisiniz — sifariş 7 günlük dayandırılıb. Adminlə əlaqə saxlayın';
  end if;
  if me.created_at > now() - interval '24 hours'
     and exists (select 1 from orders where customer_id = me.id and status = any(public.order_active_status())) then
    raise exception 'Yeni hesabla ilk gün eyni anda 1 sifariş vermək olar';
  end if;
  -- paket limiti
  select order_limit into v_limit from partner_packages where id = pl.package_id;
  if v_limit is null and pl.package_id is null then v_limit := (select order_limit from partner_packages order by sort_order limit 1); end if;
  if v_limit is not null then
    select count(*) into v_used from orders where place_id = pl.id and created_at > date_trunc('month', now())
       and not (status = 'cancelled' and cancelled_by = 'customer' and accepted_at is null);
    if v_used >= v_limit then raise exception 'Bu partnyor bu ay onlayn sifariş limitinə çatıb. Zəng edə bilərsiniz'; end if;
  end if;
  -- qiymətlər yalnız serverdəki menyudan
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select * into mi from menu_items where id = (it ->> 'id')::bigint and place_id = pl.id and is_active;
    v_qty := greatest(1, least(50, coalesce((it ->> 'qty')::int, 1)));
    if mi.id is not null then
      v_items := v_items || jsonb_build_array(jsonb_build_object('id', mi.id, 'name', mi.name, 'price', mi.price, 'qty', v_qty));
      v_sub := v_sub + mi.price * v_qty;
    end if;
  end loop;
  if jsonb_array_length(v_items) = 0 and v_text is null and p_voice is null then
    raise exception 'Menyudan seçin, yazın və ya səs yazın';
  end if;
  if jsonb_array_length(v_items) > 0 and v_text is null and p_voice is null and pl.min_order is not null and v_sub < pl.min_order then
    raise exception 'Minimum sifariş % ₼', pl.min_order;
  end if;
  v_fee := case when coalesce((public.modules() ->> 'delivery')::boolean, true) is false then 0
                when pl.free_from is not null and v_sub >= pl.free_from then 0 else coalesce(pl.delivery_fee, 0) end;
  insert into orders(place_id, customer_id, building_id, area_id, addr_note, call_ok, items, free_text, voice_url, subtotal, delivery_fee, total)
    values (pl.id, me.id, me.building_id, me.area_id, nullif(left(trim(coalesce(p_note, '')), 200), ''), coalesce(p_call_ok, true),
            v_items, v_text, p_voice, v_sub, v_fee, v_sub + v_fee)
    returning * into o;
  select coalesce(nullif(name, ''), number) into v_bname from buildings where id = me.building_id;
  perform public.order_notify(o, 'partner', '🛍 Yeni sifariş · ' || coalesce('Bina ' || v_bname, 'MİDA'),
    case when p_voice is not null then '🎙 Səsli sifariş — dinləyin və karta çevirin'
         when jsonb_array_length(v_items) > 0 then (select string_agg((x ->> 'name') || ' ×' || (x ->> 'qty'), ', ') from jsonb_array_elements(v_items) x) || ' · ' || (v_sub + v_fee) || ' ₼'
         else left(v_text, 100) end);
  return json_build_object('id', o.id, 'code', o.code, 'total', o.total);
end $$;
grant execute on function public.place_order(int, jsonb, text, text, text, boolean) to authenticated;

-- partnyor əməliyyatları
create or replace function public.partner_order(p_id bigint, p_action text, p_eta int default null, p_items jsonb default null,
  p_total numeric default null, p_reason text default null, p_courier_name text default null, p_courier_phone text default null)
returns json language plpgsql security definer set search_path = public as $$
declare o orders; pl places; v_r text := nullif(trim(coalesce(p_reason, '')), ''); v_eta int := greatest(5, least(240, coalesce(p_eta, 30)));
        v_items jsonb := '[]'::jsonb; v_sub numeric := 0; it jsonb; v_fee numeric;
begin
  select * into o from orders where id = p_id for update;
  select * into pl from places where id = o.place_id;
  if o.id is null or (pl.owner_id is distinct from auth.uid() and not public.is_admin()) then raise exception 'İcazə yoxdur'; end if;
  if p_action = 'heard' then
    update orders set voice_heard_at = coalesce(voice_heard_at, now()), updated_at = now() where id = o.id;
  elsif p_action = 'accept' then
    if o.status <> 'new' then raise exception 'Sifariş artıq cavablandırılıb'; end if;
    if jsonb_array_length(o.items) = 0 then raise exception 'Əvvəl sifarişi karta çevirin (məhsul və qiymət)'; end if;
    update orders set status = 'accepted', eta_min = v_eta, eta_at = now() + make_interval(mins => v_eta), accepted_at = now(),
                      voice_heard_at = coalesce(voice_heard_at, case when voice_url is not null then now() end), updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '✅ Sifarişiniz qəbul olundu', pl.name || ' · təxminən ' || v_eta || ' dəqiqəyə');
  elsif p_action in ('card', 'price') then
    -- səs/mətn → kart, və ya qəbuldan sonra qiymət dəyişikliyi: müştəri təsdiqləməlidir (qiymət kilidi)
    if o.status not in ('new', 'confirm', 'accepted') then raise exception 'Bu mərhələdə dəyişmək olmaz'; end if;
    for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
      if coalesce(trim(it ->> 'name'), '') <> '' then
        v_items := v_items || jsonb_build_array(jsonb_build_object('id', (it ->> 'id')::bigint, 'name', left(trim(it ->> 'name'), 80),
                     'price', greatest(0, coalesce((it ->> 'price')::numeric, 0)), 'qty', greatest(1, least(50, coalesce((it ->> 'qty')::int, 1)))));
        v_sub := v_sub + greatest(0, coalesce((it ->> 'price')::numeric, 0)) * greatest(1, least(50, coalesce((it ->> 'qty')::int, 1)));
      end if;
    end loop;
    if jsonb_array_length(v_items) = 0 then raise exception 'Ən azı bir məhsul yazın'; end if;
    v_fee := case when pl.free_from is not null and v_sub >= pl.free_from then 0 else o.delivery_fee end;
    update orders set status = 'confirm', voice_heard_at = coalesce(voice_heard_at, case when voice_url is not null then now() end),
                      pending = jsonb_build_object('items', v_items, 'subtotal', v_sub, 'fee', v_fee, 'total', coalesce(p_total, v_sub + v_fee),
                                                   'eta', v_eta, 'reason', v_r, 'kind', p_action, 'prev', o.status), updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', case when p_action = 'card' then '🧾 Sifarişinizi təsdiqləyin' else '💬 Qiymət dəyişdi — təsdiqləyin' end,
      pl.name || ' · ' || coalesce(p_total, v_sub + v_fee) || ' ₼' || coalesce(' · ' || v_r, ''));
  elsif p_action = 'reject' then
    if o.status not in ('new', 'confirm') then raise exception 'Qəbul olunmuş sifarişi ləğv etmək üçün müştəri ilə danışın'; end if;
    update orders set status = 'rejected', cancel_reason = coalesce(v_r, 'Partnyor qəbul etmədi'), cancelled_by = 'partner', updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '❌ Sifariş qəbul olunmadı', pl.name || ' · ' || coalesce(v_r, 'Partnyor hazırda qəbul edə bilmir'));
  elsif p_action = 'on_way' then
    if o.status not in ('accepted', 'on_way') then raise exception 'Əvvəl sifarişi qəbul edin'; end if;
    update orders set status = 'on_way', on_way_at = coalesce(on_way_at, now()),
                      courier_name = coalesce(nullif(trim(coalesce(p_courier_name, '')), ''), courier_name),
                      courier_phone = coalesce(nullif(trim(coalesce(p_courier_phone, '')), ''), courier_phone), updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '🛵 Sifarişiniz yoldadır',
      coalesce('Kuryer: ' || o.courier_name || ' · ', '') || 'Təhvil kodu: ' || o.code);
  elsif p_action = 'arrived' then
    if o.status not in ('accepted', 'on_way') then raise exception 'Uyğun deyil'; end if;
    update orders set status = 'arrived', arrived_at = now(), updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '📍 Kuryer binanızın qarşısındadır', 'Təhvil kodu: ' || o.code);
  elsif p_action = 'deliver' then
    if o.status not in ('accepted', 'on_way', 'arrived') then raise exception 'Uyğun deyil'; end if;
    if o.code_tries >= 5 then raise exception 'Kod 5 dəfə səhv yazılıb — müştəri ilə danışın'; end if;
    if coalesce(trim(p_reason), '') <> o.code then
      -- xəta qaytarmırıq ki, cəhd sayı yadda qalsın
      update orders set code_tries = code_tries + 1 where id = o.id;
      return json_build_object('error', 'Kod səhvdir (' || (4 - o.code_tries) || ' cəhd qalıb)');
    end if;
    update orders set status = 'delivered', delivered_at = now(), pending = null, updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '🎉 Sifariş təhvil verildi', 'Nuş olsun! ' || pl.name || '-i qiymətləndirin');
  elsif p_action = 'noshow' then
    if o.status not in ('accepted', 'on_way', 'arrived') then raise exception 'Uyğun deyil'; end if;
    if o.status <> 'arrived' and coalesce(o.eta_at, now()) > now() then raise exception 'Kuryer çatmadan «götürmədi» qeyd etmək olmaz'; end if;
    update orders set status = 'cancelled', cancelled_by = 'noshow', cancel_reason = coalesce(v_r, 'Müştəri sifarişi götürmədi'), updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '⚠️ Sifariş götürülmədi', 'Partnyor sifarişin götürülmədiyini qeyd etdi. Səhvdirsə, adminə yazın.');
  else
    raise exception 'Naməlum əməliyyat';
  end if;
  return row_to_json(o);
end $$;
grant execute on function public.partner_order(bigint, text, int, jsonb, numeric, text, text, text) to authenticated;

-- müştəri əməliyyatları
create or replace function public.customer_order(p_id bigint, p_action text, p_reason text default null, p_rating int default null)
returns json language plpgsql security definer set search_path = public as $$
declare o orders; pl places; v_r text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into o from orders where id = p_id for update;
  if o.id is null or o.customer_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  select * into pl from places where id = o.place_id;
  if p_action = 'confirm' then
    if o.status <> 'confirm' or o.pending is null then raise exception 'Təsdiq gözləyən dəyişiklik yoxdur'; end if;
    update orders set items = o.pending -> 'items', subtotal = (o.pending ->> 'subtotal')::numeric, delivery_fee = (o.pending ->> 'fee')::numeric,
                      total = (o.pending ->> 'total')::numeric, status = case when o.pending ->> 'prev' in ('accepted') then 'accepted' else 'accepted' end,
                      eta_min = coalesce(eta_min, (o.pending ->> 'eta')::int),
                      eta_at = coalesce(eta_at, now() + make_interval(mins => coalesce((o.pending ->> 'eta')::int, 30))),
                      accepted_at = coalesce(accepted_at, now()), pending = null, updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'partner', '✅ Müştəri təsdiqlədi · #' || o.id, o.total || ' ₼ — hazırlayın');
  elsif p_action = 'decline' then
    if o.status <> 'confirm' then raise exception 'Uyğun deyil'; end if;
    update orders set status = 'cancelled', cancelled_by = 'customer', cancel_reason = coalesce(v_r, 'Müştəri yeni qiyməti qəbul etmədi'), pending = null, updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'partner', '❌ Müştəri imtina etdi · #' || o.id, coalesce(v_r, 'Yeni qiymət/kart qəbul olunmadı'));
  elsif p_action = 'cancel' then
    if o.status in ('on_way', 'arrived') then raise exception 'Sifariş yoldadır — ləğv üçün partnyora zəng edin'; end if;
    if o.status not in ('new', 'confirm', 'accepted') then raise exception 'Uyğun deyil'; end if;
    update orders set status = 'cancelled', cancelled_by = 'customer', cancel_reason = coalesce(v_r, 'Müştəri ləğv etdi'), updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'partner', '❌ Sifariş ləğv olundu · #' || o.id, coalesce(v_r, 'Müştəri ləğv etdi'));
  elsif p_action = 'retract_voice' then
    if o.voice_url is null or o.voice_heard_at is not null or o.status <> 'new' then
      raise exception 'Partnyor artıq dinləyib — geri almaq olmur, ləğv edə bilərsiniz';
    end if;
    update orders set status = 'cancelled', cancelled_by = 'customer', cancel_reason = 'Səs geri alındı', voice_url = null, updated_at = now()
     where id = o.id returning * into o;
  elsif p_action = 'rate' then
    if o.status <> 'delivered' then raise exception 'Yalnız təhvil verilmiş sifariş qiymətləndirilir'; end if;
    update orders set rating = greatest(1, least(5, coalesce(p_rating, 5))), rating_note = left(v_r, 300), updated_at = now()
     where id = o.id returning * into o;
  elsif p_action = 'not_arrived' then
    if o.status not in ('accepted', 'on_way', 'arrived') or coalesce(o.eta_at, now()) > now() - interval '20 minutes' then
      raise exception 'Təxmini vaxtdan 20 dəqiqə keçəndən sonra bildirmək olar';
    end if;
    update orders set flagged = true, updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'partner', '⏰ Müştəri sifarişin gəlmədiyini bildirir · #' || o.id, 'Zəhmət olmasa müştəri ilə əlaqə saxlayın');
    perform public.notify_users(array(select id from profiles where role in ('admin', 'superadmin')), '⏰ Sifariş gecikir · #' || o.id,
      pl.name || ' · müştəri gəlmədiyini bildirdi', jsonb_build_object('screen', 'admin_orders', 'cat', 'system'));
  else
    raise exception 'Naməlum əməliyyat';
  end if;
  return row_to_json(o);
end $$;
grant execute on function public.customer_order(bigint, text, text, int) to authenticated;

-- siyahılar
create or replace function public.my_orders() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.active desc, x.created_at desc), '[]'::json) from (
    select o.*, p.name as place_name, p.phone as place_phone, p.owner_id as place_owner, p.image_url as place_image,
           o.status = any(public.order_active_status()) as active
      from orders o join places p on p.id = o.place_id
     where o.customer_id = auth.uid() order by o.created_at desc limit 60) x;
$$;
grant execute on function public.my_orders() to authenticated;

create or replace function public.partner_orders(p_place int) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not exists (select 1 from places where id = p_place and (owner_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  select coalesce(json_agg(x order by x.active desc, x.created_at desc), '[]'::json) into v from (
    select o.id, o.status, o.items, o.free_text, o.voice_url, o.voice_heard_at, o.subtotal, o.delivery_fee, o.total, o.pending,
           o.eta_min, o.eta_at, o.courier_token, o.courier_name, o.courier_phone, o.addr_note, o.cancel_reason, o.cancelled_by,
           o.rating, o.rating_note, o.flagged, o.created_at, o.accepted_at, o.delivered_at, o.code_tries,
           o.status = any(public.order_active_status()) as active,
           coalesce(nullif(b.name, ''), b.number) as building, split_part(pr.full_name, ' ', 1) as customer, pr.id as customer_id,
           case when o.call_ok and not pr.hide_phone then pr.phone end as phone,
           public.customer_trust(o.customer_id) as trust
      from orders o join profiles pr on pr.id = o.customer_id left join buildings b on b.id = o.building_id
     where o.place_id = p_place and (o.status = any(public.order_active_status()) or o.created_at > now() - interval '7 days')
     order by o.created_at desc limit 100) x;
  return v;
end $$;
grant execute on function public.partner_orders(int) to authenticated;

create or replace function public.partner_order_stats(p_place int, p_days int default 30) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz := now() - make_interval(days => greatest(1, least(365, coalesce(p_days, 30)))); v json;
begin
  if not exists (select 1 from places where id = p_place and (owner_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  select json_build_object(
    'orders', (select count(*) from orders where place_id = p_place and created_at >= v_from),
    'delivered', (select count(*) from orders where place_id = p_place and status = 'delivered' and created_at >= v_from),
    'revenue', (select coalesce(sum(total), 0) from orders where place_id = p_place and status = 'delivered' and created_at >= v_from),
    'avg', (select coalesce(round(avg(total), 2), 0) from orders where place_id = p_place and status = 'delivered' and created_at >= v_from),
    'customers', (select count(distinct customer_id) from orders where place_id = p_place and status = 'delivered' and created_at >= v_from),
    'returning', (select count(*) from (select customer_id from orders where place_id = p_place and status = 'delivered' and created_at >= v_from group by customer_id having count(*) > 1) z),
    'rating', (select round(avg(rating), 1) from orders where place_id = p_place and rating is not null and created_at >= v_from),
    'avg_min', (select round(avg(extract(epoch from delivered_at - created_at) / 60)) from orders where place_id = p_place and status = 'delivered' and created_at >= v_from),
    'month_used', (select count(*) from orders where place_id = p_place and created_at > date_trunc('month', now())),
    'limit', (select coalesce(pk.order_limit, case when pl.package_id is null then (select order_limit from partner_packages order by sort_order limit 1) end)
                from places pl left join partner_packages pk on pk.id = pl.package_id where pl.id = p_place),
    'buildings', (select coalesce(json_agg(json_build_object('name', coalesce(nullif(b.name, ''), b.number, '—'), 'n', z.n, 'sum', z.s) order by z.n desc), '[]'::json) from (
                   select building_id, count(*) n, sum(total) s from orders where place_id = p_place and status = 'delivered' and created_at >= v_from
                    group by building_id order by count(*) desc limit 12) z left join buildings b on b.id = z.building_id),
    'hours', (select coalesce(json_agg(json_build_object('h', h, 'n', n) order by h), '[]'::json) from (
               select extract(hour from created_at at time zone 'Asia/Baku')::int h, count(*) n from orders
                where place_id = p_place and status = 'delivered' and created_at >= v_from group by 1) z)) into v;
  return v;
end $$;
grant execute on function public.partner_order_stats(int, int) to authenticated;

-- kuryer linki (giriş tələb etmir): midasakinleri.com/k/?t=TOKEN
create or replace function public.courier_view(p_token text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', o.id, 'status', o.status, 'place', p.name, 'place_phone', p.phone,
    'building', coalesce(nullif(b.name, ''), b.number), 'building_lat', b.center_lat, 'building_lng', b.center_lng, 'addr', o.addr_note,
    'customer', split_part(pr.full_name, ' ', 1),
    'phone', case when o.call_ok and not pr.hide_phone then pr.phone end,
    'items', o.items, 'free_text', o.free_text, 'total', o.total, 'fee', o.delivery_fee,
    'courier', o.courier_name, 'created_at', o.created_at, 'eta_at', o.eta_at, 'locked', o.code_tries >= 5)
    from orders o join places p on p.id = o.place_id join profiles pr on pr.id = o.customer_id left join buildings b on b.id = o.building_id
   where o.courier_token = p_token and length(coalesce(p_token, '')) >= 10
     and (o.status = any(public.order_active_status()) or o.delivered_at > now() - interval '2 hours');
$$;
grant execute on function public.courier_view(text) to anon, authenticated;

create or replace function public.courier_action(p_token text, p_action text, p_code text default null)
returns json language plpgsql security definer set search_path = public as $$
declare o orders; pl places;
begin
  select * into o from orders where courier_token = p_token and length(coalesce(p_token, '')) >= 10 for update;
  if o.id is null then raise exception 'Link etibarsızdır'; end if;
  select * into pl from places where id = o.place_id;
  if p_action = 'on_way' and o.status in ('accepted', 'on_way') then
    update orders set status = 'on_way', on_way_at = coalesce(on_way_at, now()), updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '🛵 Sifarişiniz yoldadır', 'Təhvil kodu: ' || o.code);
  elsif p_action = 'arrived' and o.status in ('accepted', 'on_way') then
    update orders set status = 'arrived', arrived_at = now(), updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '📍 Kuryer binanızın qarşısındadır', 'Düşün və ya kuryerə zəng edin. Təhvil kodu: ' || o.code);
    perform public.order_notify(o, 'partner', '📍 Kuryer çatdı · #' || o.id, 'Müştəriyə bildiriş getdi');
  elsif p_action = 'deliver' and o.status in ('accepted', 'on_way', 'arrived') then
    if o.code_tries >= 5 then raise exception 'Kod 5 dəfə səhv yazılıb — partnyora zəng edin'; end if;
    if coalesce(trim(p_code), '') <> o.code then
      update orders set code_tries = code_tries + 1 where id = o.id;
      return (public.courier_view(p_token)::jsonb || jsonb_build_object('error', 'Kod səhvdir (' || (4 - o.code_tries) || ' cəhd qalıb)'))::json;
    end if;
    update orders set status = 'delivered', delivered_at = now(), updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '🎉 Sifariş təhvil verildi', 'Nuş olsun! ' || pl.name || '-i qiymətləndirin');
    perform public.order_notify(o, 'partner', '✅ Təhvil verildi · #' || o.id, o.total || ' ₼');
  else
    raise exception 'Bu addım hazırda mümkün deyil';
  end if;
  return public.courier_view(p_token);
end $$;
grant execute on function public.courier_action(text, text, text) to anon, authenticated;

-- avtomatik təmizlik: 15 dəq cavabsız → rədd; 30 dəq təsdiqsiz kart → ləğv
create or replace function public.order_tidy() returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  for o in select * from orders where status = 'new' and created_at < now() - interval '15 minutes' loop
    update orders set status = 'rejected', cancelled_by = 'timeout', cancel_reason = 'Partnyor 15 dəqiqə ərzində cavab vermədi', updated_at = now() where id = o.id;
    perform public.order_notify(o, 'customer', '⌛ Partnyor cavab vermədi', 'Sifariş avtomatik ləğv olundu. Başqa partnyor seçə və ya zəng edə bilərsiniz');
    perform public.order_notify(o, 'partner', '⌛ Sifariş cavabsız qaldı · #' || o.id, 'Müştəri gözlədi, avtomatik ləğv olundu');
  end loop;
  for o in select * from orders where status = 'confirm' and updated_at < now() - interval '30 minutes' loop
    update orders set status = 'cancelled', cancelled_by = 'timeout', cancel_reason = 'Müştəri 30 dəqiqə ərzində təsdiqləmədi', pending = null, updated_at = now() where id = o.id;
    perform public.order_notify(o, 'partner', '⌛ Müştəri təsdiqləmədi · #' || o.id, 'Sifariş avtomatik ləğv olundu');
  end loop;
  -- 6 saatdan köhnə yolda qalanlar — admin baxsın
  update orders set flagged = true where status in ('accepted', 'on_way', 'arrived') and created_at < now() - interval '6 hours' and not flagged;
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('mida_order_tidy') where exists (select 1 from cron.job where jobname = 'mida_order_tidy');
    perform cron.schedule('mida_order_tidy', '*/2 * * * *', 'select public.order_tidy()');
  end if;
end $$;

-- admin: bütün sifarişlər və partnyor açarı
create or replace function public.admin_orders(p_days int default 7) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  select json_build_object(
    'today', (select count(*) from orders where created_at > date_trunc('day', now() at time zone 'Asia/Baku') at time zone 'Asia/Baku'),
    'active', (select count(*) from orders where status = any(public.order_active_status())),
    'flagged', (select count(*) from orders where flagged and status <> 'delivered'),
    'list', (select coalesce(json_agg(x order by x.flagged desc, x.created_at desc), '[]'::json) from (
              select o.id, o.status, o.total, o.created_at, o.flagged, o.cancel_reason, o.cancelled_by, p.name as place, p.id as place_id,
                     coalesce(nullif(b.name, ''), b.number) as building, pr.full_name as customer
                from orders o join places p on p.id = o.place_id join profiles pr on pr.id = o.customer_id left join buildings b on b.id = o.building_id
               where o.created_at > now() - make_interval(days => greatest(1, p_days)) order by o.created_at desc limit 200) x),
    'places', (select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name, 'mode', p.order_mode, 'on', p.orders_on, 'admin_off', p.orders_admin_off,
                         'note', p.orders_admin_note, 'n', (select count(*) from orders o where o.place_id = p.id and o.created_at > now() - interval '30 days'),
                         'rejected', (select count(*) from orders o where o.place_id = p.id and o.status = 'rejected' and o.created_at > now() - interval '30 days'))
                       order by p.name), '[]'::json)
                 from places p where p.is_partner)) into v;
  return v;
end $$;
grant execute on function public.admin_orders(int) to authenticated;

create or replace function public.admin_place_orders(p_place int, p_off boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  update places set orders_admin_off = p_off, orders_admin_note = case when p_off then nullif(trim(coalesce(p_note, '')), '') end
   where id = p_place returning owner_id into v_owner;
  if v_owner is not null then
    perform public.notify_users(array[v_owner], case when p_off then '⏸ Onlayn sifariş admin tərəfindən dayandırıldı' else '▶️ Onlayn sifariş yenidən açıldı' end,
      coalesce(p_note, ''), jsonb_build_object('screen', 'partner', 'cat', 'system'));
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'place_orders', 'place:' || p_place, jsonb_build_object('off', p_off, 'note', p_note));
end $$;
grant execute on function public.admin_place_orders(int, boolean, text) to authenticated;

-- ── Widget: "Mənim" — aktiv sifariş; partnyor — gözləyən sifarişlər ─────
create or replace function public.widget_order_extra(u uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'order', (select json_build_object('id', o.id, 'st', o.status, 'place', p.name, 'code', o.code,
                     'eta', case when o.eta_at is not null then greatest(0, ceil(extract(epoch from o.eta_at - now()) / 60))::int end)
                from orders o join places p on p.id = o.place_id
               where o.customer_id = u and o.status = any(public.order_active_status()) order by o.created_at desc limit 1),
    'new_orders', (select count(*) from orders o join places p on p.id = o.place_id
                    where p.owner_id = u and o.status in ('new', 'accepted', 'on_way', 'arrived')));
$$;

create or replace function public.widget_personal2(p_token text, p_kind text) returns json
language plpgsql stable security definer set search_path = public as $$
declare u uuid; v jsonb;
begin
  v := public.widget_personal(p_token, p_kind)::jsonb;
  u := public.widget_resolve(p_token);
  if u is not null and p_kind in ('me', 'partner') and not (v ? 'error') then
    v := v || public.widget_order_extra(u)::jsonb;
  end if;
  return v::json;
end $$;
grant execute on function public.widget_personal2(text, text) to anon, authenticated;
