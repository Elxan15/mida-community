-- v1.26: səviyyə = yalnız titul · Bonus dükanı · sorğuda şərh/bəyənmə/baxış · heyvan asistan

-- heyvan asistan sütunları (aşağıdakı funksiyalar istifadə edir)
alter table profiles add column if not exists buddy_pet_id bigint references pets(id) on delete set null;
alter table profiles add column if not exists buddy_push boolean not null default true;

-- ═════════ 1. Səviyyələr yalnız titul: imtiyazlar götürülür ═════════
drop trigger if exists event_trust on events;

create or replace function public.guard_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  if tg_op = 'INSERT' then
    if not public.is_admin() and not public.is_sys() then
      select * into me from profiles where id = auth.uid();
      new.author_id := auth.uid(); new.pinned := false; new.helper_id := null;
      new.likes_count := 0; new.comments_count := 0;
      new.status := case when public.auto_on('post_approval') then 'pending' else 'active' end;
      -- bonus dükanından alınmış «təsdiqsiz paylaşım» bileti
      if new.status = 'pending' and coalesce(me.skip_tickets, 0) > 0 then
        perform public.sys_on();
        update profiles set skip_tickets = skip_tickets - 1 where id = me.id;
        new.status := 'active';
      end if;
      new.mod_note := null; new.reviewed_by := null; new.reviewed_at := null;
      new.area_id := coalesce(new.area_id, me.area_id); new.building_id := coalesce(new.building_id, me.building_id);
    end if;
  else
    if not public.is_admin() and not public.is_sys() then
      new.author_id := old.author_id; new.pinned := old.pinned; new.helper_id := old.helper_id;
      new.likes_count := old.likes_count; new.comments_count := old.comments_count; new.kind := old.kind;
      new.mod_note := old.mod_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
      new.pinned_until := old.pinned_until;
      if new.status in ('hidden', 'active') and old.status in ('hidden', 'pending') then new.status := old.status; end if;
      if new.status = 'hidden' then new.status := old.status; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

-- hədiyyə alınan bonus səviyyəyə sayılmır (səviyyə yalnız öz əməyinlə qalxır)
create or replace function public.trg_points_earned() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.delta > 0 and coalesce(new.ref, '') not like 'gift:%' and coalesce(new.ref, '') not like 'refund:%' then
    update profiles set points_earned = points_earned + new.delta where id = new.user_id;
  end if;
  return null;
end $$;

create or replace function public.trg_trust_up() returns trigger
language plpgsql security definer set search_path = public as $$
declare c jsonb := public.trust_cfg(); o int; n int;
begin
  if new.trust_override is not null then return null; end if;
  o := case when old.points_earned >= (c ->> 'l3')::int then 3 when old.points_earned >= (c ->> 'l2')::int then 2 when old.points_earned >= (c ->> 'l1')::int then 1 else 0 end;
  n := case when new.points_earned >= (c ->> 'l3')::int then 3 when new.points_earned >= (c ->> 'l2')::int then 2 when new.points_earned >= (c ->> 'l1')::int then 1 else 0 end;
  if n > o then
    perform public.notify_users(array[new.id],
      case n when 1 then '🤝 Yeni titul: Etibarlı qonşu' when 2 then '⭐ Yeni titul: Fəal qonşu' else '👑 Yeni titul: MİDA əfsanəsi' end,
      'Təbriklər! Titulunuz profilinizdə görünür', jsonb_build_object('screen', 'points', 'cat', 'bonus'));
  end if;
  return null;
end $$;

-- ═════════ 2. Bonus dükanı ═════════
alter table profiles add column if not exists frame text;
alter table profiles add column if not exists owned_frames text[] not null default '{}';
alter table profiles add column if not exists premium_until timestamptz;
alter table profiles add column if not exists skip_tickets int not null default 0;
alter table posts add column if not exists pinned_until timestamptz;
alter table pets add column if not exists star_until timestamptz;

create table if not exists shop_items (
  key     text primary key,
  section text not null,
  emoji   text not null,
  title   text not null,
  sub     text not null,
  price   int not null check (price >= 0),
  active  boolean not null default true,
  sort    int not null default 0
);
insert into shop_items(key, section, emoji, title, sub, price, sort) values
  ('premium',        'look',  '💎', 'MİDA Premium',              '30 gün: adınızın yanında 💎, qızılı çərçivə, profil önə çıxır', 3000, 10),
  ('frame_gold',     'look',  '🟡', 'Qızılı çərçivə',            'Profil şəklinizin ətrafında parlaq qızılı halqa', 500, 20),
  ('frame_flower',   'look',  '🌸', 'Bahar çərçivəsi',           'Çəhrayı-yaşıl, Novruz ruhunda', 500, 21),
  ('frame_ocean',    'look',  '🌊', 'Xəzər çərçivəsi',           'Mavi dalğa rəngləri', 500, 22),
  ('frame_fire',     'look',  '🔥', 'Alov çərçivəsi',            'Narıncı-qırmızı, gözə dəyən', 800, 23),
  ('frame_night',    'look',  '🌙', 'Gecə Bakısı',               'Bənövşəyi-tünd, sakit və zərif', 800, 24),
  ('pet_star',       'look',  '⭐', 'Heyvanıma ulduz',           '7 gün qalereyada ən yuxarıda və ulduzla', 400, 30),
  ('push_building',  'voice', '📣', 'Binaya bildiriş',           'Yazdığınız mesaj binanızdakı hər kəsin telefonuna düşür (gündə 1)', 1500, 40),
  ('pin_post',       'voice', '📌', 'Yazını yuxarıda saxla',     'İcma yazınız 24 saat lentin başında qalır', 800, 41),
  ('skip_ticket',    'voice', '🎫', 'Təsdiqsiz paylaşım bileti', 'Növbəti icma yazınız admin təsdiqini gözləmədən çıxır', 1000, 42),
  ('incident_now',   'voice', '🚨', 'Problemi dərhal təsdiqlə',  'Bildirdiyiniz problem qonşuları gözləmədən təsdiqlənir və hamıya bildiriş gedir', 2500, 43),
  ('poll',           'voice', '🗳', 'Sorğu açmaq',               'Binanız və ya bütün kompleks üçün öz sorğunuz', 2000, 44),
  ('gift',           'kind',  '🙏', 'Qonşuya təşəkkür',          'Kömək edən qonşuya öz bonusunuzdan hədiyyə edin', 0, 50)
on conflict (key) do nothing;

create table if not exists shop_purchases (
  id         bigserial primary key,
  user_id    uuid not null references profiles(id) on delete cascade,
  item       text not null,
  price      int not null,
  target     text,
  created_at timestamptz not null default now()
);
create index if not exists shop_purchases_user_idx on shop_purchases(user_id, created_at desc);
alter table shop_items enable row level security;
alter table shop_purchases enable row level security;
drop policy if exists shop_items_read on shop_items;
create policy shop_items_read on shop_items for select using (true);
drop policy if exists shop_purchases_own on shop_purchases;
create policy shop_purchases_own on shop_purchases for select using (user_id = auth.uid() or public.is_admin());

-- qorunan sütunlar: bonus, səviyyə, dükan əşyaları
create or replace function public.guard_trust_cols() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_sys() and not coalesce(public.is_admin(), false) then
    new.points_earned := old.points_earned;
    new.trust_override := old.trust_override;
    new.tour_sent_at := old.tour_sent_at;
    new.owned_frames := old.owned_frames;
    new.premium_until := old.premium_until;
    new.skip_tickets := old.skip_tickets;
    if old.tour_done_at is not null then new.tour_done_at := old.tour_done_at; end if;
    -- çərçivəni yalnız alınmışlardan seçmək olar
    if new.frame is not null and not (new.frame = any(old.owned_frames)) then new.frame := old.frame; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_trust_cols on profiles;
create trigger guard_trust_cols before update on profiles for each row execute function public.guard_trust_cols();

create or replace function public.my_shop() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'points', p.points, 'frame', p.frame, 'owned_frames', p.owned_frames, 'premium_until', p.premium_until, 'skip_tickets', p.skip_tickets,
    'level', public.trust_level(p.id),
    'items', (select json_agg(row_to_json(i) order by i.sort) from shop_items i where i.active),
    'pushed_today', exists (select 1 from shop_purchases s where s.user_id = p.id and s.item = 'push_building' and s.created_at > now() - interval '20 hours'),
    'history', coalesce((select json_agg(json_build_object('item', s.item, 'price', s.price, 'at', s.created_at) order by s.created_at desc)
                           from (select * from shop_purchases where user_id = p.id order by created_at desc limit 20) s), '[]'::json))
  from profiles p where p.id = auth.uid();
$$;
grant execute on function public.my_shop() to authenticated;

-- profil görünüşü (çərçivə, premium, titul) — başqa sakinin profili üçün də
create or replace function public.user_look(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('frame', p.frame, 'premium', coalesce(p.premium_until > now(), false), 'level', public.trust_level(p.id))
    from profiles p where p.id = p_user;
$$;
grant execute on function public.user_look(uuid) to authenticated;

create or replace function public.set_frame(p_frame text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set frame = case when p_frame is null or p_frame = any(owned_frames) or (p_frame = 'premium' and premium_until > now()) then p_frame else frame end
   where id = auth.uid();
end $$;
grant execute on function public.set_frame(text) to authenticated;

create or replace function public.shop_buy(p_item text, p jsonb default '{}'::jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare me profiles; it shop_items; v_price int; v_target text; v_n int; v_to profiles; v_inc incidents; v_users uuid[]; v_text text;
begin
  select * into me from profiles where id = auth.uid() and status = 'active' for update;
  if me.id is null then raise exception 'Daxil olun'; end if;
  select * into it from shop_items where key = p_item and active;
  if it.key is null then raise exception 'Bu məhsul hazırda satılmır'; end if;
  v_price := it.price;
  if p_item = 'gift' then
    v_price := coalesce((p ->> 'amount')::int, 0);
    if v_price < 10 then raise exception 'Ən azı 10 bonus'; end if;
    if (select coalesce(sum(price), 0) from shop_purchases where user_id = me.id and item = 'gift' and created_at > now() - interval '1 day') + v_price > 1000 then
      raise exception 'Gündə ən çoxu 1000 bonus hədiyyə etmək olar';
    end if;
  end if;
  if p_item = 'poll' then raise exception 'Sorğunu «Sorğu aç» səhifəsindən açın'; end if;
  if me.points < v_price then raise exception 'Bonus çatmır: % lazımdır, sizdə %', v_price, me.points; end if;

  perform public.sys_on();
  if p_item like 'frame_%' then
    if p_item = any(me.owned_frames) then raise exception 'Bu çərçivə artıq sizindir'; end if;
    update profiles set owned_frames = array_append(owned_frames, p_item), frame = p_item where id = me.id;
    v_target := p_item;
  elsif p_item = 'premium' then
    update profiles set premium_until = greatest(coalesce(premium_until, now()), now()) + interval '30 days',
           owned_frames = case when 'frame_gold' = any(owned_frames) then owned_frames else array_append(owned_frames, 'frame_gold') end,
           frame = coalesce(frame, 'frame_gold')
     where id = me.id;
  elsif p_item = 'pet_star' then
    update pets set star_until = greatest(coalesce(star_until, now()), now()) + interval '7 days'
     where id = (p ->> 'pet_id')::bigint and owner_id = me.id and not hidden;
    if not found then raise exception 'Heyvanı seçin'; end if;
    v_target := p ->> 'pet_id';
  elsif p_item = 'push_building' then
    v_text := left(trim(coalesce(p ->> 'text', '')), 200);
    if length(v_text) < 10 then raise exception 'Mesajı yazın (ən azı 10 hərf)'; end if;
    if me.building_id is null then raise exception 'Profilinizdə bina seçilməyib'; end if;
    if exists (select 1 from shop_purchases where user_id = me.id and item = 'push_building' and created_at > now() - interval '20 hours') then
      raise exception 'Binaya bildirişi gündə bir dəfə göndərmək olar';
    end if;
    perform public.notify_users(array(select id from profiles where status = 'active' and building_id = me.building_id and id <> me.id),
      '📣 ' || coalesce(public.first_name_of(me.id), 'Qonşunuz') || ' (' || coalesce((select name from buildings where id = me.building_id), 'binanız') || ')',
      v_text, jsonb_build_object('screen', 'user', 'id', me.id, 'cat', 'building'));
    v_target := v_text;
  elsif p_item = 'pin_post' then
    update posts set pinned = true, pinned_until = now() + interval '24 hours'
     where id = (p ->> 'post_id')::bigint and author_id = me.id and status = 'active';
    if not found then raise exception 'Yazını seçin (yalnız dərc olunmuş öz yazınız)'; end if;
    v_target := p ->> 'post_id';
  elsif p_item = 'skip_ticket' then
    update profiles set skip_tickets = skip_tickets + 1 where id = me.id;
  elsif p_item = 'incident_now' then
    select * into v_inc from incidents where id = (p ->> 'incident_id')::bigint and created_by = me.id and status = 'pending';
    if v_inc.id is null then raise exception 'Təsdiq gözləyən öz probleminizi seçin'; end if;
    update incidents set status = 'active', approved_at = now() where id = v_inc.id;
    v_users := public.audience(case v_inc.scope when 'global' then 'all' else v_inc.scope end, v_inc.area_id, v_inc.building_id);
    perform public.notify_users(v_users, '⚠️ ' || coalesce(v_inc.title, public.incident_label(v_inc.kind)), coalesce(v_inc.note, ''),
      jsonb_build_object('screen', 'incident', 'id', v_inc.id));
    perform public.notify_admins('🚨 Problem bonusla təsdiqləndi', coalesce(public.first_name_of(me.id), 'Sakin') || ': ' || coalesce(v_inc.title, public.incident_label(v_inc.kind)),
      jsonb_build_object('screen', 'incident', 'id', v_inc.id, 'cat', 'system'));
    v_target := v_inc.id::text;
  elsif p_item = 'gift' then
    select * into v_to from profiles where id = (p ->> 'user_id')::uuid and status = 'active';
    if v_to.id is null or v_to.id = me.id then raise exception 'Qonşunu seçin'; end if;
    perform public.give_points(v_to.id, v_price, 'Hədiyyə: ' || coalesce(public.first_name_of(me.id), 'qonşu'), 'gift:' || me.id);
    perform public.notify_users(array[v_to.id], '🙏 ' || coalesce(public.first_name_of(me.id), 'Qonşunuz') || ' sizə ' || v_price || ' bonus hədiyyə etdi',
      coalesce(nullif(left(trim(coalesce(p ->> 'note', '')), 120), ''), 'Təşəkkür əlaməti olaraq ❤️'), jsonb_build_object('screen', 'points', 'cat', 'bonus'));
    v_target := v_to.id::text;
  else
    raise exception 'Naməlum məhsul';
  end if;

  if v_price > 0 then
    perform public.give_points(me.id, -v_price, case when p_item = 'gift' then 'Qonşuya hədiyyə' else 'Bonus dükanı: ' || it.title end, 'shop:' || p_item);
  end if;
  insert into shop_purchases(user_id, item, price, target) values (me.id, p_item, v_price, v_target);
  return public.my_shop();
end $$;
grant execute on function public.shop_buy(text, jsonb) to authenticated;

create or replace function public.admin_shop() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object(
    'items', (select json_agg(row_to_json(i) order by i.sort) from shop_items i),
    'sold', (select json_object_agg(item, n) from (select item, count(*) n from shop_purchases group by item) x),
    'recent', coalesce((select json_agg(json_build_object('item', s.item, 'price', s.price, 'target', s.target, 'at', s.created_at,
                          'user', public.pet_owner_json(s.user_id)) order by s.created_at desc)
                        from (select * from shop_purchases order by created_at desc limit 40) s), '[]'::json));
end $$;
grant execute on function public.admin_shop() to authenticated;

create or replace function public.admin_shop_set(p_key text, p_price int, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  update shop_items set price = greatest(0, least(100000, coalesce(p_price, price))), active = coalesce(p_active, active) where key = p_key;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'shop_set', p_key, jsonb_build_object('price', p_price, 'active', p_active));
end $$;
grant execute on function public.admin_shop_set(text, int, boolean) to authenticated;

-- sorğu: səviyyə şərti yoxdur, qiyməti dükandan (default 2000)
create or replace function public.poll_create(p_question text, p_options text[], p_scope text default 'building', p_days int default 3) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_cost int := coalesce((select price from shop_items where key = 'poll' and active), -1); v_opts text[]; v_id bigint; v_admin boolean := public.is_admin();
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if not v_admin and (v_cost < 0 or not public.module_on('polls')) then raise exception 'Sorğu açmaq hazırda mümkün deyil'; end if;
  if length(trim(coalesce(p_question, ''))) < 8 then raise exception 'Sualı tam yazın'; end if;
  v_opts := array(select left(trim(x), 60) from unnest(p_options) x where length(trim(x)) > 0);
  if coalesce(array_length(v_opts, 1), 0) < 2 or array_length(v_opts, 1) > 6 then raise exception '2-dən 6-ya qədər variant yazın'; end if;
  if p_scope = 'building' and me.building_id is null then raise exception 'Profilinizdə bina seçilməyib'; end if;
  if not v_admin then
    if me.points < v_cost then raise exception 'Bonus çatmır: % lazımdır, sizdə %', v_cost, me.points; end if;
    if exists (select 1 from polls where created_by = me.id and by_resident and created_at > now() - interval '3 days') then
      raise exception 'Yeni sorğunu 3 gündən bir açmaq olar';
    end if;
  end if;
  insert into polls(question, options, area_id, building_id, closes_at, is_active, created_by, by_resident)
  values (left(trim(p_question), 200), v_opts, null, case when p_scope = 'building' then me.building_id end,
          now() + make_interval(days => greatest(1, least(coalesce(p_days, 3), 14))), true, me.id, not v_admin)
  returning id into v_id;
  if not v_admin and v_cost > 0 then
    perform public.give_points(me.id, -v_cost, 'Bonus dükanı: Sorğu açmaq', 'shop:poll');
    insert into shop_purchases(user_id, item, price, target) values (me.id, 'poll', v_cost, v_id::text);
  end if;
  return v_id;
end $$;
grant execute on function public.poll_create(text, text[], text, int) to authenticated;

-- qalereya: ulduzlu heyvanlar yuxarıda
create or replace function public.pet_json(p pets, p_full boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'species', p.species, 'breed', p.breed, 'sex', p.sex, 'born', p.born, 'color', p.color,
    'traits', p.traits, 'story', p.story, 'marks', p.marks, 'photos', p.photos, 'hidden', p.hidden, 'created_at', p.created_at,
    'star', coalesce(p.star_until > now(), false),
    'buddy', exists (select 1 from profiles o where o.id = p.owner_id and o.buddy_pet_id = p.id),
    'building', (select b.name from buildings b where b.id = p.building_id),
    'owner', public.pet_owner_json(p.owner_id),
    'mine', p.owner_id = auth.uid(),
    'likes', (select count(*) from pet_likes l where l.pet_id = p.id),
    'liked', exists (select 1 from pet_likes l where l.pet_id = p.id and l.user_id = auth.uid()),
    'alert', (select a.id from pet_alerts a where a.pet_id = p.id and a.status in ('pending', 'active') order by a.id desc limit 1))
  || case when p_full and (p.owner_id = auth.uid() or coalesce(public.is_admin(), false))
          then jsonb_build_object('chip', p.chip, 'vaccine_at', p.vaccine_at) else '{}'::jsonb end;
$$;

create or replace function public.pets_list(p_species text default null, p_building int default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_cx int := (select complex_id from profiles where id = auth.uid());
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  return json_build_object(
    'pets', coalesce((select json_agg(public.pet_json(p) order by (p.star_until > now()) is true desc, p.created_at desc) from (
        select * from pets p where not p.hidden and (v_cx is null or p.complex_id is null or p.complex_id = v_cx)
           and (p_species is null or p.species = p_species) and (p_building is null or p.building_id = p_building)
         order by (p.star_until > now()) is true desc, p.created_at desc limit 300) p), '[]'::json),
    'counts', coalesce((select json_object_agg(species, n) from (select species, count(*) n from pets p
         where not p.hidden and (v_cx is null or p.complex_id is null or p.complex_id = v_cx) group by species) x), '{}'::json),
    'alerts', coalesce((select json_agg(public.pet_alert_json(a) order by a.created_at desc) from pet_alerts a
         where a.status = 'active' and a.kind <> 'adopt' and (v_cx is null or a.complex_id is null or a.complex_id = v_cx)), '[]'::json),
    'star', (select public.pet_json(p) from pets p join (select pet_id, count(*) n from pet_likes
               where at > date_trunc('month', now()) group by pet_id) l on l.pet_id = p.id
              where not p.hidden order by l.n desc, p.id limit 1));
end $$;

-- ═════════ 3. Sorğu: baxış, bəyənmə, şərh ═════════
create table if not exists poll_views (poll_id bigint not null references polls(id) on delete cascade, user_id uuid not null references profiles(id) on delete cascade, at timestamptz not null default now(), primary key (poll_id, user_id));
create table if not exists poll_likes (poll_id bigint not null references polls(id) on delete cascade, user_id uuid not null references profiles(id) on delete cascade, at timestamptz not null default now(), primary key (poll_id, user_id));
create table if not exists poll_comments (
  id bigserial primary key, poll_id bigint not null references polls(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade, body text not null check (length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now());
create index if not exists poll_comments_poll_idx on poll_comments(poll_id, created_at);
alter table poll_views enable row level security;
alter table poll_likes enable row level security;
alter table poll_comments enable row level security;

create or replace function public.poll_social(p_poll bigint, p_full boolean default false) returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return null; end if;
  insert into poll_views(poll_id, user_id) values (p_poll, auth.uid()) on conflict do nothing;
  return json_build_object(
    'views', (select count(*) from poll_views where poll_id = p_poll),
    'likes', (select count(*) from poll_likes where poll_id = p_poll),
    'liked', exists (select 1 from poll_likes where poll_id = p_poll and user_id = auth.uid()),
    'comments_count', (select count(*) from poll_comments where poll_id = p_poll),
    'comments', case when p_full then coalesce((select json_agg(json_build_object('id', c.id, 'body', c.body, 'at', c.created_at,
                    'user', public.pet_owner_json(c.user_id), 'mine', c.user_id = auth.uid()) order by c.created_at)
                    from poll_comments c where c.poll_id = p_poll), '[]'::json) end);
end $$;
grant execute on function public.poll_social(bigint, boolean) to authenticated;

create or replace function public.poll_like(p_poll bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_on then insert into poll_likes(poll_id, user_id) values (p_poll, auth.uid()) on conflict do nothing;
  else delete from poll_likes where poll_id = p_poll and user_id = auth.uid(); end if;
end $$;
grant execute on function public.poll_like(bigint, boolean) to authenticated;

create or replace function public.poll_comment(p_poll bigint, p_body text, p_delete bigint default null) returns void
language plpgsql security definer set search_path = public as $$
declare pl polls;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if p_delete is not null then
    delete from poll_comments where id = p_delete and (user_id = auth.uid() or public.is_admin());
    return;
  end if;
  if length(trim(coalesce(p_body, ''))) < 1 then raise exception 'Şərhi yazın'; end if;
  if (select count(*) from poll_comments where user_id = auth.uid() and created_at > now() - interval '1 minute') >= 3 then raise exception 'Bir az gözləyin'; end if;
  select * into pl from polls where id = p_poll;
  if pl.id is null then raise exception 'Sorğu tapılmadı'; end if;
  insert into poll_comments(poll_id, user_id, body) values (p_poll, auth.uid(), left(trim(p_body), 500));
  if pl.by_resident and pl.created_by is distinct from auth.uid() then
    perform public.notify_users(array[pl.created_by], '💬 ' || coalesce(public.first_name_of(auth.uid()), 'Qonşu') || ' sorğunuza şərh yazdı',
      left(trim(p_body), 120), jsonb_build_object('screen', 'poll', 'id', p_poll, 'cat', 'system'));
  end if;
end $$;
grant execute on function public.poll_comment(bigint, text, bigint) to authenticated;

-- ═════════ 4. Heyvan asistan ═════════

create table if not exists pet_care (
  id bigserial primary key, pet_id bigint not null references pets(id) on delete cascade,
  kind text not null, at timestamptz not null default now());
create index if not exists pet_care_pet_idx on pet_care(pet_id, kind, at desc);
create table if not exists pet_buddy_msgs (
  id bigserial primary key, user_id uuid not null references profiles(id) on delete cascade,
  pet_id bigint references pets(id) on delete cascade, kind text not null, body text not null,
  slot text, created_at timestamptz not null default now(), unique (user_id, slot));
create index if not exists pet_buddy_msgs_user_idx on pet_buddy_msgs(user_id, created_at desc);
alter table pet_care enable row level security;
alter table pet_buddy_msgs enable row level security;

-- növə xas cədvəl: [qayğı növü, Bakı saatı]
create or replace function public.buddy_schedule(p_species text) returns table(kind text, h int)
language sql immutable as $$
  select x.k, x.h from (values
    ('dog', 'food', 8), ('dog', 'walk', 9), ('dog', 'water', 13), ('dog', 'play', 17), ('dog', 'food', 19), ('dog', 'walk', 21),
    ('cat', 'food', 8), ('cat', 'water', 12), ('cat', 'litter', 16), ('cat', 'food', 19), ('cat', 'play', 21),
    ('bird', 'food', 8), ('bird', 'water', 11), ('bird', 'talk', 15), ('bird', 'cage', 18),
    ('fish', 'food', 9), ('fish', 'food', 19), ('fish', 'tank', 12),
    ('rabbit', 'food', 8), ('rabbit', 'water', 12), ('rabbit', 'play', 17), ('rabbit', 'food', 19),
    ('hamster', 'food', 20), ('hamster', 'water', 10), ('hamster', 'cage', 16),
    ('turtle', 'food', 10), ('turtle', 'sun', 13), ('turtle', 'water', 18),
    ('other', 'food', 9), ('other', 'water', 13), ('other', 'food', 19)
  ) as x(s, k, h) where x.s = coalesce(p_species, 'other') or (x.s = 'other' and coalesce(p_species, 'other') not in ('dog', 'cat', 'bird', 'fish', 'rabbit', 'hamster', 'turtle'));
$$;

-- heyvanın «səsi»: növ və vəziyyətə görə təsadüfi cümlə
create or replace function public.buddy_line(p_species text, p_kind text, p_name text) returns text
language plpgsql volatile as $$
declare a text[]; s text := coalesce(p_species, 'other');
begin
  a := case p_kind
    when 'food' then case s
      when 'dog' then array['Hav! Qarnım quruldayır 🍖 Yeməyimi verərsən?', 'Kasama bax… boşdur 🥺 Yemək vaxtıdır!', 'Hav-hav! Mətbəxdən gələn iy məni dəli edir 🍗']
      when 'cat' then array['Miyav… acmışam 🐟 Kasam boşdur!', 'Mrrr… yeməyimi gecikdirmə, yoxsa divanı cızaram 😼', 'Miyav! Bu gün balıqlı yem olsa, çox sevinərəm 🐟']
      when 'bird' then array['Cik-cik! Dən vaxtıdır 🌾', 'Cik! Qəfəsimdəki dən qurtarıb 🥺', 'Bir az meyvə versən, sənə mahnı oxuyaram 🍎🎶']
      when 'fish' then array['Blup-blup… akvariumun üstünə gəl, yem vaxtıdır 🐠', 'Yuxarı üzürəm — deməli acmışam 🫧']
      when 'rabbit' then array['Kök verərsən? 🥕 Qulaqlarım gözləyir!', 'Ot və kök vaxtıdır 🌿🥕']
      when 'hamster' then array['Yanaqlarım boşdur 🐹 Dən ver!', 'Gecə qaçışından əvvəl yemək lazımdır 🌰']
      when 'turtle' then array['Yavaş-yavaş… amma acmışam 🥬', 'Bir yarpaq salat? 🥗']
      else array['Acmışam 🍽 Yeməyimi verərsən?'] end
    when 'water' then case s
      when 'cat' then array['Suyum təzə deyil, miyav 💧', 'Kranın altından su içmək istəyirəm… yoxsa kasama təzə su tökərsən? 💧']
      when 'dog' then array['Hav! Su kasam boşdur 💧', 'Çox qaçdım, susadım 💦']
      else array['Təzə su vaxtıdır 💧', 'Susamışam 💦'] end
    when 'walk' then case s
      when 'dog' then array['Qapının yanında oturmuşam… gəzməyə çıxaq? 🦮', 'Hav-hav! Parkda dostlarım məni gözləyir 🌳', 'Qayışımı gətirdim, hazıram! 🐾']
      else array['Bir az gəzək? 🐾'] end
    when 'play' then case s
      when 'cat' then array['Lazer işığı haradadır? Oynamaq istəyirəm 🔴', 'Saplı oyuncağı tərpət, tutacam! 🧶', 'Gecə 21:00 — mənim dəli qaçış saatımdır 😼']
      when 'dog' then array['Topu at, gətirim! 🎾', 'Oynamaq istəyirəm! Sən də gəl 🐶']
      when 'rabbit' then array['Bir az tullanmaq istəyirəm, məni qəfəsdən çıxar 🐰']
      else array['Oynayaq? 🎈'] end
    when 'litter' then array['Lotokumu təmizləsən, çox minnətdar olaram 🙏🐾', 'Miyav… tualetim təmiz olmayanda əsəbiləşirəm 😾']
    when 'cage' then array['Evimi təmizləsən, daha gözəl oxuyaram ✨', 'Qəfəsimi təmizləmək vaxtıdır 🧹']
    when 'tank' then array['Suyumu yoxla — təmizdir? 🫧', 'Bu həftə akvariumun suyunu dəyişək? 🐠']
    when 'talk' then array['Cik-cik! Mənimlə danış, yeni söz öyrənmək istəyirəm 🦜', 'Bu gün mahnı oxumaq həvəsindəyəm 🎶']
    when 'sun' then array['Bir az günəş (və ya lampa) altında isinmək istəyirəm ☀️']
    when 'vaccine' then array['Peyvəndimin vaxtı yaxınlaşır 💉 Baytara yazılaq?', 'Son peyvəndimdən təxminən bir il keçib — baytar vaxtıdır 🏥']
    when 'birthday' then array['🎂 Bu gün mənim ad günümdür! Bir dad-tad gözləyirəm 🎁']
    when 'thanks' then case s
      when 'dog' then array['Hav-hav! Sən ən yaxşı sahibsən 🐶❤️', 'Quyruğumu yelləyirəm — təşəkkürlər! 🐾']
      when 'cat' then array['Mrrr… mırıldayıram, deməli razıyam 😽', 'Miyav. Yaxşı, bu dəfə səni bağışladım 😼❤️']
      when 'bird' then array['Cik-cik-cik! Sənin üçün mahnı oxuyuram 🎶']
      when 'fish' then array['Blup! Sevincdən fırlanıram 🐠']
      else array['Təşəkkürlər! ❤️'] end
    else array['Salam! 🐾'] end;
  return a[1 + floor(random() * array_length(a, 1))::int];
end $$;

create or replace function public.buddy_set(p_pet bigint, p_push boolean default null) returns json
language plpgsql security definer set search_path = public as $$
declare pt pets;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if p_pet is not null then
    select * into pt from pets where id = p_pet and owner_id = auth.uid();
    if pt.id is null then raise exception 'Heyvan tapılmadı'; end if;
  end if;
  update profiles set buddy_pet_id = p_pet, buddy_push = coalesce(p_push, buddy_push) where id = auth.uid();
  if p_pet is not null then
    insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot)
    values (auth.uid(), p_pet, 'hello', case pt.species when 'dog' then 'Hav! 🐶 Mən ' || pt.name || '. Bundan sonra sənin asistanınam — həm suallarına cavab verəcəm, həm də vaxtında «acmışam», «gəzməyə çıxaq» deyəcəm!'
                                                         when 'cat' then 'Miyav 🐱 Mən ' || pt.name || '. Artıq sənin asistanınam. Suallarına cavab verərəm… və yemək vaxtını heç vaxt unutmaram 😼'
                                                         else 'Salam! Mən ' || pt.name || ' 🐾 Bundan sonra sənin asistanınam.' end,
            'hello:' || p_pet || ':' || now()::date)
    on conflict (user_id, slot) do nothing;
  end if;
  return public.buddy_state();
end $$;

create or replace function public.buddy_state() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'pet', case when pt.id is not null then json_build_object('id', pt.id, 'name', pt.name, 'species', pt.species, 'photo', pt.photos[1], 'vaccine_at', pt.vaccine_at, 'born', pt.born) end,
    'push', me.buddy_push,
    'care', coalesce((select json_object_agg(kind, at) from (select kind, max(at) at from pet_care where pet_id = pt.id and at > now() - interval '2 days' group by kind) c), '{}'::json),
    'msgs', coalesce((select json_agg(json_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'at', m.created_at) order by m.created_at)
                        from (select * from pet_buddy_msgs where user_id = me.id and (pet_id is null or pet_id = pt.id) order by created_at desc limit 15) m), '[]'::json),
    'mine', coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'species', x.species, 'photo', x.photos[1]) order by x.created_at)
                        from pets x where x.owner_id = me.id and not x.hidden), '[]'::json))
  from profiles me left join pets pt on pt.id = me.buddy_pet_id and pt.owner_id = me.id
  where me.id = auth.uid();
$$;
grant execute on function public.buddy_set(bigint, boolean) to authenticated;
grant execute on function public.buddy_state() to authenticated;

-- qayğı: «yedirtdim», «su verdim», «gəzdirdim»… — heyvan təşəkkür edir
create or replace function public.buddy_care(p_kind text) returns json
language plpgsql security definer set search_path = public as $$
declare pt pets; v_line text;
begin
  select p.* into pt from pets p join profiles me on me.buddy_pet_id = p.id and me.id = auth.uid() where p.owner_id = auth.uid();
  if pt.id is null then raise exception 'Asistan heyvan seçilməyib'; end if;
  if p_kind not in ('food', 'water', 'walk', 'play', 'litter', 'cage', 'tank', 'talk', 'sun', 'pet') then raise exception 'Yanlış əməliyyat'; end if;
  if exists (select 1 from pet_care where pet_id = pt.id and kind = p_kind and at > now() - interval '10 minutes') then
    return json_build_object('reply', case pt.species when 'cat' then 'Miyav… bayaq etdin axı 😹' when 'dog' then 'Hav! Bayaq etdin, amma yenə sevinirəm 🐶' else 'Bayaq etdin, təşəkkürlər 🐾' end);
  end if;
  insert into pet_care(pet_id, kind) values (pt.id, p_kind);
  v_line := public.buddy_line(pt.species, 'thanks', pt.name);
  insert into pet_buddy_msgs(user_id, pet_id, kind, body) values (auth.uid(), pt.id, 'thanks', v_line);
  return json_build_object('reply', v_line);
end $$;
grant execute on function public.buddy_care(text) to authenticated;

-- hər 30 dəq: vaxtı çatan qayğını heyvanın dili ilə xatırlat (gündə ən çoxu 4 push)
create or replace function public.buddy_tick() returns int
language plpgsql security definer set search_path = public as $$
declare r record; s record; v_now timestamp := now() at time zone 'Asia/Baku'; v_h int := extract(hour from v_now); v_day date := v_now::date;
        v_slot text; v_body text; n int := 0; v_push int;
begin
  for r in select me.id uid, me.buddy_push, pt.* from profiles me join pets pt on pt.id = me.buddy_pet_id and pt.owner_id = me.id
            where me.status = 'active' and not pt.hidden loop
    select count(*) into v_push from pet_buddy_msgs where user_id = r.uid and slot is not null and created_at > now() - interval '20 hours' and kind <> 'hello';
    for s in select * from public.buddy_schedule(r.species) where h = v_h loop
      v_slot := v_day || ':' || s.kind || ':' || s.h;
      continue when exists (select 1 from pet_care c where c.pet_id = r.id and c.kind = s.kind and c.at > now() - interval '3 hours');
      v_body := public.buddy_line(r.species, s.kind, r.name);
      insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, s.kind, v_body, v_slot) on conflict (user_id, slot) do nothing;
      if found then
        n := n + 1;
        if r.buddy_push and v_push < 4 then
          v_push := v_push + 1;
          perform public.notify_users(array[r.uid], (case r.species when 'dog' then '🐶 ' when 'cat' then '🐱 ' when 'bird' then '🦜 ' when 'fish' then '🐠 ' when 'rabbit' then '🐰 ' when 'hamster' then '🐹 ' when 'turtle' then '🐢 ' else '🐾 ' end) || r.name,
            v_body, jsonb_build_object('screen', 'ai', 'cat', 'pets', 'image', r.photos[1]));
        end if;
      end if;
    end loop;
    -- peyvənd (həftədə bir xatırladır) və ad günü — səhər 11:00
    if v_h = 11 then
      if r.vaccine_at is not null and r.vaccine_at < now() - interval '11 months' then
        v_slot := 'vac:' || to_char(v_day, 'IYYY-IW');
        insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, 'vaccine', public.buddy_line(r.species, 'vaccine', r.name), v_slot) on conflict do nothing;
        if found and r.buddy_push then perform public.notify_users(array[r.uid], '💉 ' || r.name, 'Peyvəndimin vaxtıdır — baytara yazılaq?', jsonb_build_object('screen', 'ai', 'cat', 'pets')); end if;
      end if;
      if r.born is not null and to_char(r.born, 'MM-DD') = to_char(v_day, 'MM-DD') and r.born < v_day then
        v_slot := 'bday:' || v_day;
        insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, 'birthday', public.buddy_line(r.species, 'birthday', r.name), v_slot) on conflict do nothing;
        if found then perform public.notify_users(array[r.uid], '🎂 ' || r.name || ' bu gün ad günüdür!', 'Təbrik etməyi unutma 🎁', jsonb_build_object('screen', 'ai', 'cat', 'pets')); end if;
      end if;
    end if;
  end loop;
  -- köhnə mesajları təmizlə (60 gün)
  delete from pet_buddy_msgs where created_at < now() - interval '60 days';
  return n;
end $$;
revoke execute on function public.buddy_tick() from public, anon, authenticated;

-- vaxtı bitmiş «yuxarıda saxla» yazıları aşağı düşür
create or replace function public.shop_tidy() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.sys_on();
  update posts set pinned = false, pinned_until = null where pinned_until is not null and pinned_until < now();
end $$;
revoke execute on function public.shop_tidy() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname in ('mida_buddy_tick', 'mida_shop_tidy');
    perform cron.schedule('mida_buddy_tick', '2,32 * * * *', 'select public.buddy_tick()');
    perform cron.schedule('mida_shop_tidy', '7 * * * *', 'select public.shop_tidy()');
  end if;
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
    when 'pet' then 'pets' when 'pets' then 'pets' when 'pet_alert' then 'pets' when 'pet_q' then 'pets'
    else 'system' end);
$$;
