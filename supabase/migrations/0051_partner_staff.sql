-- 0051 · Partnyor: quraşdırma sehrbazı, işçilər (nömrə + kod), sakin kartı açarı, nağd/kart, icmada onlayn siyahısı yalnız admin
alter table places add column if not exists setup_done boolean not null default false;
alter table places add column if not exists card_on boolean not null default true;   -- sakin kartı + endirim + bonus
alter table places add column if not exists pay_cash boolean not null default true;
-- mövcud partnyorlar sehrbazı görməsin
update places set setup_done = true where is_partner and not setup_done;

-- ── İşçilər ─────────────────────────────────────────────────────────────
create table if not exists place_staff (
  id bigserial primary key,
  place_id int not null references places(id) on delete cascade,
  name text not null,
  phone text not null,
  code text not null,
  user_id uuid references profiles(id) on delete set null,
  joined_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists place_staff_phone on place_staff(place_id, phone);
create index if not exists place_staff_user on place_staff(user_id);
alter table place_staff enable row level security;
drop policy if exists ps_read on place_staff;
create policy ps_read on place_staff for select using (
  public.is_admin() or user_id = auth.uid()
  or exists (select 1 from places p where p.id = place_id and p.owner_id = auth.uid()));
grant select on place_staff to authenticated;

create table if not exists staff_join_tries (user_id uuid not null, at timestamptz not null default now());
create index if not exists staff_join_tries_u on staff_join_tries(user_id, at);
alter table staff_join_tries enable row level security;


-- sahibi, admin və ya qoşulmuş işçi
create or replace function public.can_work_place(p_place int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.is_admin(), false)
      or exists (select 1 from places where id = p_place and owner_id = auth.uid())
      or exists (select 1 from place_staff where place_id = p_place and user_id = auth.uid());
$$;
grant execute on function public.can_work_place(int) to authenticated;

create or replace function public.staff_add(p_place int, p_name text, p_phone text) returns json
language plpgsql security definer set search_path = public as $$
declare v_code text; v_ph text := public.phone9(p_phone); r place_staff;
begin
  if not exists (select 1 from places where id = p_place and (owner_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  if coalesce(length(v_ph), 0) < 9 then raise exception 'Nömrə düzgün deyil'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Adı yazın'; end if;
  if (select count(*) from place_staff where place_id = p_place) >= 15 then raise exception 'Ən çox 15 işçi'; end if;
  v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  insert into place_staff(place_id, name, phone, code) values (p_place, left(trim(p_name), 40), v_ph, v_code)
    on conflict (place_id, phone) do update set name = excluded.name, code = excluded.code, user_id = null, joined_at = null
    returning * into r;
  return json_build_object('id', r.id, 'code', r.code, 'name', r.name, 'phone', r.phone);
end $$;
grant execute on function public.staff_add(int, text, text) to authenticated;

create or replace function public.staff_remove(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from place_staff s where s.id = p_id
    and (public.is_admin() or exists (select 1 from places p where p.id = s.place_id and p.owner_id = auth.uid()));
  if not found then raise exception 'İcazə yoxdur'; end if;
end $$;
grant execute on function public.staff_remove(bigint) to authenticated;

create or replace function public.staff_list(p_place int) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not exists (select 1 from places where id = p_place and (owner_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  select coalesce(json_agg(json_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'code', case when s.user_id is null then s.code end,
           'joined', s.user_id is not null, 'joined_at', s.joined_at, 'user_name', p.full_name) order by s.created_at), '[]'::json)
    into v from place_staff s left join profiles p on p.id = s.user_id where s.place_id = p_place;
  return v;
end $$;
grant execute on function public.staff_list(int) to authenticated;

-- işçi öz hesabı ilə girib kodu yazır; nömrəsi uyğun gəlməlidir
create or replace function public.staff_join(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare me profiles; r place_staff; v_n int;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Daxil olun'; end if;
  select count(*) into v_n from staff_join_tries where user_id = me.id and at > now() - interval '1 hour';
  if v_n >= 6 then raise exception 'Çox cəhd. 1 saatdan sonra yenidən yoxlayın'; end if;
  insert into staff_join_tries(user_id) values (me.id);
  select * into r from place_staff where code = trim(coalesce(p_code, '')) and user_id is null
     and phone = public.phone9(me.phone) limit 1;
  if r.id is null then raise exception 'Kod səhvdir və ya bu nömrə üçün deyil'; end if;
  update place_staff set user_id = me.id, joined_at = now() where id = r.id;
  delete from staff_join_tries where user_id = me.id;
  return json_build_object('place_id', r.place_id, 'name', (select name from places where id = r.place_id));
end $$;
grant execute on function public.staff_join(text) to authenticated;

create or replace function public.staff_leave(p_place int) returns void
language sql security definer set search_path = public as $$
  delete from place_staff where place_id = p_place and user_id = auth.uid();
$$;
grant execute on function public.staff_leave(int) to authenticated;

-- işlədiyim yerlər (sahibi və ya işçi)
create or replace function public.my_work_places() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.staff, x.name), '[]'::json) from (
    select p.id, p.name, p.prep_min, p.orders_on, p.order_mode, p.orders_admin_off, p.pause_until, false as staff
      from places p where p.owner_id = auth.uid()
    union all
    select p.id, p.name, p.prep_min, p.orders_on, p.order_mode, p.orders_admin_off, p.pause_until, true
      from place_staff s join places p on p.id = s.place_id where s.user_id = auth.uid()
  ) x;
$$;
grant execute on function public.my_work_places() to authenticated;

-- sifarişləri işçi də görür
drop policy if exists ord_read on orders;
create policy ord_read on orders for select using (
  customer_id = auth.uid() or public.can_work_place(place_id));
drop policy if exists cr_staff_read on couriers;
create policy cr_staff_read on couriers for select using (public.can_work_place(place_id));

-- partnyora gedən bildiriş işçilərə də
create or replace function public.order_notify(o orders, p_to text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare v_ids uuid[];
begin
  if p_to = 'partner' then
    select array_agg(distinct u) into v_ids from (
      select owner_id u from places where id = o.place_id and owner_id is not null
      union select user_id from place_staff where place_id = o.place_id and user_id is not null) z;
    if v_ids is not null then
      perform public.notify_users(v_ids, p_title, p_body, jsonb_build_object('screen', 'partner_order', 'id', o.id, 'cat', 'system'));
    end if;
  else
    perform public.notify_users(array[o.customer_id], p_title, p_body, jsonb_build_object('screen', 'order', 'id', o.id, 'cat', 'system'));
  end if;
end $$;

-- ödəniş: partnyorun qəbul etdiyi üsul

CREATE OR REPLACE FUNCTION public.order_set_pay(p_id bigint, p_method text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; pl places;
begin
  select * into o from orders where id = p_id and customer_id = auth.uid() for update;
  if o.id is null then raise exception 'Sifariş tapılmadı'; end if;
  if o.status not in ('new', 'confirm') then raise exception 'Ödəniş üsulunu artıq dəyişmək olmur'; end if;
  select * into pl from places where id = o.place_id;
  if p_method = 'card' and not pl.pay_card then raise exception 'Bu partnyorda kartla ödəniş yoxdur'; end if;
  if p_method <> 'card' and not pl.pay_cash and pl.pay_card then raise exception 'Bu partnyorda yalnız kartla ödəniş var'; end if;
  update orders set pay_method = case when p_method = 'card' then 'card' else 'cash' end, updated_at = now() where id = o.id returning * into o;
  return json_build_object('id', o.id, 'pay_method', o.pay_method);
end $function$;
CREATE OR REPLACE FUNCTION public.partner_order(p_id bigint, p_action text, p_eta integer DEFAULT NULL::integer, p_items jsonb DEFAULT NULL::jsonb, p_total numeric DEFAULT NULL::numeric, p_reason text DEFAULT NULL::text, p_courier_name text DEFAULT NULL::text, p_courier_phone text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; pl places; v_r text := nullif(trim(coalesce(p_reason, '')), ''); v_eta int := greatest(5, least(240, coalesce(p_eta, 30)));
        v_items jsonb := '[]'::jsonb; v_sub numeric := 0; it jsonb; v_fee numeric;
begin
  select * into o from orders where id = p_id for update;
  select * into pl from places where id = o.place_id;
  if o.id is null or not public.can_work_place(pl.id) then raise exception 'İcazə yoxdur'; end if;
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
end $function$;
CREATE OR REPLACE FUNCTION public.partner_order2(p_id bigint, p_action text, p_min integer DEFAULT NULL::integer, p_reason text DEFAULT NULL::text, p_courier_name text DEFAULT NULL::text, p_courier_phone text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; pl places; v_r text := nullif(left(trim(coalesce(p_reason, '')), 200), ''); v_min int := greatest(5, least(120, coalesce(p_min, 15)));
begin
  select * into o from orders where id = p_id for update;
  select * into pl from places where id = o.place_id;
  if o.id is null or not public.can_work_place(pl.id) then raise exception 'İcazə yoxdur'; end if;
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
end $function$;
CREATE OR REPLACE FUNCTION public.partner_orders(p_place integer)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v json;
begin
  if not public.can_work_place(p_place) then raise exception 'İcazə yoxdur'; end if;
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
end $function$;
CREATE OR REPLACE FUNCTION public.partner_couriers(p_place integer)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v json;
begin
  if not public.can_work_place(p_place) then raise exception 'İcazə yoxdur'; end if;
  select coalesce(json_agg(x order by x.is_main desc, x.name), '[]'::json) into v from (
    select c.id, c.name, c.phone, c.is_main, public.courier_score(c.phone) as score,
           (select count(*) from orders o where o.place_id = p_place and o.courier_phone = c.phone and o.status = any(public.order_active_status())) as active
      from couriers c where c.place_id = p_place) x;
  return v;
end $function$;

-- sakin kartı bağlıdırsa partnyor rejimində oxutma olmur; işçi də oxuda bilər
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
end $function$;

-- İcma müzakirəsi: kimin onlayn olduğunu yalnız admin görür (başqaları sadəcə rəqəm)
CREATE OR REPLACE FUNCTION public.hall_online(p_complex integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'building', coalesce(b.name, p.building_text),
     'admin', p.role in ('admin','superadmin'), 'seen_at', r.seen_at,
     'muted_until', (select until from hall_mutes mu where mu.complex_id = r.complex_id and mu.user_id = p.id and until > now())) order by r.seen_at desc), '[]'::jsonb)
  from hall_reads r join profiles p on p.id = r.user_id left join buildings b on b.id = p.building_id
  where r.complex_id = public.hall_cx(p_complex) and r.seen_at > now() - interval '2 minutes' and coalesce(public.is_admin(), false);
$function$;

-- mağaza səhifəsi: ən çox sifariş verilən məhsullar (son 60 gün)
create or replace function public.place_top_items(p_place int, p_limit int default 6) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.n desc), '[]'::json) from (
    select m.id, m.name, m.price, m.photo, m.note, sum((it->>'qty')::int) n
      from orders o cross join lateral jsonb_array_elements(o.items) it
      join menu_items m on m.id = (it->>'id')::bigint and m.is_active
     where o.place_id = p_place and o.status = 'delivered' and o.created_at > now() - interval '60 days'
     group by m.id order by n desc limit greatest(1, least(p_limit, 12))) x;
$$;
grant execute on function public.place_top_items(int, int) to anon, authenticated;

-- mağaza: neçə sifariş təhvil verilib (göstərmək üçün)
create or replace function public.place_order_count(p_place int) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from orders where place_id = p_place and status = 'delivered';
$$;
grant execute on function public.place_order_count(int) to anon, authenticated;


-- ── Bildirişlər: ikon üzərindəki rəqəm = bildirişlər + söhbətlər + icma ──
create or replace function public.user_badge(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select least(99, (select count(*) from notifications where user_id = p_user and read_at is null)::int
    + (select count(*) from conversations c
        where p_user in (c.a, c.b)
          and exists (select 1 from messages m where m.conv_id = c.id and m.sender_id is distinct from p_user and m.sender_id is not null
                        and m.created_at > coalesce(case when p_user = c.a then c.a_read_at else c.b_read_at end, 'epoch'::timestamptz)))::int
    + coalesce((select least(count(*), 20) from hall_messages hm join profiles me on me.id = p_user and me.complex_id = hm.complex_id
        where hm.deleted_at is null and hm.hidden_at is null and hm.sender_id is distinct from p_user and hm.kind <> 'notice'
          and hm.created_at > now() - interval '7 days'
          and hm.id > coalesce((select last_read_id from hall_reads r where r.complex_id = me.complex_id and r.user_id = p_user), 0)), 0)::int);
$$;

-- səssiz: yalnız rəqəm (iOS), heç bir səs və yazı yoxdur
create or replace function public.badge_ping(p_users uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare msgs jsonb;
begin
  select jsonb_agg(jsonb_build_object('to', t.token, 'badge', public.user_badge(t.user_id), '_contentAvailable', true, 'priority', 'normal'))
    into msgs from push_tokens t where t.user_id = any(p_users) and t.platform = 'ios';
  if msgs is not null then
    begin
      perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs,
        headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.push_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare msgs jsonb; v_badge int; v_prefs jsonb; v_cat text := public.notif_cat(coalesce(new.data, '{}'::jsonb));
        v_silent boolean; v_h int := extract(hour from now() at time zone 'Asia/Baku'); qf int; qt int;
begin
  select coalesce(notif_prefs, '{}'::jsonb) into v_prefs from profiles where id = new.user_id;
  qf := nullif(v_prefs->>'quiet_from', '')::int; qt := nullif(v_prefs->>'quiet_to', '')::int;
  v_silent := coalesce((v_prefs->>(v_cat || ':silent'))::boolean, false)
           or (coalesce((v_prefs->>'quiet')::boolean, false) and qf is not null and qt is not null and qf <> qt
               and case when qf > qt then v_h >= qf or v_h < qt else v_h >= qf and v_h < qt end);
  -- ikon üzərindəki say: oxunmamış bildirişlər + oxunmamış söhbətlər (mesajlar bildiriş siyahısına düşmür)
  v_badge := public.user_badge(new.user_id);
  select jsonb_agg(jsonb_build_object('to', token, 'title', new.title, 'body', new.body, 'data', new.data,
                                      'sound', case when v_silent then null else 'default' end,
                                      'channelId', case when v_silent then 'silent' else 'default' end,
                                      'priority', case when v_silent then 'normal' else 'high' end,
                                      'badge', least(v_badge, 99))
                   || case when v_cat = 'hall' then jsonb_build_object('categoryId', 'hall') else '{}'::jsonb end)
    into msgs from push_tokens where user_id = new.user_id;
  if msgs is not null then
    begin
      perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs,
        headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.hall_notify(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m hall_messages; s hall_settings; v_name text; v_users uuid[];
begin
  select * into m from hall_messages where id = p_id;
  if m.id is null then return; end if;
  s := public.hall_cfg(m.complex_id);
  select full_name into v_name from profiles where id = m.sender_id;
  if array_length(m.mentions, 1) > 0 then
    perform public.hall_push(m.mentions, '📣 Sizi icmada çağırdılar', '📣 Вас упомянули в чате соседей', m, v_name, 'message');
  end if;
  if array_length(m.mention_buildings, 1) > 0 then
    select array_agg(id) into v_users from profiles where complex_id = m.complex_id and building_id = any(m.mention_buildings)
       and status = 'active' and id <> coalesce(m.sender_id, '00000000-0000-0000-0000-000000000000'::uuid) and not (id = any(m.mentions))
       and coalesce((notif_prefs->>'hall')::boolean, true);
    perform public.hall_push(v_users, '📣 Binanıza müraciət', '📣 Обращение к вашему дому', m, v_name, 'hall');
  end if;
  -- ümumi (yığcam) bildiriş
  select array_agg(p.id) into v_users from profiles p
    left join hall_reads r on r.complex_id = m.complex_id and r.user_id = p.id
   where p.complex_id = m.complex_id and p.status = 'active' and p.id <> coalesce(m.sender_id, '00000000-0000-0000-0000-000000000000'::uuid)
     and not (p.id = any(m.mentions))
     and (array_length(m.mention_buildings, 1) is null or p.building_id is null or not (p.building_id = any(m.mention_buildings)))
     and coalesce((p.notif_prefs->>'hall')::boolean, true)
     and (r.seen_at is null or r.seen_at < now() - interval '3 minutes')
     and (r.notified_at is null or r.notified_at < now() - make_interval(mins => greatest(s.notify_min, 1)) or m.official);
  if v_users is not null then
    perform public.hall_push(v_users, case when m.official then '🏷 İcma — rəsmi' else '🏘 İcma müzakirəsi' end,
                             case when m.official then '🏷 Чат соседей — официально' else '🏘 Обсуждение сообщества' end, m, v_name, 'hall');
    insert into hall_reads(complex_id, user_id, notified_at) select m.complex_id, u, now() from unnest(v_users) u
      on conflict (complex_id, user_id) do update set notified_at = now();
  end if;
  -- icmanı səssizə alanlar: səs və yazı yox, yalnız ikon üzərindəki rəqəm yenilənir (5 dəqiqədən bir)
  select array_agg(p.id) into v_users from profiles p
    left join hall_reads r on r.complex_id = m.complex_id and r.user_id = p.id
   where p.complex_id = m.complex_id and p.status = 'active' and p.id <> coalesce(m.sender_id, '00000000-0000-0000-0000-000000000000'::uuid)
     and not coalesce((p.notif_prefs->>'hall')::boolean, true)
     and (r.seen_at is null or r.seen_at < now() - interval '3 minutes')
     and (r.notified_at is null or r.notified_at < now() - interval '5 minutes');
  if v_users is not null then
    perform public.badge_ping(v_users);
    insert into hall_reads(complex_id, user_id, notified_at) select m.complex_id, u, now() from unnest(v_users) u
      on conflict (complex_id, user_id) do update set notified_at = now();
  end if;
end $function$;

-- çıxış edəndə bu telefona bildiriş getməsin
create or replace function public.push_token_remove(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from push_tokens where token = p_token and user_id = auth.uid();
$$;
grant execute on function public.push_token_remove(text) to authenticated;
