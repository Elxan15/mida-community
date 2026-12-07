-- v1.26b: Etibarlı qonşu səviyyələri (bonusla) · sakin sorğusu · Balaca sakinlər: gəzinti, yuva axtarır, məsləhət

-- ═════════ Etibarlı qonşu ═════════
-- səviyyə ümumi QAZANILAN bonusdan hesablanır (xərcləmək səviyyəni salmır); admin əl ilə də təyin edə bilər
alter table profiles add column if not exists points_earned int not null default 0;
alter table profiles add column if not exists trust_override int check (trust_override between 0 and 3);
update profiles p set points_earned = greatest(coalesce((select sum(delta) from points_log l where l.user_id = p.id and l.delta > 0), 0), coalesce(p.points, 0));

create or replace function public.trg_points_earned() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.delta > 0 then update profiles set points_earned = points_earned + new.delta where id = new.user_id; end if;
  return null;
end $$;
drop trigger if exists points_earned on points_log;
create trigger points_earned after insert on points_log for each row execute function public.trg_points_earned();

-- ayarlar: hədlər və imtiyazlar
create or replace function public.trust_cfg() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('l1', 300, 'l2', 1500, 'l3', 5000, 'post_min', 1, 'event_min', 2, 'poll_min', 1, 'poll_cost', 200) || public.cfg_json('trust');
$$;

create or replace function public.trust_level(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(p.trust_override, case
           when p.points_earned >= (c ->> 'l3')::int then 3
           when p.points_earned >= (c ->> 'l2')::int then 2
           when p.points_earned >= (c ->> 'l1')::int then 1 else 0 end)
    from profiles p, public.trust_cfg() c where p.id = p_user;
$$;

create or replace function public.my_trust(p_user uuid default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := public.trust_cfg(); p profiles; lv int;
begin
  select * into p from profiles where id = coalesce(p_user, auth.uid());
  if p.id is null then return null; end if;
  lv := public.trust_level(p.id);
  return json_build_object('level', lv, 'earned', p.points_earned, 'points', p.points, 'override', p.trust_override is not null,
    'next', case lv when 0 then (c ->> 'l1')::int when 1 then (c ->> 'l2')::int when 2 then (c ->> 'l3')::int end,
    'prev', case lv when 0 then 0 when 1 then (c ->> 'l1')::int when 2 then (c ->> 'l2')::int else (c ->> 'l3')::int end,
    'cfg', c,
    'can_post', lv >= (c ->> 'post_min')::int, 'can_event', lv >= (c ->> 'event_min')::int, 'can_poll', lv >= (c ->> 'poll_min')::int);
end $$;
grant execute on function public.my_trust(uuid) to authenticated;

create or replace function public.admin_trust_set(p_user uuid, p_level int) returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  update profiles set trust_override = p_level where id = p_user;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'trust_set', p_user::text, jsonb_build_object('level', p_level));
  return public.my_trust(p_user);
end $$;
grant execute on function public.admin_trust_set(uuid, int) to authenticated;

create or replace function public.admin_trust_cfg_set(p jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare c jsonb;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  c := public.trust_cfg() || (select coalesce(jsonb_object_agg(k, to_jsonb(greatest(0, least(100000, (v #>> '{}')::int)))), '{}')
                               from jsonb_each(p) x(k, v) where k in ('l1', 'l2', 'l3', 'post_min', 'event_min', 'poll_min', 'poll_cost'));
  if (c ->> 'l1')::int >= (c ->> 'l2')::int or (c ->> 'l2')::int >= (c ->> 'l3')::int then raise exception 'Hədlər artan sırada olmalıdır'; end if;
  insert into app_settings(key, value) values ('trust', c::text) on conflict (key) do update set value = excluded.value;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'trust_cfg', null, c);
  return json_build_object('cfg', c,
    'counts', (select json_object_agg(lv, n) from (select public.trust_level(id) lv, count(*) n from profiles where status = 'active' group by 1) x));
end $$;
grant execute on function public.admin_trust_cfg_set(jsonb) to authenticated;

create or replace function public.admin_trust() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object('cfg', public.trust_cfg(),
    'counts', (select json_object_agg(lv, n) from (select public.trust_level(id) lv, count(*) n from profiles where status = 'active' group by 1) x),
    'top', (select json_agg(json_build_object('id', id, 'name', full_name, 'earned', points_earned, 'level', public.trust_level(id)) order by points_earned desc)
              from (select * from profiles where status = 'active' order by points_earned desc limit 20) t));
end $$;
grant execute on function public.admin_trust() to authenticated;

-- səviyyə qalxanda təbrik
create or replace function public.trg_trust_up() returns trigger
language plpgsql security definer set search_path = public as $$
declare c jsonb := public.trust_cfg(); o int; n int;
begin
  if new.trust_override is not null then return null; end if;
  o := case when old.points_earned >= (c ->> 'l3')::int then 3 when old.points_earned >= (c ->> 'l2')::int then 2 when old.points_earned >= (c ->> 'l1')::int then 1 else 0 end;
  n := case when new.points_earned >= (c ->> 'l3')::int then 3 when new.points_earned >= (c ->> 'l2')::int then 2 when new.points_earned >= (c ->> 'l1')::int then 1 else 0 end;
  if n > o then
    perform public.notify_users(array[new.id],
      case n when 1 then '🤝 Təbriklər! Siz artıq Etibarlı qonşusunuz' when 2 then '⭐ Təbriklər! Siz artıq Fəal qonşusunuz' else '👑 Təbriklər! Siz artıq MİDA ağsaqqalısınız' end,
      'Yeni imkanlar açıldı — baxın', jsonb_build_object('screen', 'points', 'cat', 'bonus'));
  end if;
  return null;
end $$;
drop trigger if exists trust_up on profiles;
create trigger trust_up after update of points_earned on profiles for each row execute function public.trg_trust_up();

-- icma: etibarlı qonşunun paylaşımı təsdiq gözləmədən çıxır
create or replace function public.guard_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  if tg_op = 'INSERT' then
    if not public.is_admin() and not public.is_sys() then
      select * into me from profiles where id = auth.uid();
      new.author_id := auth.uid(); new.pinned := false; new.helper_id := null;
      new.likes_count := 0; new.comments_count := 0;
      new.status := case when public.auto_on('post_approval')
                              and coalesce(public.trust_level(auth.uid()), 0) < (public.trust_cfg() ->> 'post_min')::int then 'pending' else 'active' end;
      new.mod_note := null; new.reviewed_by := null; new.reviewed_at := null;
      new.area_id := coalesce(new.area_id, me.area_id); new.building_id := coalesce(new.building_id, me.building_id);
    end if;
  else
    if not public.is_admin() and not public.is_sys() then
      new.author_id := old.author_id; new.pinned := old.pinned; new.helper_id := old.helper_id;
      new.likes_count := old.likes_count; new.comments_count := old.comments_count; new.kind := old.kind;
      new.mod_note := old.mod_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
      if new.status in ('hidden', 'active') and old.status in ('hidden', 'pending') then new.status := old.status; end if;
      if new.status = 'hidden' then new.status := old.status; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

-- ═════════ Sakin sorğusu ═════════
alter table polls add column if not exists by_resident boolean not null default false;

create or replace function public.poll_create(p_question text, p_options text[], p_scope text default 'building', p_days int default 3) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; c jsonb := public.trust_cfg(); v_cost int; v_opts text[]; v_id bigint; v_admin boolean := public.is_admin();
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if not v_admin and not public.module_on('polls') then raise exception 'Sorğular hazırda bağlıdır'; end if;
  if length(trim(coalesce(p_question, ''))) < 8 then raise exception 'Sualı tam yazın'; end if;
  v_opts := array(select left(trim(x), 60) from unnest(p_options) x where length(trim(x)) > 0);
  if coalesce(array_length(v_opts, 1), 0) < 2 or array_length(v_opts, 1) > 6 then raise exception '2-dən 6-ya qədər variant yazın'; end if;
  if p_scope = 'building' and me.building_id is null then raise exception 'Profilinizdə bina seçilməyib'; end if;
  v_cost := (c ->> 'poll_cost')::int;
  if not v_admin then
    if public.trust_level(me.id) < (c ->> 'poll_min')::int then raise exception 'Sorğu açmaq üçün Etibarlı qonşu olmalısınız'; end if;
    if me.points < v_cost then raise exception 'Bonus çatmır: % lazımdır', v_cost; end if;
    if exists (select 1 from polls where created_by = me.id and by_resident and created_at > now() - interval '3 days') then
      raise exception 'Yeni sorğunu 3 gündən bir açmaq olar';
    end if;
  end if;
  insert into polls(question, options, area_id, building_id, closes_at, is_active, created_by, by_resident)
  values (left(trim(p_question), 200), v_opts, null, case when p_scope = 'building' then me.building_id end,
          now() + make_interval(days => greatest(1, least(coalesce(p_days, 3), 14))), true, me.id, not v_admin)
  returning id into v_id;
  if not v_admin and v_cost > 0 then perform public.give_points(me.id, -v_cost, 'Sorğu açdınız', 'poll:' || v_id); end if;
  return v_id;
end $$;
grant execute on function public.poll_create(text, text[], text, int) to authenticated;

create or replace function public.poll_close(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update polls set is_active = false where id = p_id and (created_by = auth.uid() or public.is_admin());
  if not found then raise exception 'İcazə yoxdur'; end if;
end $$;
grant execute on function public.poll_close(bigint) to authenticated;

-- sakin sorğusunda bildiriş başlığı fərqli
create or replace function public.poll_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_users(array(select x from unnest(public.audience(case when new.building_id is not null then 'building'
                                                   when new.area_id is not null then 'area' else 'all' end,
                                              new.area_id, new.building_id)) x where x is distinct from new.created_by),
    case when new.by_resident then '🗳 Qonşunuz sorğu açdı' else '🗳 Yeni sorğu' end, new.question, jsonb_build_object('screen', 'poll', 'id', new.id));
  return null;
end $$;

-- ═════════ Tədbir: kifayət qədər etibarlı qonşunun tədbiri təsdiqsiz çıxır ═════════
create or replace function public.trg_event_trust() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'pending' and new.created_by is not null
     and coalesce(public.trust_level(new.created_by), 0) >= (public.trust_cfg() ->> 'event_min')::int then
    new.status := 'published'; new.approved_at := now();
  end if;
  return new;
end $$;
drop trigger if exists event_trust on events;
create trigger event_trust before insert on events for each row execute function public.trg_event_trust();

-- ═════════ Balaca sakinlər: yuva axtarır ═════════
alter table pet_alerts drop constraint if exists pet_alerts_kind_check;
alter table pet_alerts add constraint pet_alerts_kind_check check (kind in ('lost', 'found', 'adopt'));
alter table pet_alerts add column if not exists age_text text;

create or replace function public.pet_alert_broadcast(a pet_alerts) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_users(array(select id from profiles where status = 'active' and id is distinct from a.created_by
                                      and (a.complex_id is null or complex_id is null or complex_id = a.complex_id)),
    case a.kind when 'lost' then '🚨 MİDA-nın balaca sakini itib: ' || coalesce(a.name, 'heyvan')
                when 'adopt' then '🏡 Yuva axtarır: ' || coalesce(a.name, 'balaca dost')
                else '🐾 Sahibsiz heyvan tapılıb — sahibi kimdir?' end,
    concat_ws(' · ', nullif(concat_ws(', ', a.breed, a.color), ''), a.age_text, a.place_name,
              case when a.kind <> 'adopt' and a.seen_at is not null then to_char(a.seen_at at time zone 'Asia/Baku', 'DD.MM HH24:MI') end,
              case when coalesce(a.reward, 0) > 0 then 'mükafat ' || a.reward::int || ' ₼' end),
    jsonb_build_object('screen', 'pet_alert', 'id', a.id, 'image', a.photos[1]));
end $$;

-- elan yaratmaq: yuva axtarır üçün yer məcburi deyil
create or replace function public.pet_alert_save(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; pt pets; v_photos text[]; v_kind text := coalesce(nullif(p ->> 'kind', ''), 'lost'); a pet_alerts;
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if not public.module_on('pets') and not public.is_admin() then raise exception 'Bu bölmə hazırda bağlıdır'; end if;
  if v_kind not in ('lost', 'found', 'adopt') then raise exception 'Yanlış növ'; end if;
  if nullif(p ->> 'pet_id', '') is not null then
    select * into pt from pets where id = (p ->> 'pet_id')::bigint;
    if pt.id is null or (pt.owner_id <> me.id and not public.is_admin()) then raise exception 'Heyvan tapılmadı'; end if;
    if exists (select 1 from pet_alerts where pet_id = pt.id and status in ('pending', 'active')) then raise exception 'Bu heyvan üçün elan artıq var'; end if;
  end if;
  v_photos := array(select x from jsonb_array_elements_text(coalesce(p -> 'photos', '[]')) x limit 4);
  if coalesce(array_length(v_photos, 1), 0) = 0 then v_photos := coalesce(pt.photos[1:3], '{}'); end if;
  if coalesce(array_length(v_photos, 1), 0) = 0 then raise exception 'Şəkil əlavə edin — qonşular şəkildən tanıyır'; end if;
  if v_kind <> 'adopt' and nullif(trim(coalesce(p ->> 'place_name', '')), '') is null then raise exception 'Harada görüldüyünü yazın'; end if;
  if v_kind = 'adopt' and length(trim(coalesce(p ->> 'body', ''))) < 10 then raise exception 'Bir neçə söz yazın: niyə yuva axtarır, xasiyyəti necədir'; end if;
  if not public.is_admin() and (select count(*) from pet_alerts where created_by = me.id and status = 'pending') >= 3 then
    raise exception 'Təsdiq gözləyən 3 elanınız var';
  end if;
  insert into pet_alerts(kind, pet_id, created_by, name, species, breed, color, marks, photos, body, seen_at, place_name, lat, lng, reward, show_phone,
                         age_text, status, approved_by, approved_at, building_id, complex_id)
  values (v_kind, pt.id, me.id, left(coalesce(nullif(trim(p ->> 'name'), ''), pt.name), 30), coalesce(nullif(p ->> 'species', ''), pt.species, 'other'),
          left(coalesce(nullif(trim(p ->> 'breed'), ''), pt.breed), 40), left(coalesce(nullif(trim(p ->> 'color'), ''), pt.color), 30),
          left(coalesce(nullif(trim(p ->> 'marks'), ''), pt.marks), 200), v_photos, left(nullif(trim(p ->> 'body'), ''), 600),
          coalesce(nullif(p ->> 'seen_at', '')::timestamptz, now()), left(nullif(trim(p ->> 'place_name'), ''), 80),
          nullif(p ->> 'lat', '')::float8, nullif(p ->> 'lng', '')::float8, case when v_kind = 'lost' then nullif(p ->> 'reward', '')::numeric end,
          coalesce((p ->> 'show_phone')::boolean, false), left(nullif(trim(p ->> 'age_text'), ''), 30),
          case when public.is_admin() then 'active' else 'pending' end, case when public.is_admin() then me.id end,
          case when public.is_admin() then now() end, me.building_id, me.complex_id)
  returning * into a;
  if a.status = 'active' then
    perform public.pet_alert_broadcast(a);
  else
    perform public.notify_admins(case v_kind when 'lost' then '🚨 İtən heyvan elanı — təsdiq gözləyir'
                                             when 'adopt' then '🏡 Yuva axtaran heyvan — təsdiq gözləyir'
                                             else '🐾 Tapılan heyvan elanı — təsdiq gözləyir' end,
      coalesce(public.first_name_of(me.id), 'Sakin') || ': ' || coalesce(a.name, a.species) || coalesce(' · ' || a.place_name, ''),
      jsonb_build_object('screen', 'pet_alert', 'id', a.id, 'cat', 'system'));
  end if;
  return a.id;
end $$;
grant execute on function public.pet_alert_save(jsonb) to authenticated;

create or replace function public.pet_alert_json(a pet_alerts, p_full boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'kind', a.kind, 'pet_id', a.pet_id, 'name', a.name, 'species', a.species, 'breed', a.breed, 'color', a.color,
    'marks', a.marks, 'photos', a.photos, 'body', a.body, 'seen_at', a.seen_at, 'place_name', a.place_name, 'lat', a.lat, 'lng', a.lng,
    'reward', a.reward, 'age_text', a.age_text, 'status', a.status,
    'admin_note', case when a.created_by = auth.uid() or coalesce(public.is_admin(), false) then a.admin_note end,
    'created_at', a.created_at, 'resolved_at', a.resolved_at,
    'building', (select b.name from buildings b where b.id = a.building_id),
    'owner', public.pet_owner_json(a.created_by),
    'mine', a.created_by = auth.uid(),
    'phone', case when a.show_phone and a.status = 'active' then (select phone from profiles where id = a.created_by) end,
    'sightings', (select count(*) from pet_sightings s where s.alert_id = a.id),
    'finder', case when a.finder_id is not null then public.pet_owner_json(a.finder_id) end)
  || case when p_full then jsonb_build_object('sightings_list', coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'body', s.body, 'photo', s.photo_url, 'lat', s.lat, 'lng', s.lng, 'at', s.at,
                                            'user', public.pet_owner_json(s.user_id)) order by s.at desc)
          from pet_sightings s where s.alert_id = a.id), '[]'::jsonb)) else '{}'::jsonb end;
$$;

create or replace function public.pet_sighting_add(p_alert bigint, p_body text default null, p_photo text default null,
                                                   p_lat float8 default null, p_lng float8 default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare a pet_alerts; v_id bigint; v_who text := coalesce(public.first_name_of(auth.uid()), 'Qonşu');
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  select * into a from pet_alerts where id = p_alert;
  if a.id is null or a.status <> 'active' then raise exception 'Elan artıq aktiv deyil'; end if;
  if (select count(*) from pet_sightings where alert_id = p_alert and user_id = auth.uid() and at > now() - interval '10 minutes') >= 3 then
    raise exception 'Bir az sonra yenidən yazın';
  end if;
  insert into pet_sightings(alert_id, user_id, body, photo_url, lat, lng)
  values (p_alert, auth.uid(), left(nullif(trim(p_body), ''), 300), nullif(p_photo, ''), p_lat, p_lng) returning id into v_id;
  if a.created_by is distinct from auth.uid() then
    perform public.notify_users(array[a.created_by],
      case a.kind when 'lost' then '👀 ' || v_who || ' ' || coalesce(a.name, 'heyvanınızı') || ' gördü!'
                  when 'adopt' then '🏡 ' || v_who || ' ' || coalesce(a.name, 'balaca dostu') || ' götürmək istəyir'
                  else '👀 ' || v_who || ' tapılan heyvan haqqında yazdı' end,
      coalesce(nullif(trim(p_body), ''), 'Elana baxın'), jsonb_build_object('screen', 'pet_alert', 'id', p_alert, 'cat', 'system', 'image', p_photo));
  end if;
  return v_id;
end $$;

create or replace function public.pet_alert_resolve(p_id bigint, p_finder uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare a pet_alerts;
begin
  select * into a from pet_alerts where id = p_id for update;
  if a.id is null or (a.created_by is distinct from auth.uid() and not public.is_admin()) then raise exception 'İcazə yoxdur'; end if;
  if a.status not in ('active', 'pending') then raise exception 'Elan artıq bağlıdır'; end if;
  update pet_alerts set status = 'resolved', resolved_at = now(),
         finder_id = case when p_finder is distinct from a.created_by then p_finder end where id = p_id returning * into a;
  if a.finder_id is not null and a.kind <> 'adopt' then
    perform public.give_points(a.finder_id, 30, 'Heyvanın tapılmasına kömək etdiniz', p_id::text);
    perform public.notify_users(array[a.finder_id], '🏅 Təşəkkürlər, qəhrəman!', coalesce(a.name, 'Balaca sakin') || ' sizin sayənizdə evə qayıtdı · +30 bonus',
      jsonb_build_object('screen', 'pet_alert', 'id', p_id, 'cat', 'system'));
  elsif a.finder_id is not null then
    perform public.notify_users(array[a.finder_id], '🏡 Yeni dostunuz mübarək!', coalesce(a.name, 'Balaca dost') || ' artıq sizindir. Profilinizə əlavə etməyi unutmayın 🐾',
      jsonb_build_object('screen', 'pet_alert', 'id', p_id, 'cat', 'system'));
  end if;
  if a.approved_at is not null then
    perform public.notify_users(array(select id from profiles where status = 'active' and id is distinct from a.created_by
                                        and (a.complex_id is null or complex_id is null or complex_id = a.complex_id)),
      case a.kind when 'lost' then '🎉 ' || coalesce(a.name, 'Balaca sakin') || ' tapıldı!'
                  when 'adopt' then '🏡 ' || coalesce(a.name, 'Balaca dost') || ' yuva tapdı!'
                  else '🎉 Tapılan heyvanın sahibi tapıldı' end,
      'Kömək edən hər kəsə təşəkkürlər ❤️', jsonb_build_object('screen', 'pet_alert', 'id', p_id, 'image', a.photos[1]));
  end if;
end $$;

-- qalereyada «yuva axtaranlar» ayrıca
create or replace function public.pets_adopt() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.pet_alert_json(a) order by a.created_at desc), '[]'::json)
    from pet_alerts a where a.kind = 'adopt' and (a.status = 'active' or (a.status = 'resolved' and a.resolved_at > now() - interval '30 days'))
     and (a.complex_id is null or a.complex_id = (select complex_id from profiles where id = auth.uid()) or (select complex_id from profiles where id = auth.uid()) is null);
$$;
grant execute on function public.pets_adopt() to authenticated;

-- ana səhifə zolağında yuva axtaranlar göstərilmir (yalnız itən/tapılan)
create or replace function public.pets_home() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.pet_alert_json(a) order by a.created_at desc), '[]'::json) from (
    select * from pet_alerts a where a.status = 'active' and a.kind <> 'adopt' and public.module_on('pets')
       and (a.complex_id is null or a.complex_id = (select complex_id from profiles where id = auth.uid())
            or (select complex_id from profiles where id = auth.uid()) is null)
     order by a.created_at desc limit 3) a;
$$;

-- ═════════ Balaca sakinlər: gəzinti yoldaşları ═════════
create table if not exists pet_walks (
  id          bigserial primary key,
  user_id     uuid not null references profiles(id) on delete cascade,
  species     text not null default 'dog',
  at          timestamptz not null,
  place_name  text not null,
  note        text,
  complex_id  int,
  building_id int,
  cancelled   boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists pet_walks_at_idx on pet_walks(at) where not cancelled;
create table if not exists pet_walk_joins (
  walk_id bigint not null references pet_walks(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (walk_id, user_id)
);
alter table pet_walks enable row level security;
alter table pet_walk_joins enable row level security;

create or replace function public.pet_walk_json(w pet_walks) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', w.id, 'species', w.species, 'at', w.at, 'place_name', w.place_name, 'note', w.note, 'cancelled', w.cancelled,
    'user', public.pet_owner_json(w.user_id), 'mine', w.user_id = auth.uid(),
    'pets', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo', p.photos[1])) from pets p
                       where p.owner_id = w.user_id and p.species = w.species and not p.hidden), '[]'::jsonb),
    'joined', exists (select 1 from pet_walk_joins j where j.walk_id = w.id and j.user_id = auth.uid()),
    'people', coalesce((select jsonb_agg(public.pet_owner_json(j.user_id) order by j.at) from pet_walk_joins j where j.walk_id = w.id), '[]'::jsonb));
$$;

create or replace function public.pet_walks_list() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.pet_walk_json(w) order by w.at), '[]'::json) from pet_walks w
   where not w.cancelled and w.at > now() - interval '1 hour' and w.at < now() + interval '7 days'
     and (w.complex_id is null or w.complex_id = (select complex_id from profiles where id = auth.uid()) or (select complex_id from profiles where id = auth.uid()) is null);
$$;
grant execute on function public.pet_walks_list() to authenticated;

create or replace function public.pet_walk_create(p_species text, p_at timestamptz, p_place text, p_note text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint; v_kind text;
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if p_at < now() - interval '5 minutes' or p_at > now() + interval '7 days' then raise exception 'Vaxtı düzgün seçin'; end if;
  if length(trim(coalesce(p_place, ''))) < 2 then raise exception 'Yeri yazın'; end if;
  if (select count(*) from pet_walks where user_id = me.id and created_at > now() - interval '1 day') >= 3 then raise exception 'Gündə ən çoxu 3 gəzinti'; end if;
  insert into pet_walks(user_id, species, at, place_name, note, complex_id, building_id)
  values (me.id, coalesce(nullif(p_species, ''), 'dog'), p_at, left(trim(p_place), 60), left(nullif(trim(p_note), ''), 200), me.complex_id, me.building_id)
  returning id into v_id;
  v_kind := case p_species when 'dog' then 'it' when 'cat' then 'pişik' else 'heyvan' end;
  -- eyni növ heyvanı olan qonşulara
  perform public.notify_users(array(select distinct owner_id from pets where species = coalesce(nullif(p_species, ''), 'dog') and not hidden
                                      and owner_id <> me.id and (me.complex_id is null or complex_id is null or complex_id = me.complex_id)),
    '🦮 ' || coalesce(public.first_name_of(me.id), 'Qonşu') || ' gəzintiyə çağırır',
    to_char(p_at at time zone 'Asia/Baku', 'DD.MM HH24:MI') || ' · ' || trim(p_place) || ' · ' || v_kind || ' sahibləri, qoşulun!',
    jsonb_build_object('screen', 'pets', 'tab', 'walks', 'cat', 'pets'));
  return v_id;
end $$;
grant execute on function public.pet_walk_create(text, timestamptz, text, text) to authenticated;

create or replace function public.pet_walk_join(p_id bigint, p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
declare w pet_walks;
begin
  select * into w from pet_walks where id = p_id;
  if w.id is null or w.cancelled then raise exception 'Gəzinti tapılmadı'; end if;
  if p_on then
    insert into pet_walk_joins(walk_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
    if found and w.user_id <> auth.uid() then
      perform public.notify_users(array[w.user_id], '🐾 ' || coalesce(public.first_name_of(auth.uid()), 'Qonşu') || ' gəzintiyə qoşulur',
        to_char(w.at at time zone 'Asia/Baku', 'HH24:MI') || ' · ' || w.place_name, jsonb_build_object('screen', 'pets', 'tab', 'walks', 'cat', 'system'));
    end if;
  else
    delete from pet_walk_joins where walk_id = p_id and user_id = auth.uid();
  end if;
  return public.pet_walk_json(w);
end $$;
grant execute on function public.pet_walk_join(bigint, boolean) to authenticated;

create or replace function public.pet_walk_cancel(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare w pet_walks;
begin
  update pet_walks set cancelled = true where id = p_id and (user_id = auth.uid() or public.is_admin()) returning * into w;
  if w.id is null then raise exception 'İcazə yoxdur'; end if;
  perform public.notify_users(array(select user_id from pet_walk_joins where walk_id = p_id), '❌ Gəzinti ləğv olundu',
    to_char(w.at at time zone 'Asia/Baku', 'DD.MM HH24:MI') || ' · ' || w.place_name, jsonb_build_object('screen', 'pets', 'tab', 'walks', 'cat', 'system'));
end $$;
grant execute on function public.pet_walk_cancel(bigint) to authenticated;

-- ═════════ Balaca sakinlər: məsləhət (sual-cavab) ═════════
create table if not exists pet_questions (
  id         bigserial primary key,
  user_id    uuid not null references profiles(id) on delete cascade,
  topic      text not null default 'other' check (topic in ('health', 'food', 'care', 'training', 'vet', 'shop', 'other')),
  species    text,
  body       text not null check (length(trim(body)) between 5 and 800),
  photo_url  text,
  solved_by  bigint,
  complex_id int,
  created_at timestamptz not null default now()
);
create index if not exists pet_questions_at_idx on pet_questions(created_at desc);
create table if not exists pet_answers (
  id          bigserial primary key,
  question_id bigint not null references pet_questions(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  body        text not null check (length(trim(body)) between 2 and 800),
  created_at  timestamptz not null default now()
);
create index if not exists pet_answers_q_idx on pet_answers(question_id);
create table if not exists pet_answer_likes (
  answer_id bigint not null references pet_answers(id) on delete cascade,
  user_id   uuid not null references profiles(id) on delete cascade,
  primary key (answer_id, user_id)
);
alter table pet_questions enable row level security;
alter table pet_answers enable row level security;
alter table pet_answer_likes enable row level security;
do $$ begin
  execute 'drop trigger if exists trash_files on pet_questions';
  execute 'create trigger trash_files after delete or update on pet_questions for each row execute function public.trg_trash_files(''photo_url'')';
end $$;

create or replace function public.pet_q_json(q pet_questions) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', q.id, 'topic', q.topic, 'species', q.species, 'body', q.body, 'photo', q.photo_url, 'created_at', q.created_at,
    'user', public.pet_owner_json(q.user_id), 'mine', q.user_id = auth.uid(), 'solved', q.solved_by is not null,
    'answers', (select count(*) from pet_answers a where a.question_id = q.id));
$$;

create or replace function public.pet_q_list(p_topic text default null) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.pet_q_json(q) order by q.created_at desc), '[]'::json) from (
    select * from pet_questions q where (p_topic is null or q.topic = p_topic)
       and (q.complex_id is null or q.complex_id = (select complex_id from profiles where id = auth.uid()) or (select complex_id from profiles where id = auth.uid()) is null)
     order by q.created_at desc limit 100) q;
$$;
grant execute on function public.pet_q_list(text) to authenticated;

create or replace function public.pet_q_get(p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare q pet_questions;
begin
  select * into q from pet_questions where id = p_id;
  if q.id is null then raise exception 'Sual tapılmadı'; end if;
  return (public.pet_q_json(q) || jsonb_build_object('answers_list', coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'body', a.body, 'created_at', a.created_at, 'user', public.pet_owner_json(a.user_id),
             'mine', a.user_id = auth.uid(), 'best', a.id = q.solved_by,
             'likes', (select count(*) from pet_answer_likes l where l.answer_id = a.id),
             'liked', exists (select 1 from pet_answer_likes l where l.answer_id = a.id and l.user_id = auth.uid()))
           order by (a.id = q.solved_by) desc, (select count(*) from pet_answer_likes l where l.answer_id = a.id) desc, a.created_at)
      from pet_answers a where a.question_id = q.id), '[]'::jsonb)))::json;
end $$;
grant execute on function public.pet_q_get(bigint) to authenticated;

create or replace function public.pet_q_create(p_topic text, p_species text, p_body text, p_photo text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint;
begin
  select * into me from profiles where id = auth.uid() and status = 'active';
  if me.id is null then raise exception 'Daxil olun'; end if;
  if length(trim(coalesce(p_body, ''))) < 5 then raise exception 'Sualı yazın'; end if;
  if (select count(*) from pet_questions where user_id = me.id and created_at > now() - interval '1 day') >= 5 then raise exception 'Gündə ən çoxu 5 sual'; end if;
  insert into pet_questions(user_id, topic, species, body, photo_url, complex_id)
  values (me.id, coalesce(nullif(p_topic, ''), 'other'), nullif(p_species, ''), left(trim(p_body), 800), nullif(p_photo, ''), me.complex_id)
  returning id into v_id;
  -- həmin növ heyvanı olan qonşulara (növ yoxdursa — bütün heyvan sahiblərinə)
  perform public.notify_users(array(select distinct owner_id from pets where not hidden and owner_id <> me.id
                                      and (nullif(p_species, '') is null or species = p_species)
                                      and (me.complex_id is null or complex_id is null or complex_id = me.complex_id)),
    '🙋 Qonşu məsləhət istəyir', left(trim(p_body), 140), jsonb_build_object('screen', 'pet_q', 'id', v_id, 'cat', 'pets'));
  return v_id;
end $$;
grant execute on function public.pet_q_create(text, text, text, text) to authenticated;

create or replace function public.pet_answer_add(p_q bigint, p_body text) returns bigint
language plpgsql security definer set search_path = public as $$
declare q pet_questions; v_id bigint;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  select * into q from pet_questions where id = p_q;
  if q.id is null then raise exception 'Sual tapılmadı'; end if;
  if length(trim(coalesce(p_body, ''))) < 2 then raise exception 'Cavabı yazın'; end if;
  insert into pet_answers(question_id, user_id, body) values (p_q, auth.uid(), left(trim(p_body), 800)) returning id into v_id;
  if q.user_id <> auth.uid() then
    perform public.notify_users(array[q.user_id], '💬 ' || coalesce(public.first_name_of(auth.uid()), 'Qonşu') || ' sualınıza cavab yazdı',
      left(trim(p_body), 140), jsonb_build_object('screen', 'pet_q', 'id', p_q, 'cat', 'system'));
  end if;
  return v_id;
end $$;
grant execute on function public.pet_answer_add(bigint, text) to authenticated;

create or replace function public.pet_answer_like(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_on then insert into pet_answer_likes(answer_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  else delete from pet_answer_likes where answer_id = p_id and user_id = auth.uid(); end if;
end $$;
grant execute on function public.pet_answer_like(bigint, boolean) to authenticated;

-- «Kömək etdi»: sual sahibi ən yaxşı cavabı seçir → cavab verənə +10 bonus
create or replace function public.pet_q_solve(p_answer bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a pet_answers; q pet_questions;
begin
  select * into a from pet_answers where id = p_answer;
  select * into q from pet_questions where id = a.question_id;
  if q.id is null or (q.user_id <> auth.uid() and not public.is_admin()) then raise exception 'İcazə yoxdur'; end if;
  if q.solved_by is not null then raise exception 'Artıq seçilib'; end if;
  update pet_questions set solved_by = p_answer where id = q.id;
  if a.user_id <> q.user_id then
    perform public.give_points(a.user_id, 10, 'Məsləhətiniz kömək etdi', 'pet_q:' || q.id);
    perform public.notify_users(array[a.user_id], '✅ Məsləhətiniz kömək etdi! +10 bonus', left(q.body, 120),
      jsonb_build_object('screen', 'pet_q', 'id', q.id, 'cat', 'bonus'));
  end if;
end $$;
grant execute on function public.pet_q_solve(bigint) to authenticated;

create or replace function public.pet_q_delete(p_id bigint, p_answer boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_answer then
    delete from pet_answers where id = p_id and (user_id = auth.uid() or public.is_admin());
  else
    delete from pet_questions where id = p_id and (user_id = auth.uid() or public.is_admin());
  end if;
  if not found then raise exception 'İcazə yoxdur'; end if;
end $$;
grant execute on function public.pet_q_delete(bigint, boolean) to authenticated;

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

grant execute on function public.pet_owner_json(uuid) to authenticated;

-- ═════════ Tur: bitirənə +20 bonus (bir dəfə) ═════════
create or replace function public.tour_progress(p_step int, p_done boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare was timestamptz;
begin
  select tour_done_at into was from profiles where id = auth.uid();
  update profiles set tour_step = greatest(coalesce(tour_step, 0), p_step),
         tour_done_at = case when p_done then coalesce(tour_done_at, now()) else tour_done_at end
   where id = auth.uid();
  if p_done and was is null and p_step >= 5 then
    perform public.give_points(auth.uid(), 20, 'Tanışlıq turunu bitirdiniz', 'tour');
  end if;
end $$;
grant execute on function public.tour_progress(int, boolean) to authenticated;

create or replace function public.tour_notify(p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update profiles set tour_sent_at = now() where id = any(p_users);
  n := public.notify_users(p_users, '👋 MİDA-ya xoş gəldiniz!', '2 dəqiqəlik interaktiv tur: tətbiqi oynayaraq öyrənin və +20 bonus qazanın',
         jsonb_build_object('screen', 'tour', 'cat', 'system'));
  return n;
end $$;
