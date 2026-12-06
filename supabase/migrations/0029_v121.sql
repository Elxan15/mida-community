-- v1.21: İdarə mərkəzi (hər bölmə Açıq / Yalnız admin / Bağlı), sifariş: ödəniş üsulu, kuryer reytinqi

-- ── Modullar ─────────────────────────────────────────────────────────────
-- dəyər: true (açıq) · false (bağlı) · "admin" (yalnız admin görür)
create or replace function public.module_keys() returns text[]
language sql immutable as $$
  select array['orders', 'delivery', 'voice', 'services', 'rides', 'community', 'ask', 'polls', 'discounts', 'bonus', 'assistant', 'map', 'phonebook', 'ann']::text[];
$$;

create or replace function public.module_on(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select case coalesce(public.modules_cfg() ->> p_key, 'true')
           when 'false' then false
           when 'admin' then coalesce(public.is_admin(), false)
           else true end;
$$;
grant execute on function public.module_on(text) to anon, authenticated;

-- aksesuar (part) üçün ayrıca açar; yoxdursa avto açarı
create or replace function public.estate_on(p_kind text) returns boolean language sql stable security definer set search_path = public as $$
  select case when p_kind = 'estate' then coalesce((public.estate_cfg() ->> 'enabled')::boolean, true)
              when p_kind = 'part' then coalesce((public.estate_cfg() ->> 'part_enabled')::boolean, (public.estate_cfg() ->> 'auto_enabled')::boolean, true)
              else coalesce((public.estate_cfg() ->> 'auto_enabled')::boolean, true) end;
$$;

create or replace function public.estate_mode(p_kind text) returns text language sql stable security definer set search_path = public as $$
  select case when public.estate_on(p_kind) then 'true'
              when coalesce(public.estate_cfg() ->> (case p_kind when 'estate' then 'enabled_admin' when 'part' then 'part_admin' else 'auto_admin' end), 'false') = 'true' then 'admin'
              else 'false' end;
$$;

-- sakinin elan yerləşdirə bilməsi (heç olmasa bir növdə)
create or replace function public.can_post_listing() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.is_admin(), false)
      or exists (select 1 from estate_agents a where a.user_id = auth.uid() and a.status = 'active' and coalesce((public.estate_cfg() ->> 'agents')::boolean, false))
      or (public.estate_on('estate') and coalesce((public.estate_cfg() ->> 'resident_post')::boolean, false))
      or (public.estate_on('auto') and coalesce((public.estate_cfg() ->> 'auto_resident_post')::boolean, false))
      or (public.estate_on('part') and coalesce((public.estate_cfg() ->> 'part_resident_post')::boolean, (public.estate_cfg() ->> 'auto_resident_post')::boolean, false));
$$;
grant execute on function public.can_post_listing() to anon, authenticated;

-- açıq sifariş partnyorlarının sayı
create or replace function public.order_open_count() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from places p
   where p.is_active and p.is_partner and p.owner_id is not null and p.order_mode in ('sell', 'both') and p.orders_on and not p.orders_admin_off
     and (p.partner_until is null or p.partner_until > now())
     and exists (select 1 from menu_items m where m.place_id = p.id and m.is_active);
$$;

-- tətbiq üçün: istifadəçiyə görə həll olunmuş açarlar (köhnə versiyalar da boolean oxuyur)
create or replace function public.modules() returns json
language sql stable security definer set search_path = public as $$
  select (
    (select jsonb_object_agg(k, public.module_on(k)) from unnest(public.module_keys()) k)
    || jsonb_build_object(
      'estate', public.estate_on('estate') or coalesce(public.is_admin(), false) and public.estate_mode('estate') = 'admin',
      'auto', public.estate_on('auto') or coalesce(public.is_admin(), false) and public.estate_mode('auto') = 'admin',
      'part', public.estate_on('part') or coalesce(public.is_admin(), false) and public.estate_mode('part') = 'admin',
      'post_listing', public.can_post_listing(),
      'order_open', case when public.module_on('orders') then public.order_open_count() else 0 end)
  )::json;
$$;
grant execute on function public.modules() to anon, authenticated;

-- admin üçün: xam rejimlər
create or replace function public.admin_modules() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return ((select jsonb_object_agg(k, coalesce(public.modules_cfg() -> k, 'true'::jsonb)) from unnest(public.module_keys()) k)
    || jsonb_build_object('estate', public.estate_mode('estate'), 'auto', public.estate_mode('auto'), 'part', public.estate_mode('part'),
         'resident_post', coalesce((public.estate_cfg() ->> 'resident_post')::boolean, false),
         'auto_resident_post', coalesce((public.estate_cfg() ->> 'auto_resident_post')::boolean, false),
         'part_resident_post', coalesce((public.estate_cfg() ->> 'part_resident_post')::boolean, (public.estate_cfg() ->> 'auto_resident_post')::boolean, false),
         'order_open', public.order_open_count(),
         'order_partners', (select count(*) from places where is_partner and order_mode in ('sell', 'both'))))::json;
end $$;
grant execute on function public.admin_modules() to authenticated;

-- p: {"orders": true|false|"admin", ..., "estate": "admin", "resident_post": true, ...}
create or replace function public.admin_modules_set(p jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare k text; v jsonb; mods jsonb := '{}'::jsonb; est jsonb := '{}'::jsonb; ek text;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  for k, v in select * from jsonb_each(coalesce(p, '{}'::jsonb)) loop
    if v not in ('true'::jsonb, 'false'::jsonb, '"admin"'::jsonb) then raise exception 'Yanlış dəyər: %', k; end if;
    if k = any(public.module_keys()) then
      mods := mods || jsonb_build_object(k, v);
    elsif k in ('estate', 'auto', 'part') then
      ek := case k when 'estate' then 'enabled' when 'auto' then 'auto_enabled' else 'part_enabled' end;
      est := est || jsonb_build_object(ek, v = 'true'::jsonb,
        case k when 'estate' then 'enabled_admin' when 'auto' then 'auto_admin' else 'part_admin' end, v = '"admin"'::jsonb);
    elsif k in ('resident_post', 'auto_resident_post', 'part_resident_post') then
      est := est || jsonb_build_object(k, v = 'true'::jsonb);
    end if;
  end loop;
  if mods <> '{}'::jsonb then
    insert into app_settings(key, value) values ('modules', (public.modules_cfg() || mods)::text)
      on conflict (key) do update set value = excluded.value;
  end if;
  if est <> '{}'::jsonb then
    insert into app_settings(key, value) values ('estate', (public.estate_cfg() || est)::text)
      on conflict (key) do update set value = excluded.value;
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'modules', null, p);
  return public.admin_modules();
end $$;
grant execute on function public.admin_modules_set(jsonb) to authenticated;

-- bağlı bölməyə yazmaq olmur (admin istisna)
create or replace function public.guard_module_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() or public.is_sys() then return new; end if;
  if not public.module_on(tg_argv[0]) then
    raise exception '%', 'Bu bölmə hazırda bağlıdır';
  end if;
  return new;
end $$;

do $$ begin
  if to_regclass('public.posts') is not null then
    drop trigger if exists guard_module_posts on posts;
    create trigger guard_module_posts before insert on posts for each row execute function public.guard_module_write('community');
  end if;
  if to_regclass('public.rides') is not null then
    drop trigger if exists guard_module_rides on rides;
    create trigger guard_module_rides before insert on rides for each row execute function public.guard_module_write('rides');
  end if;
  if to_regclass('public.service_requests') is not null then
    drop trigger if exists guard_module_sr on service_requests;
    create trigger guard_module_sr before insert on service_requests for each row execute function public.guard_module_write('services');
  end if;
  if to_regclass('public.building_questions') is not null then
    drop trigger if exists guard_module_bq on building_questions;
    create trigger guard_module_bq before insert on building_questions for each row execute function public.guard_module_write('ask');
  end if;
end $$;

-- ── Sifariş: ödəniş üsulu, kuryer reytinqi ───────────────────────────────
alter table places add column if not exists pay_card boolean not null default false;   -- kuryerdə kart terminalı
alter table orders add column if not exists pay_method text not null default 'cash';
alter table orders drop constraint if exists orders_pay_check;
alter table orders add constraint orders_pay_check check (pay_method in ('cash', 'card'));
alter table orders add column if not exists courier_rating int;
alter table orders add column if not exists courier_note text;
alter table orders add column if not exists courier_status text;   -- 'coming' (yoldayam) və s. — kuryerin son qeydi
alter table couriers add column if not exists is_main boolean not null default false;

-- müştəri ödəniş üsulunu seçir (yalnız yeni sifarişdə)
create or replace function public.order_set_pay(p_id bigint, p_method text) returns json
language plpgsql security definer set search_path = public as $$
declare o orders; pl places;
begin
  select * into o from orders where id = p_id and customer_id = auth.uid() for update;
  if o.id is null then raise exception 'Sifariş tapılmadı'; end if;
  if o.status not in ('new', 'confirm') then raise exception 'Ödəniş üsulunu artıq dəyişmək olmur'; end if;
  select * into pl from places where id = o.place_id;
  if p_method = 'card' and not pl.pay_card then raise exception 'Bu partnyorda kartla ödəniş yoxdur'; end if;
  update orders set pay_method = case when p_method = 'card' then 'card' else 'cash' end, updated_at = now() where id = o.id returning * into o;
  return json_build_object('id', o.id, 'pay_method', o.pay_method);
end $$;
grant execute on function public.order_set_pay(bigint, text) to authenticated;

-- müştəri kuryeri qiymətləndirir
create or replace function public.order_rate_courier(p_id bigint, p_rating int, p_note text default null) returns json
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_id and customer_id = auth.uid() for update;
  if o.id is null then raise exception 'Sifariş tapılmadı'; end if;
  if o.status <> 'delivered' then raise exception 'Yalnız təhvil verilmiş sifariş qiymətləndirilir'; end if;
  update orders set courier_rating = greatest(1, least(5, coalesce(p_rating, 5))), courier_note = left(nullif(trim(coalesce(p_note, '')), ''), 300), updated_at = now()
   where id = o.id returning * into o;
  return json_build_object('id', o.id, 'courier_rating', o.courier_rating);
end $$;
grant execute on function public.order_rate_courier(bigint, int, text) to authenticated;

-- kuryerin ümumi reytinqi (telefon nömrəsinə görə, son 90 gün)
create or replace function public.courier_score(p_phone text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'avg', round(avg(courier_rating)::numeric, 1),
    'n', count(courier_rating),
    'delivered', count(*) filter (where status = 'delivered'))
    from orders
   where regexp_replace(coalesce(courier_phone, ''), '\D', '', 'g') = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
     and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 7
     and created_at > now() - interval '90 days';
$$;

-- partnyorun kuryerləri reytinqlə
create or replace function public.partner_couriers(p_place int) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not exists (select 1 from places where id = p_place and (owner_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  select coalesce(json_agg(x order by x.is_main desc, x.name), '[]'::json) into v from (
    select c.id, c.name, c.phone, c.is_main, public.courier_score(c.phone) as score,
           (select count(*) from orders o where o.place_id = p_place and o.courier_phone = c.phone and o.status = any(public.order_active_status())) as active
      from couriers c where c.place_id = p_place) x;
  return v;
end $$;
grant execute on function public.partner_couriers(int) to authenticated;

create or replace function public.courier_view(p_token text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', o.id, 'status', o.status, 'place', p.name, 'place_phone', p.phone,
    'building', coalesce(nullif(b.name, ''), b.number), 'building_lat', b.center_lat, 'building_lng', b.center_lng, 'addr', o.addr_note,
    'customer', split_part(pr.full_name, ' ', 1),
    'phone', case when o.call_ok and not pr.hide_phone then pr.phone end,
    'items', o.items, 'free_text', o.free_text, 'total', o.total, 'fee', o.delivery_fee, 'pay', o.pay_method,
    'courier', o.courier_name, 'courier_status', o.courier_status, 'created_at', o.created_at, 'eta_at', o.eta_at, 'locked', o.code_tries >= 5,
    'rating', o.courier_rating, 'rating_note', o.courier_note, 'score', public.courier_score(o.courier_phone))
    from orders o join places p on p.id = o.place_id join profiles pr on pr.id = o.customer_id left join buildings b on b.id = o.building_id
   where o.courier_token = p_token and length(coalesce(p_token, '')) >= 10
     and (o.status = any(public.order_active_status()) or o.delivered_at > now() - interval '12 hours');
$$;
grant execute on function public.courier_view(text) to anon, authenticated;

-- kuryer: götürdüm/yoldayam, çatdım, təhvil (kod və ya QR)
create or replace function public.courier_action(p_token text, p_action text, p_code text default null)
returns json language plpgsql security definer set search_path = public as $$
declare o orders; pl places; v_code text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
begin
  select * into o from orders where courier_token = p_token and length(coalesce(p_token, '')) >= 10 for update;
  if o.id is null then raise exception 'Link etibarsızdır'; end if;
  select * into pl from places where id = o.place_id;
  if p_action in ('on_way', 'coming') and o.status in ('accepted', 'on_way') then
    update orders set status = 'on_way', on_way_at = coalesce(on_way_at, now()), courier_status = 'coming', updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '🛵 Kuryer yoldadır', coalesce(o.courier_name || ' gəlir. ', '') || 'Təhvil kodu: ' || o.code);
    perform public.order_notify(o, 'partner', '🛵 Kuryer yola çıxdı · #' || o.id, coalesce(o.courier_name, 'Kuryer'));
  elsif p_action = 'arrived' and o.status in ('accepted', 'on_way', 'arrived') then
    update orders set status = 'arrived', arrived_at = coalesce(arrived_at, now()), courier_status = 'arrived', updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '📍 Kuryer binanızın qarşısındadır', 'Düşün və ya kuryerə zəng edin. Təhvil kodu: ' || o.code);
    perform public.order_notify(o, 'partner', '📍 Kuryer çatdı · #' || o.id, 'Müştəriyə bildiriş getdi');
  elsif p_action = 'deliver' and o.status in ('accepted', 'on_way', 'arrived') then
    if o.code_tries >= 5 then raise exception 'Kod 5 dəfə səhv yazılıb — partnyora zəng edin'; end if;
    -- QR-da "MIDA-<id>-<kod>" ola bilər
    if v_code <> o.code and v_code <> (o.id::text || o.code) then
      update orders set code_tries = code_tries + 1 where id = o.id;
      return (public.courier_view(p_token)::jsonb || jsonb_build_object('error', 'Kod səhvdir (' || (4 - o.code_tries) || ' cəhd qalıb)'))::json;
    end if;
    update orders set status = 'delivered', delivered_at = now(), courier_status = 'delivered', updated_at = now() where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '🎉 Sifariş təhvil verildi', 'Nuş olsun! ' || pl.name || '-i və kuryeri qiymətləndirin');
    perform public.order_notify(o, 'partner', '✅ Təhvil verildi · #' || o.id, o.total || ' ₼' || case when o.pay_method = 'card' then ' · kart' else ' · nağd' end);
  else
    raise exception 'Bu addım hazırda mümkün deyil';
  end if;
  return public.courier_view(p_token);
end $$;
grant execute on function public.courier_action(text, text, text) to anon, authenticated;

-- partnyor siyahısına ödəniş və kuryer reytinqi
create or replace function public.partner_orders(p_place int) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not exists (select 1 from places where id = p_place and (owner_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  select coalesce(json_agg(x order by x.active desc, x.created_at desc), '[]'::json) into v from (
    select o.id, o.status, o.items, o.free_text, o.voice_url, o.voice_heard_at, o.subtotal, o.delivery_fee, o.total, o.pending,
           o.eta_min, o.eta_at, o.courier_token, o.courier_name, o.courier_phone, o.addr_note, o.cancel_reason, o.cancelled_by,
           o.rating, o.rating_note, o.flagged, o.pay_method, o.courier_rating, o.courier_note, o.courier_status, o.arrived_at, o.on_way_at, o.created_at, o.accepted_at, o.delivered_at, o.code_tries,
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

-- partnyorun əlavə əməliyyatları: gecikmə, kuryer təyini, qəbuldan sonra ləğv
create or replace function public.partner_order2(p_id bigint, p_action text, p_min int default null, p_reason text default null,
  p_courier_name text default null, p_courier_phone text default null)
returns json language plpgsql security definer set search_path = public as $$
declare o orders; pl places; v_r text := nullif(left(trim(coalesce(p_reason, '')), 200), ''); v_min int := greatest(5, least(120, coalesce(p_min, 15)));
begin
  select * into o from orders where id = p_id for update;
  select * into pl from places where id = o.place_id;
  if o.id is null or (pl.owner_id is distinct from auth.uid() and not public.is_admin()) then raise exception 'İcazə yoxdur'; end if;
  if p_action = 'delay' then
    if o.status not in ('accepted', 'on_way') then raise exception 'Uyğun deyil'; end if;
    update orders set eta_at = greatest(coalesce(eta_at, now()), now()) + make_interval(mins => v_min), eta_min = coalesce(eta_min, 0) + v_min, updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '⏳ Sifariş bir az gecikir', pl.name || ' · təxminən +' || v_min || ' dəq' || coalesce(' · ' || v_r, ''));
  elsif p_action = 'courier' then
    if o.status not in ('new', 'confirm', 'accepted', 'on_way', 'arrived') then raise exception 'Uyğun deyil'; end if;
    update orders set courier_name = nullif(left(trim(coalesce(p_courier_name, '')), 60), ''),
                      courier_phone = nullif(left(trim(coalesce(p_courier_phone, '')), 30), ''), updated_at = now()
     where id = o.id returning * into o;
  elsif p_action = 'cancel' then
    if o.status not in ('accepted', 'on_way', 'arrived') then raise exception 'Uyğun deyil'; end if;
    if v_r is null then raise exception 'Səbəbi yazın — müştəriyə göndəriləcək'; end if;
    update orders set status = 'cancelled', cancelled_by = 'partner', cancel_reason = v_r, flagged = (o.status <> 'accepted'), updated_at = now()
     where id = o.id returning * into o;
    perform public.order_notify(o, 'customer', '❌ Partnyor sifarişi ləğv etdi', pl.name || ' · ' || v_r);
  else
    raise exception 'Naməlum əməliyyat';
  end if;
  return row_to_json(o);
end $$;
grant execute on function public.partner_order2(bigint, text, int, text, text, text) to authenticated;
