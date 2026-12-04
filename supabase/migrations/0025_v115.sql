-- 0025 (v1.15): admin "bərpa olundu" → hamıdan soruş; xülasə dəqiq; sorğu düzəlişi; şərh bəyənmə qaydası;
-- mesajlar: qarşılıqlı bloklama, mesaj istəyi; hazır cavablar / avto-cavab; partnyor rezervi

-- ═══ 1. MİDA Asistan: "Bu gün" — nə olub, nə vaxtdan nə vaxtadək ═══
create or replace function public.my_day_summary() returns json
language plpgsql stable security definer set search_path = public as $$
declare me profiles; v_area int; v_green int := greatest(1, public.auto_num('incident_green_hours', 2));
begin
  select * into me from profiles where id = auth.uid();
  v_area := coalesce(me.area_id, (select area_id from buildings where id = me.building_id));
  return json_build_object(
    'building', (select name from buildings where id = me.building_id),
    'area', (select name from areas where id = v_area),
    -- mənim binama / ərazimə aid canlı problemlər
    'mine', (select coalesce(json_agg(json_build_object('id', i.id, 'kind', i.kind, 'n', i.confirm_count, 'up', i.restored_count,
                                                        'status', i.status, 'eta', i.eta, 'at', coalesce(i.last_report_at, i.created_at)) order by i.confirm_count desc), '[]'::json)
               from incidents i
              where i.status in ('active', 'pending')
                and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now())
                and ((i.scope = 'building' and i.building_id = me.building_id) or (i.scope = 'area' and i.area_id = v_area) or i.scope = 'global')),
    -- bu gün (Bakı vaxtı ilə) olub-keçən problemlər: nə vaxtdan nə vaxtadək, neçə nəfər bildirib
    'today', (select coalesce(json_agg(json_build_object('id', i.id, 'kind', i.kind, 'n', i.confirm_count,
                                                         'from', i.created_at, 'to', coalesce(i.resolved_at, i.archived_at, i.last_report_at),
                                                         'how', case when i.status = 'resolved' then 'fixed' else 'closed' end)
                                       order by i.created_at), '[]'::json)
               from incidents i
              where i.status in ('resolved', 'archived') and i.kind <> 'diger'
                and coalesce(i.admin_message, '') not like 'Eyni problemlə birləşdirildi%'
                and coalesce(i.archived_from, '') <> 'pending'
                and coalesce(i.resolved_at, i.archived_at, i.last_report_at, i.created_at) >= (date_trunc('day', now() at time zone 'Asia/Baku') at time zone 'Asia/Baku')
                and ((i.scope = 'building' and i.building_id = me.building_id) or (i.scope = 'area' and i.area_id = v_area) or i.scope = 'global')),
    -- ərazidə / bütün MİDA-da (başqa binalarda) növ üzrə
    'around', (select coalesce(json_agg(x order by x.b desc), '[]'::json) from (
                 select i.kind, count(distinct i.building_id) b, sum(i.confirm_count) n
                   from incidents i
                  where i.status in ('active', 'pending') and i.scope = 'building' and i.building_id is distinct from me.building_id
                    and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now())
                  group by i.kind) x),
    'ann', (select coalesce(json_agg(json_build_object('id', a.id, 'title', a.title, 'kind', a.kind, 'at', a.created_at)
                                     order by (a.kind = 'xeberdarliq') desc, a.pinned desc, a.created_at desc), '[]'::json)
              from (select * from announcements a
                     where (a.expires_at is null or a.expires_at > now()) and a.created_at > now() - interval '3 days'
                       and (a.area_id is null or a.area_id = v_area)
                     order by a.created_at desc limit 4) a),
    'questions', (select coalesce(json_agg(json_build_object('id', q.id, 'q', q.question, 'yes', q.yes_count, 'no', q.no_count) order by q.created_at desc), '[]'::json)
                    from (select * from building_questions q
                           where (q.building_id = me.building_id or me.building_id = any(coalesce(q.building_ids, '{}')))
                             and (q.closes_at is null or q.closes_at > now()) and q.created_at > now() - interval '2 days'
                           order by q.created_at desc limit 3) q),
    'help', (select coalesce(json_agg(json_build_object('id', p.id, 'title', p.title, 'kind', p.kind) order by p.created_at desc), '[]'::json)
               from (select * from posts p where p.status = 'active' and p.kind in ('komek', 'itdi')
                        and p.created_at > now() - interval '2 days' and (p.area_id is null or p.area_id = v_area)
                      order by p.created_at desc limit 3) p),
    'polls', (select count(*) from polls pl where pl.is_active and (pl.closes_at is null or pl.closes_at > now())
                and (pl.area_id is null or pl.area_id = v_area) and (pl.building_id is null or pl.building_id = me.building_id)
                and not exists (select 1 from poll_votes v where v.poll_id = pl.id and v.user_id = me.id)),
    'at', now());
end $$;
grant execute on function public.my_day_summary() to authenticated;

-- ═══ 2. Admin "Hamısında bərpa olundu" → hamıdan soruş, cavablara görə bina-bina ═══
alter table incidents add column if not exists admin_restored_at timestamptz;

create or replace function public.incident_restore_ok(p_id bigint) returns boolean
language sql stable security definer set search_path = public as $$
  with i as (select admin_restored_at from incidents where id = p_id),
       r as (select count(*) n, min(created_at) first_at from incident_reports where incident_id = p_id and type = 'restored'),
       d as (select count(*) n from incident_reports, r where incident_id = p_id and type = 'down' and r.first_at is not null and created_at > r.first_at)
  -- admin "bərpa olundu" deyibsə, 1 sakinin təsdiqi kifayətdir
  select r.n >= case when (select admin_restored_at from i) is not null then 1 else greatest(1, public.auto_num('incident_restore_min', 2)) end
     and r.n > d.n from r, d;
$$;

create or replace function public.admin_ask_restored(p_kind text, p_area int default null) returns json
language plpgsql security definer set search_path = public as $$
declare r record; v_users uuid[]; n_inc int := 0; n_users int := 0;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  perform public.sys_on();
  for r in
    select * from incidents where kind = p_kind and status in ('active', 'pending') and (p_area is null or area_id = p_area)
  loop
    update incidents set admin_restored_at = now(), restored_asked_at = now(),
           admin_message = 'Admin: bərpa olunub — sakinlərdən soruşulur' where id = r.id;
    select array_agg(u) into v_users from unnest(public.audience(case r.scope when 'global' then 'all' else r.scope end, r.area_id, r.building_id)) u
     where not exists (select 1 from incident_reports x where x.incident_id = r.id and x.user_id = u and x.type = 'restored');
    if v_users is not null then
      perform public.notify_users(v_users,
        case r.kind when 'su' then '💧 Su gəldi?' when 'isiq' then '⚡ İşıq gəldi?' when 'qaz' then '🔥 Qaz gəldi?'
                    when 'internet' then '📶 İnternet gəldi?' when 'istilik' then '🌡 İstilik gəldi?' when 'lift' then '🛗 Lift işləyir?'
                    else '✅ Problem düzəldi?' end,
        'Bərpa olunduğu bildirilir. Yoxlayın — sizdə də düzəlibsə "Hə", hələ yoxdursa "Yox" basın.',
        jsonb_build_object('screen', 'incident', 'id', r.id, 'ask', 'restored'));
      n_users := n_users + coalesce(array_length(v_users, 1), 0);
    end if;
    n_inc := n_inc + 1;
  end loop;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'incident_ask_restored', p_kind, jsonb_build_object('area', p_area, 'incidents', n_inc, 'users', n_users));
  return json_build_object('incidents', n_inc, 'users', n_users);
end $$;
grant execute on function public.admin_ask_restored(text, int) to authenticated;

-- tidy: admin soruşubsa və N saat ərzində binada heç kim "yox" deməyibsə — bina yaşıl (susmaq = razılıq)
create or replace function public.incident_tidy_restore() returns json
language plpgsql security definer set search_path = public as $$
declare v_solo int := greatest(10, public.auto_num('incident_restore_solo_min', 60));
        v_adm int := greatest(1, public.auto_num('incident_admin_silence_hours', 2));
        r record; v_solo_n int := 0; v_ask int := 0; v_adm_n int := 0;
begin
  perform public.sys_on();
  if public.auto_on('incident_auto_restore') then
    for r in
      select i.id from incidents i
       where i.status in ('active', 'pending') and i.restored_count >= 1
         and (select min(created_at) from incident_reports where incident_id = i.id and type = 'restored') < now() - make_interval(mins => v_solo)
         and not exists (select 1 from incident_reports d where d.incident_id = i.id and d.type = 'down'
                          and d.created_at > (select min(created_at) from incident_reports where incident_id = i.id and type = 'restored'))
    loop
      update incidents set status = 'resolved', resolved_at = now(),
             admin_message = coalesce(admin_message, 'Qonşular həll olunduğunu təsdiqlədi') where id = r.id;
      v_solo_n := v_solo_n + 1;
    end loop;
    for r in
      select i.id from incidents i
       where i.status in ('active', 'pending') and i.admin_restored_at is not null
         and i.admin_restored_at < now() - make_interval(hours => v_adm)
         and not exists (select 1 from incident_reports d where d.incident_id = i.id and d.type = 'down' and d.created_at > i.admin_restored_at)
    loop
      update incidents set status = 'resolved', resolved_at = now(), admin_message = 'Bərpa olundu (etiraz olmadı)' where id = r.id;
      v_adm_n := v_adm_n + 1;
    end loop;
  end if;
  for r in select id from incidents where status in ('active', 'pending') and restored_count >= 1 and restored_asked_at is null loop
    if public.incident_ask_restored(r.id) then v_ask := v_ask + 1; end if;
  end loop;
  if v_solo_n + v_adm_n > 0 then perform public.auto_log('incident_restored', null, (v_solo_n + v_adm_n) || ' binada etiraz olmadı — yaşıllaşdı'); end if;
  return json_build_object('solo', v_solo_n, 'admin', v_adm_n, 'asked', v_ask);
end $$;
revoke execute on function public.incident_tidy_restore() from public, anon, authenticated;

-- "hələ yox" deyən olarsa admin bayrağı qalır, amma o bina qırmızı qalır (cavab səsləri ilə)
update app_settings set value = (jsonb_build_object('incident_admin_silence_hours', 2) || coalesce(nullif(trim(value), ''), '{}')::jsonb)::text where key = 'automation';

-- ═══ 3. Sorğular: ərazi binadan götürülür; hər kəs yalnız özünə aid sorğunu görür ═══
create or replace function public.my_area_id() returns int
language sql stable security definer set search_path = public as $$
  select coalesce(p.area_id, (select area_id from buildings where id = p.building_id)) from profiles p where p.id = auth.uid();
$$;

create or replace function public.vote_poll(p_poll bigint, p_option integer) returns void
language plpgsql security definer set search_path = public as $$
declare p polls; me profiles;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  select * into p from polls where id = p_poll;
  select * into me from profiles where id = auth.uid();
  if p.id is null or not p.is_active or (p.closes_at is not null and p.closes_at < now()) then raise exception 'Sorğu bağlıdır'; end if;
  if p_option < 0 or p_option >= array_length(p.options, 1) then raise exception 'Variant yanlışdır'; end if;
  if p.building_id is not null and me.building_id is distinct from p.building_id then raise exception 'Bu sorğu yalnız həmin binanın sakinləri üçündür'; end if;
  if p.area_id is not null and public.my_area_id() is distinct from p.area_id then raise exception 'Bu sorğu başqa ərazi üçündür'; end if;
  insert into poll_votes(poll_id, user_id, option_idx) values (p_poll, auth.uid(), p_option)
  on conflict (poll_id, user_id) do update set option_idx = excluded.option_idx, created_at = now();
end $$;

drop policy if exists polls_read on polls;
create policy polls_read on polls for select using (
  public.is_admin()
  or ((area_id is null or area_id = public.my_area_id())
      and (building_id is null or building_id = (select building_id from profiles where id = auth.uid()))));

-- ═══ 4. Şərhlər: öz yazını bəyənmək olmaz ═══
create or replace function public.react(p_target text, p_id bigint, p_value integer) returns json
language plpgsql security definer set search_path = public as $$
declare v_old smallint; v_up int; v_down int; v_owner uuid;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  if p_target not in ('ic', 'pc', 'post') or p_value not in (-1, 1) then raise exception 'Yanlış reaksiya'; end if;
  v_owner := case p_target when 'pc' then (select user_id from post_comments where id = p_id)
                           when 'ic' then (select user_id from incident_comments where id = p_id)
                           else (select author_id from posts where id = p_id) end;
  if v_owner = auth.uid() then raise exception 'Öz yazınızı bəyənə bilməzsiniz'; end if;
  select value into v_old from reactions where target = p_target and target_id = p_id and user_id = auth.uid();
  if v_old = p_value then
    delete from reactions where target = p_target and target_id = p_id and user_id = auth.uid();
  else
    insert into reactions(target, target_id, user_id, value) values (p_target, p_id, auth.uid(), p_value)
      on conflict (target, target_id, user_id) do update set value = excluded.value, created_at = now();
  end if;
  select count(*) filter (where value = 1), count(*) filter (where value = -1) into v_up, v_down
    from reactions where target = p_target and target_id = p_id;
  if p_target = 'post' then
    delete from post_likes where post_id = p_id and user_id = auth.uid();
    if exists (select 1 from reactions where target = 'post' and target_id = p_id and user_id = auth.uid() and value = 1) then
      insert into post_likes(post_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
    end if;
    perform public.sys_on();
    update posts set likes_count = (select count(*) from post_likes where post_id = p_id), dislikes_count = v_down where id = p_id;
  end if;
  return json_build_object('up', v_up, 'down', v_down,
    'mine', (select value from reactions where target = p_target and target_id = p_id and user_id = auth.uid()));
end $$;

-- admin şərhi səbəblə silir — müəllifə bildiriş
create or replace function public.admin_delete_comment(p_kind text, p_id bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_body text; v_r text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  if p_kind = 'incident' then
    select user_id, body into v_user, v_body from incident_comments where id = p_id;
    delete from incident_comments where id = p_id;
  else
    select user_id, body into v_user, v_body from post_comments where id = p_id;
    delete from post_comments where id = p_id;
  end if;
  if v_user is not null and v_user <> auth.uid() then
    perform public.notify_users(array[v_user], '🗑 Şərhiniz silindi', left(coalesce(v_body, ''), 80) || coalesce(E'\nSəbəb: ' || v_r, ''), '{}'::jsonb);
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'comment_delete', p_kind || ':' || p_id, jsonb_build_object('reason', v_r));
end $$;
grant execute on function public.admin_delete_comment(text, bigint, text) to authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 5. MESAJLAR: söhbəti bağla (hər iki tərəfdə), mesaj istəyi, sil
-- ═══════════════════════════════════════════════════════════════════
alter table conversations add column if not exists started_by uuid;
alter table conversations add column if not exists accepted_at timestamptz;
alter table conversations add column if not exists closed_by uuid;
alter table conversations add column if not exists closed_at timestamptz;
alter table conversations add column if not exists a_hidden_at timestamptz;
alter table conversations add column if not exists b_hidden_at timestamptz;
alter table messages add column if not exists meta jsonb;
alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check check (kind in ('text', 'photo', 'location', 'request', 'system', 'offer', 'slot', 'reserve'));

-- köhnə yazışmalar: artıq qəbul olunmuş say
update conversations c set started_by = coalesce(c.started_by, (select sender_id from messages m where m.conv_id = c.id and m.sender_id is not null order by m.id limit 1)),
       accepted_at = coalesce(c.accepted_at, c.created_at)
 where c.accepted_at is null;

-- qəbul olunubmu: cavab yazılıb / sifarişlə bağlıdır / admin yazıb / istəyi qəbul edib
create or replace function public.conv_accepted(c conversations) returns boolean
language sql stable security definer set search_path = public as $$
  select c.accepted_at is not null or c.started_by is null
      or exists (select 1 from messages m where m.conv_id = c.id and m.sender_id is distinct from c.started_by and m.sender_id is not null)
      or exists (select 1 from messages m where m.conv_id = c.id and m.kind in ('request', 'system'))
      or exists (select 1 from profiles p where p.id = c.started_by and p.role in ('admin', 'superadmin'));
$$;

-- işləmə vaxtı: pros.weekly {"1":["09:00","19:00"],...,"7":null} (Bakı vaxtı)
create or replace function public.pro_is_open(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.avail in ('active', 'booking')
       and (p.weekly -> extract(isodow from now() at time zone 'Asia/Baku')::text) is not null
       and jsonb_typeof(p.weekly -> extract(isodow from now() at time zone 'Asia/Baku')::text) = 'array'
       and (now() at time zone 'Asia/Baku')::time between ((p.weekly -> extract(isodow from now() at time zone 'Asia/Baku')::text) ->> 0)::time
                                                     and ((p.weekly -> extract(isodow from now() at time zone 'Asia/Baku')::text) ->> 1)::time
      from pros p where p.user_id = p_user and p.status = 'approved'), true);
$$;

-- xidmət göstərənin hazır cavabları və avto-cavabı
create table if not exists pro_replies (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 500),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
alter table pro_replies enable row level security;
drop policy if exists pro_replies_own on pro_replies;
create policy pro_replies_own on pro_replies for all using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table pros add column if not exists auto_reply boolean not null default true;
alter table pros add column if not exists auto_reply_text text;

create or replace function public.pro_auto_text(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(p.auto_reply_text), ''),
           'Salam! Hazırda ' || case p.avail when 'busy' then 'işdəyəm' when 'paused' then 'fasilədəyəm' when 'off' then 'iş qəbul etmirəm' else 'iş vaxtım deyil' end
           || '. Mesajınızı gördüm, imkan olan kimi cavab verəcəyəm.'
           || coalesce(' Adətən ' || ((p.weekly -> '1') ->> 0) || '–' || ((p.weekly -> '1') ->> 1) || ' arası işləyirəm.', ''))
    from pros p where p.user_id = p_user;
$$;

create or replace function public.send_message(p_conv bigint, p_kind text, p_body text, p_photos text[] default '{}', p_lat double precision default null,
                                               p_lng double precision default null, p_reply bigint default null, p_request bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
begin
  return public.send_message_x(p_conv, p_kind, p_body, p_photos, p_lat, p_lng, p_reply, p_request, null);
end $$;

create or replace function public.send_message_x(p_conv bigint, p_kind text, p_body text, p_photos text[] default '{}', p_lat double precision default null,
                                                 p_lng double precision default null, p_reply bigint default null, p_request bigint default null, p_meta jsonb default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare c conversations; v_other uuid; v_id bigint; me profiles; v_preview text; v_first boolean; v_req boolean; v_meta jsonb := p_meta;
begin
  select * into c from conversations where id = p_conv;
  if c.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  v_other := case when auth.uid() = c.a then c.b else c.a end;
  if public.is_blocked_between(auth.uid(), v_other) then raise exception 'Bu istifadəçi ilə yazışma mümkün deyil'; end if;
  if c.closed_at is not null then
    raise exception '%', case when c.closed_by = auth.uid() then 'Söhbəti siz bağlamısınız — yazmaq üçün yenidən açın' else 'Qarşı tərəf söhbəti bağlayıb' end;
  end if;
  if p_kind not in ('text', 'photo', 'location', 'request', 'offer', 'slot', 'reserve') then raise exception 'Yanlış mesaj növü'; end if;
  if p_kind = 'text' and trim(coalesce(p_body, '')) = '' then raise exception 'Mesaj boşdur'; end if;
  if p_kind = 'photo' and coalesce(array_length(p_photos, 1), 0) = 0 then raise exception 'Şəkil seçin'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 10 then raise exception 'Bir dəfəyə ən çoxu 10 şəkil'; end if;
  if p_kind = 'location' and (p_lat is null or p_lng is null) then raise exception 'Məkan yoxdur'; end if;
  if p_kind in ('offer', 'slot', 'reserve') then v_meta := coalesce(v_meta, '{}'::jsonb) || jsonb_build_object('status', 'pending'); end if;
  if (select count(*) from messages where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Çox tez-tez yazırsınız, bir az gözləyin';
  end if;
  v_first := not exists (select 1 from messages where conv_id = p_conv and sender_id is not null);
  if v_first and c.started_by is null then update conversations set started_by = auth.uid() where id = p_conv; c.started_by := auth.uid(); end if;
  -- cavab yazan istəyi avtomatik qəbul edir
  if c.started_by is not null and c.started_by <> auth.uid() and c.accepted_at is null then
    update conversations set accepted_at = now() where id = p_conv; c.accepted_at := now();
  end if;
  v_req := not public.conv_accepted(c) and p_kind <> 'request';
  -- qəbul olunmamış istəkdə ən çox 3 mesaj (spam olmasın)
  if v_req and (select count(*) from messages where conv_id = p_conv and sender_id = auth.uid()) >= 3 then
    raise exception 'Qarşı tərəf mesaj istəyinizi hələ qəbul etməyib';
  end if;
  select * into me from profiles where id = auth.uid();
  insert into messages(conv_id, sender_id, kind, body, photos, lat, lng, reply_to, request_id, meta)
  values (p_conv, auth.uid(), p_kind, nullif(left(trim(coalesce(p_body, '')), 4000), ''), coalesce(p_photos, '{}'), p_lat, p_lng,
          (select id from messages where id = p_reply and conv_id = p_conv), p_request, v_meta)
  returning id into v_id;
  v_preview := case p_kind when 'photo' then '📷 Şəkil' || case when array_length(p_photos, 1) > 1 then ' (' || array_length(p_photos, 1) || ')' else '' end
                           when 'location' then '📍 Məkan' when 'request' then '📩 Sifariş'
                           when 'offer' then '💰 Təklif: ' || coalesce(v_meta ->> 'price', '') || ' ₼'
                           when 'slot' then '🕒 Vaxt təklifi'
                           when 'reserve' then '📅 Rezerv istəyi'
                           else left(trim(p_body), 120) end;
  update conversations set last_at = now(), last_text = v_preview,
         a_read_at = case when auth.uid() = a then now() else a_read_at end,
         b_read_at = case when auth.uid() = b then now() else b_read_at end,
         a_hidden_at = null, b_hidden_at = null
   where id = p_conv;
  perform public.notify_users(array[v_other], case when v_req then '📩 Mesaj istəyi: ' || me.full_name else me.full_name end, v_preview,
    jsonb_build_object('screen', 'chat', 'id', p_conv, 'cat', 'message'));

  -- avto-cavab: xidmət göstərən işdə / iş vaxtı deyil → 6 saatda bir dəfə avtomatik cavab
  if exists (select 1 from pros p where p.user_id = v_other and p.status = 'approved' and p.auto_reply)
     and not public.pro_is_open(v_other)
     and not exists (select 1 from messages m where m.conv_id = p_conv and m.sender_id = v_other and (m.meta ->> 'auto') = 'true' and m.created_at > now() - interval '6 hours') then
    insert into messages(conv_id, sender_id, kind, body, meta) values (p_conv, v_other, 'text', public.pro_auto_text(v_other), jsonb_build_object('auto', true));
  end if;
  return v_id;
end $$;
grant execute on function public.send_message_x(bigint, text, text, text[], double precision, double precision, bigint, bigint, jsonb) to authenticated;

-- kart cavabı: təklif / vaxt / rezerv — qəbul və ya rədd
create or replace function public.chat_card_answer(p_msg bigint, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare m messages; c conversations; v_txt text;
begin
  select * into m from messages where id = p_msg;
  select * into c from conversations where id = m.conv_id;
  if m.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  if m.sender_id = auth.uid() then raise exception 'Öz təklifinizə cavab verə bilməzsiniz'; end if;
  if m.kind not in ('offer', 'slot', 'reserve') or coalesce(m.meta ->> 'status', '') <> 'pending' then raise exception 'Artıq cavab verilib'; end if;
  update messages set meta = meta || jsonb_build_object('status', case when p_accept then 'accepted' else 'declined' end,
                                                          'answered_at', now(), 'answer_note', nullif(trim(coalesce(p_note, '')), ''))
   where id = p_msg;
  v_txt := case m.kind when 'offer' then case when p_accept then '✅ Təklif qəbul edildi' else '✖️ Təklif qəbul edilmədi' end
                       when 'slot' then case when p_accept then '✅ Vaxt təsdiqləndi' else '✖️ Bu vaxt uyğun deyil' end
                       else case when p_accept then '✅ Rezerv təsdiqləndi' else '✖️ Rezerv mümkün olmadı' end end
           || coalesce(' — ' || nullif(trim(coalesce(p_note, '')), ''), '');
  insert into messages(conv_id, sender_id, kind, body, reply_to) values (m.conv_id, auth.uid(), 'text', v_txt, m.id);
  update conversations set last_at = now(), last_text = v_txt where id = m.conv_id;
  perform public.notify_users(array[m.sender_id], (select full_name from profiles where id = auth.uid()), v_txt,
    jsonb_build_object('screen', 'chat', 'id', m.conv_id, 'cat', 'message'));
end $$;
grant execute on function public.chat_card_answer(bigint, boolean, text) to authenticated;

-- partnyor məkanında masa rezervi → sahibinə mesaj kimi gedir
create or replace function public.reserve_place(p_place int, p_at timestamptz, p_people int, p_note text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare pl places; v_conv bigint;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  select * into pl from places where id = p_place;
  if pl.id is null or pl.owner_id is null then raise exception 'Bu məkan hələ tətbiqdə rezerv qəbul etmir'; end if;
  if pl.owner_id = auth.uid() then raise exception 'Öz məkanınızda rezerv edə bilməzsiniz'; end if;
  if p_at < now() then raise exception 'Keçmiş vaxtı seçmək olmaz'; end if;
  if p_people < 1 or p_people > 50 then raise exception 'Nəfər sayını yoxlayın'; end if;
  v_conv := public.start_chat(pl.owner_id);
  -- rezerv sifariş sayılır: istək kimi gözləmir
  update conversations set accepted_at = coalesce(accepted_at, now()) where id = v_conv;
  perform public.send_message_x(v_conv, 'reserve', p_note, '{}', null, null, null, null,
    jsonb_build_object('place_id', pl.id, 'place', pl.name, 'at', p_at, 'people', p_people));
  return v_conv;
end $$;
grant execute on function public.reserve_place(int, timestamptz, int, text) to authenticated;

create or replace function public.chat_accept(p_conv bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update conversations set accepted_at = now() where id = p_conv and auth.uid() in (a, b) and started_by is distinct from auth.uid();
end $$;
grant execute on function public.chat_accept(bigint) to authenticated;

-- söhbəti bağla: hər iki tərəf yaza bilmir; yalnız bağlayan yenidən aça bilər
create or replace function public.chat_close(p_conv bigint, p_close boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c conversations; v_other uuid;
begin
  select * into c from conversations where id = p_conv;
  if c.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  v_other := case when auth.uid() = c.a then c.b else c.a end;
  if p_close then
    update conversations set closed_by = auth.uid(), closed_at = now() where id = p_conv;
    insert into messages(conv_id, sender_id, kind, body) values (p_conv, null, 'system', '🔒 Söhbət bağlandı');
  else
    if c.closed_by is distinct from auth.uid() then raise exception 'Söhbəti yalnız bağlayan şəxs aça bilər'; end if;
    update conversations set closed_by = null, closed_at = null where id = p_conv;
    insert into messages(conv_id, sender_id, kind, body) values (p_conv, null, 'system', '🔓 Söhbət yenidən açıldı');
  end if;
end $$;
grant execute on function public.chat_close(bigint, boolean) to authenticated;

-- siyahıdan sil (yalnız özü üçün; yeni mesaj gələndə yenidən görünür)
create or replace function public.chat_hide(p_conv bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update conversations set a_hidden_at = case when auth.uid() = a then now() else a_hidden_at end,
                           b_hidden_at = case when auth.uid() = b then now() else b_hidden_at end
   where id = p_conv and auth.uid() in (a, b);
end $$;
grant execute on function public.chat_hide(bigint) to authenticated;

create or replace function public.my_chats() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by (x->>'last_at') desc), '[]'::json) from (
    select json_build_object('id', c.id, 'last_at', c.last_at, 'last_text', c.last_text,
             'other', o.id, 'name', o.full_name, 'avatar', o.avatar_url, 'is_pro', o.is_pro,
             'unread', (select count(*) from messages m where m.conv_id = c.id and m.sender_id is distinct from auth.uid()
                         and m.created_at > coalesce(case when auth.uid() = c.a then c.a_read_at else c.b_read_at end, 'epoch'::timestamptz)),
             'blocked', public.is_blocked_between(c.a, c.b),
             'closed', c.closed_at is not null,
             'request', not public.conv_accepted(c) and c.started_by is distinct from auth.uid(),
             'pending', not public.conv_accepted(c) and c.started_by = auth.uid()) x
      from conversations c
      join profiles o on o.id = case when auth.uid() = c.a then c.b else c.a end
     where auth.uid() in (c.a, c.b)
       and exists (select 1 from messages m where m.conv_id = c.id)
       and c.last_at > coalesce(case when auth.uid() = c.a then c.a_hidden_at else c.b_hidden_at end, 'epoch'::timestamptz)
  ) q;
$$;

create or replace function public.pro_set_auto_reply(p_on boolean, p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update pros set auto_reply = p_on, auto_reply_text = nullif(left(trim(coalesce(p_text, '')), 500), ''), updated_at = now() where user_id = auth.uid();
  if not found then raise exception 'Əvvəlcə xidmət profilini yaradın'; end if;
end $$;
grant execute on function public.pro_set_auto_reply(boolean, text) to authenticated;
