-- v1.7: partnyor endirim təmizliyi, sakin obyekt təklifi, əmlak/avto elanları (sakin + təsdiq),
-- favorit və qiymət düşdü bildirişi, Yolüstü, "su gəldi" bildirişi, kitabça uyğunluğu, usta portfoliosu

-- ═══ 1. Partnyor endirimləri: default 0, ləğv/dayandırılmışda heç nə görünməsin ═══
alter table places alter column bonus_per_azn set default 0;
alter table places alter column bonus_accept set default false;

create or replace function public.place_offer_clean() returns trigger
language plpgsql as $$
declare v_pct numeric;
begin
  new.discount_percent := least(90, greatest(0, abs(coalesce(new.discount_percent, 0))));
  if not coalesce(new.is_partner, false) or coalesce(new.partner_status, 'active') in ('suspended', 'expired', 'cancelled') then
    new.discount_percent := 0;
    new.discount_text := null;
    new.flash_text := null;
    new.flash_until := null;
    new.bonus_per_azn := 0;
    new.bonus_accept := false;
  end if;
  new.discount_text := nullif(trim(coalesce(new.discount_text, '')), '');
  if new.discount_text is not null and new.discount_text ~ '\d+([.,]\d+)?\s*%' then
    if new.discount_percent = 0 then
      -- "10% endirim" yazılıb, amma endirim yoxdur → mətni sil
      new.discount_text := null;
    else
      v_pct := new.discount_percent;
      new.discount_text := regexp_replace(new.discount_text, '(?:[-−–]\s*)?\d+(?:[.,]\d+)?\s*%',
                                          trim(to_char(v_pct, 'FM999990.##'), '.') || '%', 'g');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists place_offer_clean on places;
create trigger place_offer_clean before insert or update on places
  for each row execute function public.place_offer_clean();

-- mövcud məlumatı təmizlə (ləğv olunmuşlarda "10%" qalmasın)
do $$ begin perform public.sys_on(); update places set discount_percent = discount_percent; end $$;

-- ═══ 2. Sakin xəritəyə obyekt təklif edir → admin təsdiqləyir ═══
alter table places add column if not exists review_status text not null default 'approved';
alter table places drop constraint if exists places_review_status_check;
alter table places add constraint places_review_status_check check (review_status in ('pending', 'approved', 'rejected'));
alter table places add column if not exists submitted_by uuid references profiles(id) on delete set null;
alter table places add column if not exists review_note text;

create or replace function public.suggest_place(p_name text, p_category text, p_lat float8, p_lng float8,
  p_phone text default null, p_description text default null, p_address text default null,
  p_photos text[] default null, p_hours text default null, p_mine boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare v_id int; v_me profiles;
begin
  select * into v_me from profiles where id = auth.uid();
  if v_me.id is null or v_me.status <> 'active' then raise exception 'Hesabınız aktiv deyil'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Adını yazın'; end if;
  if p_lat is null or p_lng is null then raise exception 'Xəritədə yerini seçin'; end if;
  if (select count(*) from places where submitted_by = auth.uid() and review_status = 'pending') >= 5 then
    raise exception 'Təsdiq gözləyən 5 təklifiniz var — admin baxandan sonra yenisini əlavə edin';
  end if;
  perform public.sys_on();
  insert into places(complex_id, area_id, category, name, description, phone, address, lat, lng, photos, image_url, hours,
                     is_active, review_status, submitted_by, owner_id, is_partner)
  values (coalesce(v_me.complex_id, (select id from complexes order by id limit 1)), v_me.area_id,
          coalesce(nullif(p_category, ''), 'diger'), left(trim(p_name), 120), nullif(trim(coalesce(p_description, '')), ''),
          nullif(trim(coalesce(p_phone, '')), ''), nullif(trim(coalesce(p_address, '')), ''), p_lat, p_lng,
          coalesce(p_photos, '{}'), p_photos[1], nullif(trim(coalesce(p_hours, '')), ''),
          false, 'pending', auth.uid(), case when p_mine then auth.uid() end, false)
  returning id into v_id;
  perform public.notify_admins('📍 Yeni obyekt təklifi', trim(p_name) || ' — ' || coalesce(v_me.full_name, 'sakin'),
                               jsonb_build_object('screen', 'admin_approvals'));
  return v_id;
end $$;
grant execute on function public.suggest_place(text, text, float8, float8, text, text, text, text[], text, boolean) to authenticated;

create or replace function public.admin_review_place(p_id int, p_ok boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v places;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into v from places where id = p_id;
  if v.id is null then raise exception 'Tapılmadı'; end if;
  perform public.sys_on();
  update places set review_status = case when p_ok then 'approved' else 'rejected' end,
                    is_active = p_ok, review_note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_id;
  if v.submitted_by is not null then
    perform public.notify_users(array[v.submitted_by],
      case when p_ok then '✅ Obyektiniz xəritəyə əlavə olundu' else '❌ Obyekt təklifi qəbul olunmadı' end,
      v.name || coalesce(' — ' || nullif(trim(coalesce(p_note, '')), ''), ''),
      jsonb_build_object('screen', 'place', 'id', p_id, 'cat', 'system'));
  end if;
  perform public.log_admin(case when p_ok then 'place_approve' else 'place_reject' end, p_id::text, '{}'::jsonb);
end $$;
grant execute on function public.admin_review_place(int, boolean, text) to authenticated;

-- ═══ 3. Elanlar: əmlak (satıram/kirayə/alıram), avtomobil, avto aksesuar ═══
alter table listings drop constraint if exists listings_deal_check;
alter table listings add constraint listings_deal_check check (deal in ('sale', 'rent', 'daily', 'buy'));
alter table listings alter column price drop not null;
alter table listings add column if not exists kind text not null default 'estate';
alter table listings drop constraint if exists listings_kind_check;
alter table listings add constraint listings_kind_check check (kind in ('estate', 'auto', 'part'));
alter table listings add column if not exists lat float8;
alter table listings add column if not exists lng float8;
alter table listings add column if not exists want_area text;
alter table listings add column if not exists expires_at timestamptz;
alter table listings add column if not exists fav_count int not null default 0;
alter table listings add column if not exists price_old numeric;
alter table listings add column if not exists price_dropped_at timestamptz;
alter table listings add column if not exists brand text;
alter table listings add column if not exists model text;
alter table listings add column if not exists year int;
alter table listings add column if not exists mileage int;
alter table listings add column if not exists fuel text;
alter table listings add column if not exists gearbox text;
alter table listings add column if not exists reject_note text;
alter table listings add column if not exists approved_at timestamptz;
create index if not exists listings_kind_status on listings(kind, status, created_at desc);

insert into app_settings(key, value) values ('listing_days', '30') on conflict (key) do nothing;

create or replace function public.listing_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_admin boolean := public.is_admin() or public.is_sys();
begin
  if tg_op = 'INSERT' then
    new.views := 0; new.fav_count := 0; new.price_old := null; new.price_dropped_at := null;
    if not v_admin then
      new.owner_id := auth.uid();
      new.status := 'pending';
      new.featured := false; new.featured_until := null; new.expires_at := null;
    end if;
  else
    if not public.is_sys() then new.views := old.views; new.fav_count := old.fav_count; end if;
    if not v_admin then
      new.owner_id := old.owner_id;
      new.featured := old.featured; new.featured_until := old.featured_until; new.expires_at := old.expires_at;
      new.approved_at := old.approved_at; new.reject_note := old.reject_note;
      -- sakin yalnız bağlaya bilər; aktivləşdirmə admin işidir
      if new.status <> old.status and new.status <> 'closed' then new.status := old.status; end if;
      -- rədd edilmiş elanı düzəldib yenidən göndərir
      if old.status = 'rejected' then new.status := 'pending'; end if;
    end if;
    -- qiymət düşdü
    if new.price is not null and old.price is not null and new.price < old.price and new.deal <> 'buy' then
      new.price_old := old.price; new.price_dropped_at := now();
    end if;
  end if;
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    new.approved_at := now();
    if new.expires_at is null or new.expires_at < now() then
      new.expires_at := now() + make_interval(days => greatest(1, coalesce((select value::int from app_settings where key = 'listing_days'), 30)));
    end if;
  end if;
  new.title := nullif(left(trim(coalesce(new.title, '')), 140), '');
  return new;
end $$;
drop trigger if exists listing_guard on listings;
create trigger listing_guard before insert or update on listings for each row execute function public.listing_guard();

create or replace function public.listing_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t text;
begin
  v_t := coalesce(new.title, case new.kind when 'auto' then 'Avtomobil' when 'part' then 'Avto aksesuar' else 'Əmlak' end);
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform public.notify_admins('🏷 Yeni elan təsdiq gözləyir', v_t, jsonb_build_object('screen', 'admin_approvals'));
  end if;
  if tg_op = 'UPDATE' and new.owner_id is not null and new.status <> old.status then
    if new.status = 'active' and old.status = 'pending' then
      perform public.notify_users(array[new.owner_id], '✅ Elanınız dərc olundu', v_t,
        jsonb_build_object('screen', 'listing', 'id', new.id, 'cat', 'system'));
    elsif new.status = 'rejected' then
      perform public.notify_users(array[new.owner_id], '❌ Elanınız qəbul olunmadı',
        v_t || coalesce(' — ' || new.reject_note, ''), jsonb_build_object('screen', 'listing', 'id', new.id, 'cat', 'system'));
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status = 'active' and new.price_dropped_at is distinct from old.price_dropped_at
     and new.price_dropped_at is not null then
    perform public.notify_users(
      array(select user_id from listing_favorites where listing_id = new.id and user_id <> coalesce(new.owner_id, '00000000-0000-0000-0000-000000000000')),
      '📉 Qiymət düşdü: ' || v_t,
      trim(to_char(old.price, 'FM999G999G990')) || ' → ' || trim(to_char(new.price, 'FM999G999G990')) || ' ' || coalesce(new.currency, 'AZN'),
      jsonb_build_object('screen', 'listing', 'id', new.id, 'cat', 'elan'));
  end if;
  return null;
end $$;
drop trigger if exists listing_after on listings;
create trigger listing_after after insert or update on listings for each row execute function public.listing_after();

drop policy if exists listings_read on listings;
create policy listings_read on listings for select using (
  (status = 'active' and (expires_at is null or expires_at > now())) or owner_id = auth.uid() or public.is_admin());
drop policy if exists listings_insert on listings;
create policy listings_insert on listings for insert with check (auth.uid() is not null);
drop policy if exists listings_update on listings;
create policy listings_update on listings for update using (owner_id = auth.uid() or public.is_admin());
drop policy if exists listings_delete on listings;
create policy listings_delete on listings for delete using (owner_id = auth.uid() or public.is_admin());

create table if not exists listing_favorites (
  user_id uuid not null references profiles(id) on delete cascade,
  listing_id bigint not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
alter table listing_favorites enable row level security;
drop policy if exists lf_own on listing_favorites;
create policy lf_own on listing_favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on listing_favorites to authenticated;

create or replace function public.listing_fav(p_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_on boolean;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if exists (select 1 from listing_favorites where user_id = auth.uid() and listing_id = p_id) then
    delete from listing_favorites where user_id = auth.uid() and listing_id = p_id; v_on := false;
  else
    insert into listing_favorites(user_id, listing_id) values (auth.uid(), p_id); v_on := true;
  end if;
  perform public.sys_on();
  update listings set fav_count = (select count(*) from listing_favorites where listing_id = p_id) where id = p_id;
  return v_on;
end $$;
grant execute on function public.listing_fav(bigint) to authenticated;

create or replace function public.listing_view(p_id bigint) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  perform public.sys_on();
  update listings set views = views + 1 where id = p_id and status = 'active'
     and owner_id is distinct from auth.uid() returning views into v;
  return coalesce(v, (select views from listings where id = p_id));
end $$;
grant execute on function public.listing_view(bigint) to authenticated;

-- admin: təsdiq / rədd / müddət
create or replace function public.admin_listing(p_id bigint, p_action text, p_days int default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if p_action = 'approve' then
    update listings set status = 'active', reject_note = null,
      expires_at = case when p_days is not null then now() + make_interval(days => greatest(1, p_days)) else expires_at end
     where id = p_id;
  elsif p_action = 'reject' then
    update listings set status = 'rejected', reject_note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
  elsif p_action = 'hide' then
    update listings set status = 'closed' where id = p_id;
  elsif p_action = 'extend' then
    update listings set status = 'active',
      expires_at = greatest(coalesce(expires_at, now()), now()) + make_interval(days => greatest(1, coalesce(p_days, 30)))
     where id = p_id;
  else raise exception 'Naməlum əməliyyat';
  end if;
  perform public.log_admin('listing_' || p_action, p_id::text, jsonb_build_object('days', p_days));
end $$;
grant execute on function public.admin_listing(bigint, text, int, text) to authenticated;

-- ═══ 4. Yolüstü: A → B, bu saatda gedirəm / yer axtarıram ═══
create table if not exists rides (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  kind text not null default 'offer' check (kind in ('offer', 'need')),
  from_text text not null,
  to_text text not null,
  depart_at timestamptz not null,
  seats int not null default 1 check (seats between 1 and 8),
  taken int not null default 0,
  note text,
  status text not null default 'open' check (status in ('open', 'full', 'cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists rides_depart on rides(depart_at);
create table if not exists ride_joins (
  ride_id bigint not null references rides(id) on delete cascade,
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  note text,
  created_at timestamptz not null default now(),
  primary key (ride_id, user_id)
);
alter table rides enable row level security;
alter table ride_joins enable row level security;
drop policy if exists rides_read on rides;
create policy rides_read on rides for select using (auth.uid() is not null and (depart_at > now() - interval '1 hour' or user_id = auth.uid() or public.is_admin()));
drop policy if exists rides_ins on rides;
create policy rides_ins on rides for insert with check (user_id = auth.uid());
drop policy if exists rides_upd on rides;
create policy rides_upd on rides for update using (user_id = auth.uid() or public.is_admin());
drop policy if exists rides_del on rides;
create policy rides_del on rides for delete using (user_id = auth.uid() or public.is_admin());
drop policy if exists rj_read on ride_joins;
create policy rj_read on ride_joins for select using (
  user_id = auth.uid() or exists (select 1 from rides r where r.id = ride_id and r.user_id = auth.uid()) or public.is_admin());
grant select, insert, update, delete on rides to authenticated;
grant select on ride_joins to authenticated;
grant usage, select on sequence rides_id_seq to authenticated;

create or replace function public.ride_guard() returns trigger language plpgsql as $$
begin
  new.from_text := left(trim(new.from_text), 80); new.to_text := left(trim(new.to_text), 80);
  if new.from_text = '' or new.to_text = '' then raise exception 'Haradan və haraya yazın'; end if;
  if tg_op = 'INSERT' then
    new.taken := 0; new.status := 'open';
    if new.depart_at < now() - interval '10 minutes' then raise exception 'Vaxt keçmişdə ola bilməz'; end if;
    if new.depart_at > now() + interval '7 days' then raise exception 'Ən çoxu 7 gün qabağa'; end if;
    if (select count(*) from rides where user_id = new.user_id and depart_at > now() and status = 'open') >= 5 then
      raise exception 'Eyni vaxtda ən çoxu 5 aktiv yolüstü';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ride_guard on rides;
create trigger ride_guard before insert or update on rides for each row execute function public.ride_guard();

-- qoşul / imtina / qəbul et
create or replace function public.ride_join(p_ride bigint, p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
declare r rides; v_name text;
begin
  select * into r from rides where id = p_ride;
  if r.id is null or r.status = 'cancelled' or r.depart_at < now() - interval '15 minutes' then raise exception 'Bu yolüstü artıq aktiv deyil'; end if;
  if r.user_id = auth.uid() then raise exception 'Öz yolüstünüzə qoşula bilməzsiniz'; end if;
  insert into ride_joins(ride_id, user_id, status, note) values (p_ride, auth.uid(), 'pending', nullif(trim(coalesce(p_note, '')), ''))
    on conflict (ride_id, user_id) do update set status = 'pending', note = excluded.note, created_at = now();
  select full_name into v_name from profiles where id = auth.uid();
  perform public.notify_users(array[r.user_id],
    case r.kind when 'offer' then '🚗 Yolüstünüzə qoşulmaq istəyir' else '🚗 Sizi aparmaq istəyir' end,
    coalesce(v_name, 'Qonşu') || ': ' || r.from_text || ' → ' || r.to_text,
    jsonb_build_object('screen', 'ride', 'id', p_ride, 'cat', 'community'));
  return 'pending';
end $$;

create or replace function public.ride_answer(p_ride bigint, p_user uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r rides;
begin
  select * into r from rides where id = p_ride;
  if r.user_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  update ride_joins set status = case when p_ok then 'accepted' else 'declined' end where ride_id = p_ride and user_id = p_user;
  update rides set taken = (select count(*) from ride_joins where ride_id = p_ride and status = 'accepted') where id = p_ride;
  update rides set status = case when taken >= seats and kind = 'offer' then 'full' else 'open' end where id = p_ride and status <> 'cancelled';
  perform public.notify_users(array[p_user],
    case when p_ok then '✅ Yolüstü təsdiqləndi' else 'Yolüstü: yer qalmadı' end,
    r.from_text || ' → ' || r.to_text || ' · ' || to_char(r.depart_at at time zone 'Asia/Baku', 'DD.MM HH24:MI'),
    jsonb_build_object('screen', 'ride', 'id', p_ride, 'cat', 'community'));
end $$;

create or replace function public.ride_leave(p_ride bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update ride_joins set status = 'cancelled' where ride_id = p_ride and user_id = auth.uid();
  update rides set taken = (select count(*) from ride_joins where ride_id = p_ride and status = 'accepted'),
                   status = case when status = 'full' then 'open' else status end
   where id = p_ride;
end $$;

-- siyahı: sürücünün/sərnişinin adı, binası, mənim statusum
create or replace function public.rides_feed() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.depart_at), '[]'::json) from (
    select r.*, p.full_name, p.avatar_url, p.building_id, p.area_id,
      case when r.user_id = auth.uid() or exists (select 1 from ride_joins j where j.ride_id = r.id and j.user_id = auth.uid() and j.status = 'accepted')
           then p.phone end as phone,
      (select status from ride_joins j where j.ride_id = r.id and j.user_id = auth.uid()) as my_status,
      case when r.user_id = auth.uid() then
        (select coalesce(json_agg(json_build_object('user_id', j.user_id, 'status', j.status, 'note', j.note,
                 'full_name', q.full_name, 'phone', case when j.status in ('pending', 'accepted') then q.phone end) order by j.created_at), '[]'::json)
           from ride_joins j join profiles q on q.id = j.user_id where j.ride_id = r.id and j.status <> 'cancelled')
      end as joins
    from rides r join profiles p on p.id = r.user_id
    where r.status <> 'cancelled' and r.depart_at > now() - interval '30 minutes'
  ) x;
$$;
grant execute on function public.ride_join(bigint, text), public.ride_answer(bigint, uuid, boolean),
  public.ride_leave(bigint), public.rides_feed() to authenticated;

-- ═══ 5. "Su gəldi" — ilk qonşu qeyd edən kimi binaya xəbər ═══
create or replace function public.incident_restored_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(old.restored_count, 0) = 0 and new.restored_count >= 1 and new.status = 'active' then
    perform public.notify_users(
      array(select u from unnest(public.audience(case new.scope when 'global' then 'all' else new.scope end, new.area_id, new.building_id)) u
             where u <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000')),
      case new.kind when 'su' then '💧 Su gəldi?' when 'isiq' then '⚡ İşıq gəldi?' when 'qaz' then '🔥 Qaz gəldi?'
                    else '✅ Problem həll olunub?' end,
      'Qonşunuz bərpa olunduğunu bildirdi. Sizdə də gəlibsə, tətbiqdə "Gəldi" düyməsini basın.',
      jsonb_build_object('screen', 'incident', 'id', new.id));
  end if;
  return null;
end $$;
drop trigger if exists incident_restored_notify on incidents;
create trigger incident_restored_notify after update of restored_count on incidents
  for each row execute function public.incident_restored_notify();

-- ═══ 6. Nömrə kitabçada varsa — "xidmət göstərirsiniz?" ═══
create or replace function public.my_phonebook_match() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', b.id, 'name', b.name, 'description', b.description,
                           'service_category_id', b.service_category_id, 'category_id', b.category_id)
    from phonebook b, profiles me
   where me.id = auth.uid() and coalesce(me.is_pro, false) = false
     and not exists (select 1 from pros where user_id = me.id)
     and b.is_active and b.owner_id is null
     and length(regexp_replace(coalesce(me.phone, ''), '\D', '', 'g')) >= 9
     and (right(regexp_replace(coalesce(b.phone, ''), '\D', '', 'g'), 9) = right(regexp_replace(me.phone, '\D', '', 'g'), 9)
       or right(regexp_replace(coalesce(b.phone2, ''), '\D', '', 'g'), 9) = right(regexp_replace(me.phone, '\D', '', 'g'), 9)
       or right(regexp_replace(coalesce(b.whatsapp, ''), '\D', '', 'g'), 9) = right(regexp_replace(me.phone, '\D', '', 'g'), 9))
   limit 1;
$$;
grant execute on function public.my_phonebook_match() to authenticated;

-- ═══ 7. Usta profili: instagram, portfolio ═══
alter table pros add column if not exists instagram text;
alter table pros add column if not exists portfolio text[] not null default '{}';
alter table pros add column if not exists phonebook_id int references phonebook(id) on delete set null;

create or replace function public.pro_portfolio_guard() returns trigger language plpgsql as $$
declare v_max int;
begin
  v_max := case when new.boost_until is not null and new.boost_until > now() then 20 else 6 end;
  if coalesce(array_length(new.portfolio, 1), 0) > v_max and not public.is_admin() then
    raise exception 'Ən çoxu % iş şəkli (PRO ustalar 20)', v_max;
  end if;
  new.instagram := nullif(regexp_replace(trim(coalesce(new.instagram, '')), '^(https?://)?(www\.)?instagram\.com/|^@', ''), '');
  return new;
end $$;
drop trigger if exists pro_portfolio_guard on pros;
create trigger pro_portfolio_guard before insert or update on pros for each row execute function public.pro_portfolio_guard();

-- ═══ 8. Avtomatik təmizlik: vaxtı keçən elanlar və yolüstülər ═══
create or replace function public.housekeeping_v17() returns json
language plpgsql security definer set search_path = public as $$
declare v_l int; v_r int;
begin
  perform public.sys_on();
  update listings set status = 'closed' where status = 'active' and expires_at is not null and expires_at < now();
  get diagnostics v_l = row_count;
  delete from rides where depart_at < now() - interval '6 hours';
  get diagnostics v_r = row_count;
  return json_build_object('listings_closed', v_l, 'rides_deleted', v_r);
end $$;

do $$ begin
  perform cron.unschedule('mida_v17') where exists (select 1 from cron.job where jobname = 'mida_v17');
  perform cron.schedule('mida_v17', '*/30 * * * *', 'select public.housekeeping_v17()');
exception when others then raise notice 'pg_cron yoxdur: %', sqlerrm;
end $$;

-- admin sayğacları: təsdiq gözləyən elan və obyektlər
create or replace function public.admin_pending_v17() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'listings', (select count(*) from listings where status = 'pending'),
    'places', (select count(*) from places where review_status = 'pending'))
  where public.is_admin();
$$;
grant execute on function public.admin_pending_v17() to authenticated;

-- usta öz instagram/portfolio-sunu yeniləyir (+ kitabçadakı qeydinə bağlanır)
create or replace function public.pro_profile_extra(p_instagram text, p_portfolio text[], p_phonebook int default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_me profiles;
begin
  select * into v_me from profiles where id = auth.uid();
  if not exists (select 1 from pros where user_id = auth.uid()) then raise exception 'Əvvəlcə xidmət profilini yaradın'; end if;
  update pros set instagram = p_instagram, portfolio = coalesce(p_portfolio, '{}'),
                  phonebook_id = coalesce(p_phonebook, phonebook_id), updated_at = now()
   where user_id = auth.uid();
  if p_phonebook is not null then
    update phonebook set owner_id = auth.uid()
     where id = p_phonebook and owner_id is null
       and right(regexp_replace(coalesce(phone, '') || ' ' , '\D', '', 'g'), 9) = right(regexp_replace(coalesce(v_me.phone, ''), '\D', '', 'g'), 9);
  end if;
end $$;
grant execute on function public.pro_profile_extra(text, text[], int) to authenticated;
