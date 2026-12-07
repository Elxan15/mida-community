-- 0040: Xatırlatmalar — heyvanın öz qayğı vaxtları, şəxsi xatırlatmalar, «su/qaz/işıq gələndə bildir», problemi izlə;
--       bildiriş səsi (kateqoriyaya görə səssiz) və şəxsi sakit saatlar; asistan: ehtiyac pəncərəsi, söhbəti silmək

-- ═════════ 1. Cədvəllər ═════════
create table if not exists reminders (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  pet_id bigint references pets(id) on delete cascade,
  care text,
  title text not null check (length(trim(title)) between 1 and 80),
  emoji text not null default '⏰',
  h int not null check (h between 0 and 23),
  m int not null default 0 check (m between 0 and 59),
  days int[] not null default '{}',
  once_on date,
  "on" boolean not null default true,
  last_slot text,
  created_at timestamptz not null default now());
create index if not exists reminders_user_idx on reminders(user_id);
create index if not exists reminders_pet_idx on reminders(pet_id) where pet_id is not null;
alter table reminders enable row level security;

create table if not exists incident_watches (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  what text,                       -- su / qaz / isiq … (binamda)
  incident_id bigint references incidents(id) on delete cascade,  -- konkret problemi izlə
  on_start boolean not null default false,
  on_end boolean not null default true,
  always boolean not null default false,
  created_at timestamptz not null default now(),
  check ((what is null) <> (incident_id is null)));
create unique index if not exists incident_watches_what_uq on incident_watches(user_id, what) where what is not null;
create unique index if not exists incident_watches_inc_uq on incident_watches(user_id, incident_id) where incident_id is not null;
create index if not exists incident_watches_inc_idx on incident_watches(incident_id) where incident_id is not null;
alter table incident_watches enable row level security;

-- ═════════ 2. Heyvanın cədvəli: sahibin öz vaxtları, yoxdursa növə görə standart ═════════
create or replace function public.pet_sched(p_pet bigint) returns table(kind text, h int, m int, days int[], alt boolean, "on" boolean)
language sql stable security definer set search_path = public as $$
  select r.care, r.h, r.m, r.days, false, r."on" from reminders r where r.pet_id = p_pet and r.care is not null
  union all
  select s.kind, s.h, 0, case when s.dow is null then '{}'::int[] else array[s.dow] end, s.alt, true
    from pets p, public.buddy_schedule(p.species) s
   where p.id = p_pet and not exists (select 1 from reminders r where r.pet_id = p_pet and r.care is not null);
$$;

create or replace function public.buddy_today(p_pet bigint) returns json
language sql stable security definer set search_path = public as $$
  with b as (select (now() at time zone 'Asia/Baku') t)
  select coalesce(json_agg(json_build_object('kind', s.kind, 'h', s.h, 'm', s.m,
           'done', exists (select 1 from pet_care c where c.pet_id = p_pet and c.kind = s.kind
                            and c.at >= ((date_trunc('day', b.t) + make_interval(hours => s.h, mins => s.m) - interval '3 hours') at time zone 'Asia/Baku'))) order by s.h, s.m), '[]'::json)
  from b, public.pet_sched(p_pet) s
  where s."on" and (cardinality(s.days) = 0 or extract(dow from b.t)::int = any(s.days))
    and (not s.alt or extract(doy from b.t)::int % 2 = 0);
$$;

-- sahib üçün: redaktə ediləcək siyahı
create or replace function public.pet_sched_get(p_pet bigint) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'custom', exists (select 1 from reminders r where r.pet_id = p_pet and r.care is not null),
    'items', coalesce((select json_agg(json_build_object('kind', s.kind, 'h', s.h, 'm', s.m, 'days', s.days, 'on', s."on") order by s.h, s.m) from public.pet_sched(p_pet) s), '[]'::json))
  where exists (select 1 from pets where id = p_pet and owner_id = auth.uid());
$$;

create or replace function public.pet_sched_save(p_pet bigint, p_items jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare x jsonb;
begin
  if not exists (select 1 from pets where id = p_pet and owner_id = auth.uid()) then raise exception 'Heyvan tapılmadı'; end if;
  delete from reminders where pet_id = p_pet and care is not null;
  if p_items is not null then
    if jsonb_array_length(p_items) > 20 then raise exception 'Ən çoxu 20 vaxt'; end if;
    for x in select * from jsonb_array_elements(p_items) loop
      if (x->>'kind') not in ('food', 'water', 'walk', 'play', 'litter', 'cage', 'tank', 'talk', 'sun', 'pet') then continue; end if;
      insert into reminders(user_id, pet_id, care, title, h, m, days, "on")
      values (auth.uid(), p_pet, x->>'kind', x->>'kind', least(23, greatest(0, (x->>'h')::int)), least(59, greatest(0, coalesce((x->>'m')::int, 0))),
              coalesce(array(select jsonb_array_elements_text(x->'days')::int), '{}'), coalesce((x->>'on')::boolean, true));
    end loop;
  end if;
  return public.pet_sched_get(p_pet);
end $$;
grant execute on function public.pet_sched_get(bigint) to authenticated;
grant execute on function public.pet_sched_save(bigint, jsonb) to authenticated;
grant execute on function public.buddy_today(bigint) to authenticated;
revoke execute on function public.pet_sched(bigint) from public, anon;
grant execute on function public.pet_sched(bigint) to authenticated;

-- ═════════ 3. Asistan: hazırda gözləyən ehtiyac (pəncərə üçün) + söhbəti silmək ═════════
-- slotlu mesajlar təkrar göndərilməsin deyə gizlədilir (silinmir): ayrıca bayraq
alter table pet_buddy_msgs add column if not exists hidden boolean not null default false;
create or replace function public.buddy_clear() returns void
language sql security definer set search_path = public as $$
  delete from pet_buddy_msgs where user_id = auth.uid() and slot is null;
  update pet_buddy_msgs set hidden = true where user_id = auth.uid() and slot is not null;
$$;
grant execute on function public.buddy_clear() to authenticated;

-- msgs və need gizlədilənləri göstərməsin
create or replace function public.buddy_state() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'pet', case when pt.id is not null then json_build_object('id', pt.id, 'name', pt.name, 'species', pt.species, 'photo', pt.photos[1], 'vaccine_at', pt.vaccine_at, 'born', pt.born) end,
    'push', me.buddy_push,
    'today', case when pt.id is not null then public.buddy_today(pt.id) else '[]'::json end,
    'need', (select json_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'at', m.created_at)
               from pet_buddy_msgs m
              where m.user_id = me.id and m.pet_id = pt.id and m.created_at > now() - interval '4 hours'
                and m.kind in ('food', 'water', 'walk', 'play', 'litter', 'cage', 'tank', 'talk', 'sun')
                and not exists (select 1 from pet_care c where c.pet_id = pt.id and c.kind = m.kind and c.at > m.created_at - interval '3 hours')
              order by m.created_at desc limit 1),
    'msgs', coalesce((select json_agg(json_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'at', m.created_at) order by m.created_at)
                        from (select * from pet_buddy_msgs where user_id = me.id and not hidden and (pet_id is null or pet_id = pt.id) order by created_at desc limit 15) m), '[]'::json),
    'mine', coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'species', x.species, 'photo', x.photos[1]) order by x.created_at)
                        from pets x where x.owner_id = me.id and not x.hidden), '[]'::json))
  from profiles me left join pets pt on pt.id = me.buddy_pet_id and pt.owner_id = me.id
  where me.id = auth.uid();
$$;

-- ═════════ 4. Hər 5 dəqiqə: heyvanın qayğı vaxtları (sahibin öz vaxtları ilə) ═════════
create or replace function public.buddy_tick() returns int
language plpgsql security definer set search_path = public as $$
declare r record; s record; v_now timestamp := now() at time zone 'Asia/Baku'; v_h int := extract(hour from v_now); v_day date := v_now::date;
        v_slot text; v_body text; n int := 0; v_push int; v_title text; t timestamp;
begin
  for r in select me.id uid, me.buddy_push, pt.* from profiles me join pets pt on pt.id = me.buddy_pet_id and pt.owner_id = me.id
            where me.status = 'active' and not pt.hidden loop
    select count(*) into v_push from pet_buddy_msgs where user_id = r.uid and slot is not null and created_at > now() - interval '20 hours' and kind not in ('hello', 'tip');
    v_title := (case r.species when 'dog' then '🐶 ' when 'cat' then '🐱 ' when 'bird' then '🦜 ' when 'fish' then '🐠 ' when 'rabbit' then '🐰 ' when 'hamster' then '🐹 ' when 'turtle' then '🐢 ' else '🐾 ' end) || r.name;
    for s in select * from public.pet_sched(r.id) x
              where x."on" and (cardinality(x.days) = 0 or extract(dow from v_now)::int = any(x.days)) and (not x.alt or extract(doy from v_now)::int % 2 = 0) loop
      t := v_day + make_interval(hours => s.h, mins => s.m);
      v_slot := v_day || ':' || s.kind || ':' || s.h || ':' || s.m;
      if v_now >= t and v_now < t + interval '30 minutes' then
        continue when exists (select 1 from pet_care c where c.pet_id = r.id and c.kind = s.kind and c.at > (t - interval '3 hours') at time zone 'Asia/Baku');
        v_body := public.buddy_line(r.species, s.kind, r.name);
        insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, s.kind, v_body, v_slot) on conflict (user_id, slot) do nothing;
        if found then
          n := n + 1;
          if r.buddy_push and v_push < 5 then
            v_push := v_push + 1;
            perform public.notify_users(array[r.uid], v_title, v_body, jsonb_build_object('screen', 'ai', 'cat', 'pets', 'image', r.photos[1]));
          end if;
        end if;
      elsif s.kind in ('food', 'water', 'walk') and v_now >= t + interval '2 hours' and v_now < t + interval '150 minutes' then
        continue when not exists (select 1 from pet_buddy_msgs m where m.user_id = r.uid and m.slot = v_slot);
        continue when exists (select 1 from pet_care c where c.pet_id = r.id and c.kind = s.kind and c.at > (t - interval '3 hours') at time zone 'Asia/Baku');
        v_body := public.buddy_line(r.species, 'again', r.name) || ' ' || public.buddy_line(r.species, s.kind, r.name);
        insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, s.kind, v_body, v_slot || ':again') on conflict (user_id, slot) do nothing;
        if found and r.buddy_push and v_push < 5 then
          v_push := v_push + 1;
          perform public.notify_users(array[r.uid], v_title, v_body, jsonb_build_object('screen', 'ai', 'cat', 'pets', 'image', r.photos[1]));
        end if;
      end if;
    end loop;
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
    if v_h = 12 and extract(dow from v_now)::int in (2, 5) then
      insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, 'tip', public.buddy_line(r.species, 'tip', r.name), 'tip:' || v_day) on conflict do nothing;
    end if;
  end loop;
  delete from pet_buddy_msgs where created_at < now() - interval '60 days';
  return n;
end $$;
revoke execute on function public.buddy_tick() from public, anon, authenticated;

-- ═════════ 5. Şəxsi xatırlatmalar ═════════
create or replace function public.reminders_tick() returns int
language plpgsql security definer set search_path = public as $$
declare r reminders; v_now timestamp := now() at time zone 'Asia/Baku'; v_day date := v_now::date; t timestamp; n int := 0;
begin
  for r in select x.* from reminders x join profiles p on p.id = x.user_id and p.status = 'active'
            where x.pet_id is null and x."on" loop
    if r.once_on is not null then
      t := r.once_on + make_interval(hours => r.h, mins => r.m);
      continue when not (v_now >= t and v_now < t + interval '30 minutes');
      update reminders set "on" = false, last_slot = v_day::text where id = r.id;
    else
      continue when cardinality(r.days) > 0 and not (extract(dow from v_now)::int = any(r.days));
      t := v_day + make_interval(hours => r.h, mins => r.m);
      continue when not (v_now >= t and v_now < t + interval '30 minutes');
      continue when r.last_slot = v_day::text;
      update reminders set last_slot = v_day::text where id = r.id;
    end if;
    perform public.notify_users(array[r.user_id], r.emoji || ' ' || r.title, 'Xatırlatma · ' || lpad(r.h::text, 2, '0') || ':' || lpad(r.m::text, 2, '0'),
      jsonb_build_object('screen', 'reminders', 'cat', 'reminder'));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.reminders_tick() from public, anon, authenticated;

create or replace function public.reminder_save(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint := nullif(p->>'id', '')::bigint; v_days int[] := coalesce(array(select jsonb_array_elements_text(coalesce(p->'days', '[]'::jsonb))::int), '{}');
        v_once date := nullif(p->>'once_on', '')::date;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if length(trim(coalesce(p->>'title', ''))) < 1 then raise exception 'Nəyi xatırladım? Yazın'; end if;
  if v_once is not null and v_once < (now() at time zone 'Asia/Baku')::date then raise exception 'Keçmiş tarix seçilib'; end if;
  if v_id is null then
    if (select count(*) from reminders where user_id = auth.uid() and pet_id is null) >= 30 then raise exception 'Ən çoxu 30 xatırlatma'; end if;
    insert into reminders(user_id, title, emoji, h, m, days, once_on)
    values (auth.uid(), left(trim(p->>'title'), 80), coalesce(nullif(p->>'emoji', ''), '⏰'), (p->>'h')::int, coalesce((p->>'m')::int, 0), v_days, v_once)
    returning id into v_id;
  else
    update reminders set title = left(trim(p->>'title'), 80), emoji = coalesce(nullif(p->>'emoji', ''), '⏰'), h = (p->>'h')::int, m = coalesce((p->>'m')::int, 0),
                         days = v_days, once_on = v_once, "on" = coalesce((p->>'on')::boolean, true), last_slot = null
     where id = v_id and user_id = auth.uid() and pet_id is null;
  end if;
  return v_id;
end $$;

create or replace function public.reminder_toggle(p_id bigint, p_on boolean, p_delete boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_delete then delete from reminders where id = p_id and user_id = auth.uid() and pet_id is null;
  else update reminders set "on" = p_on, last_slot = case when p_on then null else last_slot end where id = p_id and user_id = auth.uid() and pet_id is null; end if;
end $$;
grant execute on function public.reminder_save(jsonb) to authenticated;
grant execute on function public.reminder_toggle(bigint, boolean, boolean) to authenticated;

-- ═════════ 6. «Gələndə bildir» və «Problemi izlə» ═════════
create or replace function public.inc_word(p_kind text, p_up boolean) returns text
language sql immutable as $$
  select case p_kind
    when 'su' then case when p_up then '💧 Su gəldi' else '💧 Su yoxdur' end
    when 'isiq' then case when p_up then '⚡ İşıq gəldi' else '⚡ İşıq yoxdur' end
    when 'qaz' then case when p_up then '🔥 Qaz gəldi' else '🔥 Qaz yoxdur' end
    when 'istilik' then case when p_up then '🌡 İstilik gəldi' else '🌡 İstilik yoxdur' end
    when 'lift' then case when p_up then '🛗 Lift işləyir' else '🛗 Lift işləmir' end
    when 'internet' then case when p_up then '📶 İnternet gəldi' else '📶 İnternet yoxdur' end
    else case when p_up then '✅ Problem həll olundu' else '⚠️ Problem bildirildi' end end;
$$;

create or replace function public.watch_set(p_what text, p_start boolean, p_end boolean, p_always boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if p_what not in ('su', 'isiq', 'qaz', 'istilik', 'lift', 'internet') then raise exception 'Yanlış seçim'; end if;
  if not coalesce(p_start, false) and not coalesce(p_end, false) then
    delete from incident_watches where user_id = auth.uid() and what = p_what; return;
  end if;
  insert into incident_watches(user_id, what, on_start, on_end, always) values (auth.uid(), p_what, coalesce(p_start, false), coalesce(p_end, false), coalesce(p_always, false))
  on conflict (user_id, what) where what is not null do update set on_start = excluded.on_start, on_end = excluded.on_end, always = excluded.always;
end $$;

create or replace function public.inc_follow(p_id bigint, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if p_on then
    if (select count(*) from incident_watches where user_id = auth.uid() and incident_id is not null) >= 30 then raise exception 'Ən çoxu 30 problem izləmək olar'; end if;
    insert into incident_watches(user_id, incident_id, on_start, on_end) values (auth.uid(), p_id, true, true)
    on conflict (user_id, incident_id) where incident_id is not null do nothing;
  else
    delete from incident_watches where user_id = auth.uid() and incident_id = p_id;
  end if;
  return p_on;
end $$;
create or replace function public.inc_following(p_id bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from incident_watches where user_id = auth.uid() and incident_id = p_id);
$$;
grant execute on function public.watch_set(text, boolean, boolean, boolean) to authenticated;
grant execute on function public.inc_follow(bigint, boolean) to authenticated;
grant execute on function public.inc_following(bigint) to authenticated;

-- problemin vəziyyəti dəyişəndə: «gələndə bildir» istəyənlərə və izləyənlərə xəbər
create or replace function public.trg_incident_watch() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_users uuid[]; v_start boolean; v_end boolean; v_where text;
begin
  v_start := new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') and (tg_op = 'INSERT' or old.status <> 'resolved');
  v_end := tg_op = 'UPDATE' and new.status = 'resolved' and old.status in ('active', 'pending');
  v_where := coalesce((select name from buildings where id = new.building_id), 'Binanızda');
  -- 1) binamda su/qaz/işıq: başlayanda / gələndə
  if (v_start or v_end) and new.kind in ('su', 'isiq', 'qaz', 'istilik', 'lift', 'internet') then
    select array_agg(w.user_id) into v_users
      from incident_watches w join profiles p on p.id = w.user_id and p.status = 'active'
     where w.what = new.kind and ((v_start and w.on_start) or (v_end and w.on_end))
       and (new.scope not in ('building', 'area')
            or (new.scope = 'building' and p.building_id = new.building_id)
            or (new.scope = 'area' and (select area_id from buildings where id = p.building_id) = new.area_id))
       and not exists (select 1 from incident_watches f where f.user_id = w.user_id and f.incident_id = new.id);
    if v_users is not null then
      perform public.notify_users(v_users, public.inc_word(new.kind, v_end),
        case when v_end then 'Bildirməyimi istəmişdiniz — ' || v_where || '. Bəli, artıq var 🙌' else 'Bildirməyimi istəmişdiniz — ' || v_where || ': ' || coalesce(nullif(new.title, ''), 'problem bildirildi') end,
        jsonb_build_object('screen', 'incident', 'id', new.id, 'cat', 'reminder'));
      if v_end then
        delete from incident_watches w where w.what = new.kind and not w.always and w.user_id = any(v_users) and not w.on_start;
        update incident_watches w set on_end = false where w.what = new.kind and not w.always and w.user_id = any(v_users) and w.on_start;
      end if;
    end if;
  end if;
  -- 2) konkret problemi izləyənlər
  if tg_op = 'UPDATE' and (new.status is distinct from old.status or new.eta is distinct from old.eta or new.admin_message is distinct from old.admin_message) then
    select array_agg(w.user_id) into v_users from incident_watches w where w.incident_id = new.id and w.user_id is distinct from coalesce(new.approved_by, '00000000-0000-0000-0000-000000000000'::uuid);
    if v_users is not null then
      perform public.notify_users(v_users,
        case when new.status = 'resolved' then '✅ İzlədiyiniz problem həll olundu'
             when new.status is distinct from old.status and new.status = 'active' then '📌 İzlədiyiniz problem təsdiqləndi'
             when new.status in ('rejected', 'archived') then 'İzlədiyiniz problem bağlandı'
             else '🔄 İzlədiyiniz problemdə yenilik' end,
        coalesce(nullif(new.title, ''), public.inc_word(new.kind, false))
          || case when new.eta is distinct from old.eta and new.eta is not null then ' · Təxmini vaxt: ' || new.eta else '' end
          || case when new.admin_message is distinct from old.admin_message and new.admin_message is not null then ' · ' || left(new.admin_message, 120) else '' end,
        jsonb_build_object('screen', 'incident', 'id', new.id, 'cat', 'reminder'));
      if new.status in ('resolved', 'rejected', 'archived') then delete from incident_watches where incident_id = new.id; end if;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists incident_watch_trg on incidents;
create trigger incident_watch_trg after insert or update of status, eta, admin_message on incidents
  for each row execute function public.trg_incident_watch();

-- ═════════ 7. Xatırlatmalar ekranı üçün hamısı bir yerdə ═════════
create or replace function public.my_reminders() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'items', coalesce((select json_agg(json_build_object('id', r.id, 'title', r.title, 'emoji', r.emoji, 'h', r.h, 'm', r.m, 'days', r.days, 'once_on', r.once_on, 'on', r."on") order by r."on" desc, r.h, r.m)
                         from reminders r where r.user_id = auth.uid() and r.pet_id is null), '[]'::json),
    'watches', coalesce((select json_agg(json_build_object('what', w.what, 'start', w.on_start, 'end', w.on_end, 'always', w.always))
                           from incident_watches w where w.user_id = auth.uid() and w.what is not null), '[]'::json),
    'follows', coalesce((select json_agg(json_build_object('id', i.id, 'kind', i.kind, 'title', i.title, 'status', i.status, 'eta', i.eta) order by w.created_at desc)
                           from incident_watches w join incidents i on i.id = w.incident_id where w.user_id = auth.uid()), '[]'::json),
    'pets', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'species', p.species, 'photo', p.photos[1],
                                                         'custom', exists (select 1 from reminders r where r.pet_id = p.id and r.care is not null)))
                        from pets p where p.owner_id = auth.uid() and not p.hidden), '[]'::json));
$$;
grant execute on function public.my_reminders() to authenticated;

-- ═════════ 8. Bildiriş: kateqoriyaya görə səssiz və şəxsi sakit saatlar ═════════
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
    when 'reminders' then 'reminder'
    else 'system' end);
$$;

create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare msgs jsonb; v_badge int; v_prefs jsonb; v_cat text := public.notif_cat(coalesce(new.data, '{}'::jsonb));
        v_silent boolean; v_h int := extract(hour from now() at time zone 'Asia/Baku'); qf int; qt int;
begin
  select coalesce(notif_prefs, '{}'::jsonb) into v_prefs from profiles where id = new.user_id;
  qf := nullif(v_prefs->>'quiet_from', '')::int; qt := nullif(v_prefs->>'quiet_to', '')::int;
  v_silent := coalesce((v_prefs->>(v_cat || ':silent'))::boolean, false)
           or (coalesce((v_prefs->>'quiet')::boolean, false) and qf is not null and qt is not null and qf <> qt
               and case when qf > qt then v_h >= qf or v_h < qt else v_h >= qf and v_h < qt end);
  select count(*) into v_badge from notifications where user_id = new.user_id and read_at is null;
  select jsonb_agg(jsonb_build_object('to', token, 'title', new.title, 'body', new.body, 'data', new.data,
                                      'sound', case when v_silent then null else 'default' end,
                                      'channelId', case when v_silent then 'silent' else 'default' end,
                                      'priority', case when v_silent then 'normal' else 'high' end,
                                      'badge', least(v_badge, 99)))
    into msgs from push_tokens where user_id = new.user_id;
  if msgs is not null then
    begin
      perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs,
        headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end if;
  return new;
end $$;

-- «Test bildirişi» — telefonda real bildiriş gəlirmi?
create or replace function public.notif_test() returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if exists (select 1 from notifications where user_id = auth.uid() and data->>'test' = '1' and created_at > now() - interval '30 seconds') then
    raise exception 'Bir az gözləyin';
  end if;
  insert into notifications(user_id, title, body, data)
  values (auth.uid(), '🔔 Test bildirişi', 'Bildirişlər işləyir! Bu mesajı telefonunuzda görürsünüzsə, hər şey qaydasındadır.',
          jsonb_build_object('screen', 'notif-settings', 'cat', 'system', 'test', '1'));
  return (select count(*) from push_tokens where user_id = auth.uid());
end $$;
grant execute on function public.notif_test() to authenticated;

-- ═════════ 9. Cron: hər 5 dəqiqə ═════════
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname in ('mida_buddy_tick', 'mida_my_reminders');
    perform cron.schedule('mida_buddy_tick', '*/5 * * * *', 'select public.buddy_tick()');
    perform cron.schedule('mida_my_reminders', '1-59/5 * * * *', 'select public.reminders_tick()');
  end if;
end $$;
