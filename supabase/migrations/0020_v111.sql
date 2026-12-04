-- 0020 (v1.11): sakinlər siyahıda olmayan binanı özləri əlavə edir; "X soruşur"; ikonda bildiriş sayı

-- ═══ 1. Bina əlavə etmək ═══
alter table buildings add column if not exists created_by uuid references profiles(id) on delete set null;
-- binalar id ilə əl ilə əlavə olunub — sayğacı düzəlt
select setval(pg_get_serial_sequence('buildings', 'id'), greatest((select max(id) from buildings), 1));

create or replace function public._ensure_building(p_area int, p_number text, p_by uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_num text := upper(trim(regexp_replace(trim(coalesce(p_number, '')), '^(bina|korpus|blok|корпус|дом)\s*', '', 'i')));
  v_id int; v_cx int;
begin
  v_num := regexp_replace(v_num, '\s+', '', 'g');
  if v_num !~ '^[0-9]{1,3}[A-ZƏÜÖĞIÇŞ]?$' then return null; end if;
  select complex_id into v_cx from areas where id = p_area;
  if v_cx is null then return null; end if;
  select id into v_id from buildings
   where area_id = p_area and upper(coalesce(nullif(number, ''), regexp_replace(name, '^Bina\s*', '', 'i'))) = v_num
   order by is_active desc limit 1;
  if v_id is not null then return v_id; end if;
  if p_by is not null and (select count(*) from buildings where created_by = p_by) >= 2 then
    raise exception 'Ən çoxu 2 bina əlavə edə bilərsiniz — admin ilə əlaqə saxlayın';
  end if;
  insert into buildings(complex_id, area_id, name, number, sort_order, is_active, created_by)
  values (v_cx, p_area, 'Bina ' || v_num, v_num, coalesce(nullif(regexp_replace(v_num, '[^0-9]', '', 'g'), '')::int, 0), true, p_by)
  returning id into v_id;
  begin
    perform public.notify_admins('🏢 Yeni bina əlavə olundu',
      coalesce((select name from areas where id = p_area), '') || ' · Bina ' || v_num || ' — sakin özü əlavə etdi',
      jsonb_build_object('screen', 'admin_buildings'));
  exception when others then null;
  end;
  return v_id;
end $$;
revoke execute on function public._ensure_building(int, text, uuid) from public, anon, authenticated;

-- daxil olmuş sakin (profil redaktəsi)
create or replace function public.add_building(p_area int, p_number text) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  v := public._ensure_building(p_area, p_number, auth.uid());
  if v is null then raise exception 'Bina nömrəsini düzgün yazın (məs.: 3 və ya 12A)'; end if;
  return v;
end $$;
grant execute on function public.add_building(int, text) to authenticated;

-- qeydiyyat: "siyahıda yoxdur" sahəsinə nömrə yazılıbsa — bina avtomatik yaranır
create or replace function public.profile_manual_building() returns trigger
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if new.building_id is null and new.area_id is not null and new.building_text is not null then
    begin
      v := public._ensure_building(new.area_id, new.building_text, null);
    exception when others then v := null;
    end;
    if v is not null then
      new.building_id := v;
      new.building := (select number from buildings where id = v);
      new.building_text := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profile_manual_building on profiles;
create trigger profile_manual_building before insert on profiles
  for each row execute function public.profile_manual_building();

-- əvvəl "siyahıda yoxdur" yazıb qeydiyyatdan keçənlər (nömrə yazıblarsa) — binaya bağlanır
do $$
declare r record; v int;
begin
  for r in select id, area_id, building_text from profiles where building_id is null and area_id is not null and building_text is not null loop
    v := public._ensure_building(r.area_id, r.building_text, null);
    if v is not null then
      perform public.sys_on();
      update profiles set building_id = v, building = (select number from buildings where id = v), building_text = null where id = r.id;
    end if;
  end loop;
end $$;

-- ═══ 2. "Kamran soruşur" ═══
create or replace function public.first_name_of(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when coalesce(trim(full_name), '') = '' or trim(full_name) ~ '^\+?[0-9 ()-]+$' then null
              else split_part(trim(full_name), ' ', 1) end
    from profiles where id = p_id;
$$;

create or replace function public.ask_building(p_question text, p_scope text default 'building', p_buildings int[] default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint; v_ent text; v_ids int[]; v_cx int; v_who text;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.building_id is null then raise exception 'Profilinizdə binanızı seçin'; end if;
  if length(trim(coalesce(p_question, ''))) < 3 then raise exception 'Sualı yazın'; end if;
  if (select count(*) from building_questions where author_id = me.id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Gündə ən çoxu 5 sual vermək olar';
  end if;
  if p_scope = 'entrance' then
    v_ent := nullif(trim(coalesce(me.entrance, '')), '');
    if v_ent is null then raise exception 'Profilinizdə girişinizi seçin'; end if;
  end if;
  select complex_id into v_cx from buildings where id = me.building_id;
  select array_agg(distinct b.id) into v_ids from buildings b
   where b.id = any(coalesce(p_buildings, '{}'::int[]) || me.building_id) and b.complex_id is not distinct from v_cx;
  if array_length(v_ids, 1) > 8 then raise exception 'Ən çoxu 8 bina seçmək olar'; end if;
  if array_length(v_ids, 1) <= 1 then v_ids := null; end if;
  insert into building_questions(building_id, author_id, question, entrance, building_ids)
  values (me.building_id, me.id, left(trim(p_question), 200), v_ent, v_ids)
  returning id into v_id;
  v_who := coalesce(public.first_name_of(me.id), 'Qonşunuz');
  perform public.notify_users(array(select id from profiles where id <> me.id and status = 'active'
                                      and (building_id = me.building_id or building_id = any(coalesce(v_ids, '{}'::int[])))
                                      and (v_ent is null or entrance = v_ent)),
    v_who || case when v_ent is not null then ' (girişinizdən)' when v_ids is not null then ' (' || coalesce((select name from buildings where id = me.building_id), 'yaxın bina') || ')' else '' end || ' soruşur 🏢',
    left(trim(p_question), 200), jsonb_build_object('screen', 'bq', 'id', v_id));
  return v_id;
end $$;

-- ═══ 3. Tətbiq ikonunda oxunmamış bildiriş sayı (iPhone; Android telefon markasından asılı) ═══
create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare msgs jsonb; v_badge int;
begin
  select count(*) into v_badge from notifications where user_id = new.user_id and read_at is null;
  select jsonb_agg(jsonb_build_object('to', token, 'title', new.title, 'body', new.body,
                                      'data', new.data, 'sound', 'default', 'channelId', 'default',
                                      'badge', least(v_badge, 99)))
    into msgs from push_tokens where user_id = new.user_id;
  if msgs is not null then
    begin
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := msgs,
        headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end if;
  return new;
end $$;

-- ═══ 4. Admin: "Kim nə etdi" — bütün fəaliyyət lenti (təmizləmək olur, məlumat silinmir) ═══
create or replace function public.admin_activity(p_limit int default 200, p_all boolean default false)
returns json
language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz; v_super boolean := public.is_superadmin(); r json;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select coalesce((select value::timestamptz from app_settings where key = 'activity_cleared:' || auth.uid()), now() - interval '30 days')
    into v_from;
  if p_all then v_from := now() - interval '30 days'; end if;
  with ev as (
    select r.created_at at, r.user_id who, case r.type when 'down' then '⚠️' else '✅' end icon,
           case r.type when 'down' then case when r.user_id = i.created_by and r.created_at - i.created_at < interval '5 seconds' then 'problem bildirdi' else '"Məndə də" dedi' end
                else '"gəldi / həll olundu" dedi' end || ': ' || coalesce(i.title, i.kind) txt, 'incident' scr, i.id::text ref
      from incident_reports r join incidents i on i.id = r.incident_id where r.created_at > v_from
    union all
    select c.created_at, c.user_id, '💬', 'problemə şərh yazdı: ' || left(c.body, 120), 'incident', c.incident_id::text
      from incident_comments c where c.created_at > v_from
    union all
    select q.created_at, q.author_id, '🏢', 'binaya soruşdu: ' || q.question || coalesce(' (' || array_length(q.building_ids, 1) || ' bina)', ''), 'bq', q.id::text
      from building_questions q where q.created_at > v_from
    union all
    select a.created_at, a.user_id, case when a.answer then '👍' else '👎' end, 'cavab verdi: ' || left(q.question, 80) || coalesce(' — ' || left(a.comment, 80), ''), 'bq', q.id::text
      from building_answers a join building_questions q on q.id = a.question_id where a.created_at > v_from
    union all
    select p.created_at, p.author_id, '📣', 'icmada paylaşdı (' || p.kind || '): ' || left(coalesce(nullif(p.title, ''), p.body), 120), 'post', p.id::text
      from posts p where p.created_at > v_from
    union all
    select c.created_at, c.user_id, '💬', 'paylaşıma şərh yazdı: ' || left(c.body, 120), 'post', c.post_id::text
      from post_comments c where c.created_at > v_from
    union all
    select l.created_at, l.owner_id, '🏠', 'elan yerləşdirdi: ' || left(coalesce(nullif(l.title, ''), l.kind || ' ' || coalesce(l.deal, '')), 100) || ' [' || l.status || ']', 'listing', l.id::text
      from listings l where l.created_at > v_from
    union all
    select s.created_at, s.customer_id, '🧰', 'xidmət sorğusu göndərdi: ' || left(s.title, 100) || case when s.target_pro is not null then ' → ' || coalesce((select full_name from profiles where id = s.target_pro), '') else ' (hamıya)' end, 'request', s.id::text
      from service_requests s where s.created_at > v_from
    union all
    select o.created_at, o.pro_id, '💼', 'xidmət təklifi verdi' || coalesce(': ' || o.price || ' AZN', '') || ' → ' || coalesce((select title from service_requests where id = o.request_id), ''), 'request', o.request_id::text
      from service_offers o where o.created_at > v_from
    union all
    select c.created_at, c.from_id, '📇', 'nömrə istədi → ' || coalesce((select full_name from profiles where id = c.to_id), '') || ' [' || c.status || ']', null, null
      from contact_requests c where c.created_at > v_from
    union all
    -- şəxsi mesajlar: yalnız baş admin görür, mətni GÖSTƏRİLMİR (kim kimə yazdı)
    select m.created_at, m.sender_id, '✉️', 'mesaj yazdı → ' || coalesce((select full_name from profiles where id = case when cv.a = m.sender_id then cv.b else cv.a end), ''), null, null
      from messages m join conversations cv on cv.id = m.conv_id where v_super and m.created_at > v_from
    union all
    select v.created_at, v.user_id, '🗳', 'sorğuda səs verdi', null, null from poll_votes v where v.created_at > v_from
    union all
    select p.created_at, p.id, '🆕', 'qeydiyyatdan keçdi' || coalesce(' — ' || (select name from buildings where id = p.building_id), ''), 'user', p.id::text
      from profiles p where p.created_at > v_from
    union all
    select l.created_at, l.admin_id, '🛡', 'admin: ' || l.action || coalesce(' · ' || l.target, ''), null, null
      from admin_log l where l.created_at > v_from
  )
  select coalesce(json_agg(x order by x.at desc), '[]'::json) into r from (
    select ev.at, ev.who, coalesce(nullif(trim(pr.full_name), ''), pr.phone, '—') who_name, pr.role who_role,
           (select name from buildings where id = pr.building_id) who_building, ev.icon, ev.txt, ev.scr, ev.ref
      from ev left join profiles pr on pr.id = ev.who
     order by ev.at desc limit greatest(10, least(coalesce(p_limit, 200), 1000))
  ) x;
  return json_build_object('from', v_from, 'items', r);
end $$;
grant execute on function public.admin_activity(int, boolean) to authenticated;

-- "Təmizlə" — yalnız bu adminin lentini boşaldır; məlumat yerində qalır
create or replace function public.admin_activity_clear(p_undo boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if p_undo then
    delete from app_settings where key = 'activity_cleared:' || auth.uid();
  else
    insert into app_settings(key, value) values ('activity_cleared:' || auth.uid(), now()::text)
    on conflict (key) do update set value = excluded.value;
  end if;
end $$;
grant execute on function public.admin_activity_clear(boolean) to authenticated;
