-- 0026 · v1.16: mavi tik (etibarlı şəxs), elan şərhləri, icma lentində ən yaxşı şərh,
-- aksesuar elanları üçün ayrıca paylaşma icazəsi, partnyor/şəxsi widget məlumatları

-- ── Mavi tik ─────────────────────────────────────────────────────────────
alter table profiles add column if not exists verified boolean not null default false;
alter table profiles add column if not exists verified_note text;
alter table profiles add column if not exists verified_at timestamptz;

-- yalnız admin dəyişə bilər (mövcud guard_profile-a toxunmadan ayrıca qoruyucu)
create or replace function public.guard_verified() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and not public.is_sys() then
    new.verified := old.verified; new.verified_note := old.verified_note; new.verified_at := old.verified_at;
  end if;
  return new;
end $$;
drop trigger if exists guard_verified on profiles;
create trigger guard_verified before update on profiles for each row execute function public.guard_verified();

-- people görünüşünün sonuna "verified" və qeydi əlavə olunur
create or replace view public.people as
 select id, full_name, avatar_url, is_pro, is_owner, points, created_at, role,
        case when ((not hide_phone) or (id = auth.uid()) or is_admin()) then phone else null::text end as phone,
        case when ((not hide_address) or (id = auth.uid()) or is_admin()) then building_id else null::integer end as building_id,
        case when ((not hide_address) or (id = auth.uid()) or is_admin()) then apartment else null::text end as apartment,
        area_id, title, username, verified, verified_note
   from profiles p
  where (status = 'active'::text);

create or replace function public.admin_set_verified(p_user uuid, p_on boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  update profiles set verified = p_on, verified_note = case when p_on then v_note else null end,
                      verified_at = case when p_on then now() else null end
   where id = p_user;
  if p_on then
    perform public.notify_users(array[p_user], '☑️ Hesabınız təsdiqləndi',
      'Adınızın yanında mavi tik görünəcək — etibarlı şəxs' || coalesce(' · ' || v_note, ''), jsonb_build_object('screen', 'profile'));
  end if;
  insert into admin_log(admin_id, action, target, details)
    values (auth.uid(), case when p_on then 'verify' else 'unverify' end, 'user:' || p_user, jsonb_build_object('note', v_note));
end $$;
grant execute on function public.admin_set_verified(uuid, boolean, text) to authenticated;

-- ── Elan (announcement) şərhləri ─────────────────────────────────────────
create table if not exists ann_comments (
  id bigserial primary key,
  ann_id bigint not null references announcements(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  parent_id bigint references ann_comments(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists ann_comments_ann on ann_comments(ann_id);
alter table ann_comments enable row level security;
drop policy if exists ac_read on ann_comments;
create policy ac_read on ann_comments for select using (true);
drop policy if exists ac_delete on ann_comments;
create policy ac_delete on ann_comments for delete using (user_id = auth.uid() or public.is_admin());
grant select, delete on ann_comments to authenticated;
grant select on ann_comments to anon;

alter table reactions drop constraint if exists reactions_target_check;
alter table reactions add constraint reactions_target_check check (target = any (array['ic', 'pc', 'post', 'ac']));

create or replace function public.react(p_target text, p_id bigint, p_value integer)
returns json language plpgsql security definer set search_path = public as $$
declare v_old smallint; v_up int; v_down int; v_owner uuid;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  if p_target not in ('ic', 'pc', 'post', 'ac') or p_value not in (-1, 1) then raise exception 'Yanlış reaksiya'; end if;
  v_owner := case p_target when 'pc' then (select user_id from post_comments where id = p_id)
                           when 'ic' then (select user_id from incident_comments where id = p_id)
                           when 'ac' then (select user_id from ann_comments where id = p_id)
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

create or replace function public.add_comment(p_kind text, p_id bigint, p_body text, p_parent bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_parent_user uuid; me profiles;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Hesabınız aktiv deyil'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Şərh boşdur'; end if;
  if p_kind = 'incident' then
    if p_parent is not null then select user_id into v_parent_user from incident_comments where id = p_parent and incident_id = p_id; end if;
    insert into incident_comments(incident_id, user_id, body, parent_id) values (p_id, me.id, left(trim(p_body), 1000), p_parent) returning id into v_id;
  elsif p_kind = 'ann' then
    if not exists (select 1 from announcements where id = p_id) then raise exception 'Elan tapılmadı'; end if;
    if p_parent is not null then select user_id into v_parent_user from ann_comments where id = p_parent and ann_id = p_id; end if;
    insert into ann_comments(ann_id, user_id, body, parent_id) values (p_id, me.id, left(trim(p_body), 1000), p_parent) returning id into v_id;
  else
    if p_parent is not null then select user_id into v_parent_user from post_comments where id = p_parent and post_id = p_id; end if;
    insert into post_comments(post_id, user_id, body, parent_id) values (p_id, me.id, left(trim(p_body), 1000), p_parent) returning id into v_id;
  end if;
  if v_parent_user is not null and v_parent_user <> me.id and not public.is_blocked_between(me.id, v_parent_user) then
    perform public.notify_users(array[v_parent_user], '💬 ' || me.full_name || ' sizə cavab yazdı', left(trim(p_body), 120),
      jsonb_build_object('screen', case p_kind when 'incident' then 'incident' when 'ann' then 'ann' else 'post' end, 'id', p_id, 'cat', 'community'));
  end if;
  return v_id;
end $$;

create or replace function public.admin_delete_comment(p_kind text, p_id bigint, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_body text; v_r text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  if p_kind = 'incident' then
    select user_id, body into v_user, v_body from incident_comments where id = p_id;
    delete from incident_comments where id = p_id;
  elsif p_kind = 'ann' then
    select user_id, body into v_user, v_body from ann_comments where id = p_id;
    delete from ann_comments where id = p_id;
  else
    select user_id, body into v_user, v_body from post_comments where id = p_id;
    delete from post_comments where id = p_id;
  end if;
  if v_user is not null and v_user <> auth.uid() then
    perform public.notify_users(array[v_user], '🗑 Şərhiniz silindi', left(coalesce(v_body, ''), 80) || coalesce(E'\nSəbəb: ' || v_r, ''), '{}'::jsonb);
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'comment_delete', p_kind || ':' || p_id, jsonb_build_object('reason', v_r));
end $$;

create or replace function public.comments_thread(p_kind text, p_id bigint)
returns json language plpgsql stable security definer set search_path = public as $$
declare v json; v_t text := case p_kind when 'incident' then 'ic' when 'ann' then 'ac' else 'pc' end;
begin
  select coalesce(json_agg(x order by x.created_at, x.id), '[]'::json) into v from (
    select c.id, c.parent_id, c.body, c.created_at, c.user_id, p.full_name as name, p.avatar_url as avatar, p.title, p.username, p.verified,
           (select count(*) from reactions r where r.target = v_t and r.target_id = c.id and r.value = 1) as up,
           (select count(*) from reactions r where r.target = v_t and r.target_id = c.id and r.value = -1) as down,
           (select value from reactions r where r.target = v_t and r.target_id = c.id and r.user_id = auth.uid()) as mine,
           (c.user_id = auth.uid() or public.is_admin()) as can_delete
      from (select id, parent_id, body, created_at, user_id from incident_comments where p_kind = 'incident' and incident_id = p_id
            union all
            select id, parent_id, body, created_at, user_id from ann_comments where p_kind = 'ann' and ann_id = p_id
            union all
            select id, parent_id, body, created_at, user_id from post_comments where p_kind not in ('incident', 'ann') and post_id = p_id) c
      join profiles p on p.id = c.user_id
     where not public.is_blocked_between(auth.uid(), c.user_id)) x;
  return v;
end $$;

-- elanlar siyahısı üçün şərh sayları
create or replace function public.ann_comment_counts(p_ids bigint[])
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_object_agg(ann_id, n), '{}'::json)
    from (select ann_id, count(*) n from ann_comments where ann_id = any(p_ids) group by ann_id) x;
$$;
grant execute on function public.ann_comment_counts(bigint[]) to anon, authenticated;

-- ── İcma lenti: hər postun ən çox bəyənilən şərhi ────────────────────────
create or replace function public.posts_top_comments(p_ids bigint[])
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_object_agg(post_id, json_build_object('body', body, 'name', name, 'up', up, 'verified', verified)), '{}'::json)
    from (
      select distinct on (c.post_id) c.post_id, left(c.body, 160) body, p.full_name name, p.verified,
             (select count(*) from reactions r where r.target = 'pc' and r.target_id = c.id and r.value = 1) up
        from post_comments c join profiles p on p.id = c.user_id
       where c.post_id = any(p_ids) and c.parent_id is null and not public.is_blocked_between(auth.uid(), c.user_id)
       order by c.post_id,
                (select count(*) from reactions r where r.target = 'pc' and r.target_id = c.id and r.value = 1) desc,
                c.created_at) x;
$$;
grant execute on function public.posts_top_comments(bigint[]) to authenticated;

-- ── Aksesuar (part) elanları üçün ayrıca icazə ───────────────────────────
create or replace function public.listing_estate_rule() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg jsonb := public.estate_cfg(); a estate_agents; v_used int; v_agent boolean; v_key text;
begin
  if public.is_admin() or public.is_sys() then return new; end if;
  if tg_op = 'UPDATE' and old.kind = new.kind then return new; end if;
  if not public.estate_on(new.kind) then
    raise exception '%', case when new.kind = 'estate' then 'Əmlak bölməsi hazırda bağlıdır' else 'Avto elanları hazırda bağlıdır' end;
  end if;
  select * into a from estate_agents where user_id = auth.uid();
  v_agent := coalesce((cfg ->> 'agents')::boolean, false) and a.status = 'active';
  if new.kind <> 'estate' then
    -- aksesuar üçün ayrıca açar; yoxdursa avto açarı keçərlidir (köhnə davranış)
    v_key := case when new.kind = 'part' and cfg ? 'part_resident_post' then 'part_resident_post' else 'auto_resident_post' end;
    if v_agent or coalesce((cfg ->> v_key)::boolean, false) then return new; end if;
    raise exception '%', case when new.kind = 'part' then 'Aksesuar elanlarını hazırda yalnız admin yerləşdirir' else 'Avto elanlarını hazırda yalnız admin yerləşdirir' end;
  end if;
  if v_agent then
    select count(*) into v_used from listings where owner_id = auth.uid() and kind = 'estate' and status in ('active', 'pending') and id is distinct from new.id;
    if v_used >= a.max_active then
      raise exception 'Paketinizin limiti dolub (% aktiv elan). Köhnə elanı bağlayın və ya paketi yüksəldin.', a.max_active;
    end if;
    new.by_agent := true;
    new.status := 'active';
    new.approved_at := now();
    new.expires_at := now() + make_interval(days => coalesce((public.estate_pkg(a.package) ->> 'days')::int, 30));
    return new;
  end if;
  if coalesce((cfg ->> 'resident_post')::boolean, false) then return new; end if;
  raise exception 'Əmlak elanlarını hazırda yalnız admin və təsdiqlənmiş əmlakçılar yerləşdirir';
end $$;

create or replace function public.estate_settings() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'enabled', public.estate_on('estate'),
    'auto_enabled', public.estate_on('auto'),
    'resident_post', coalesce((public.estate_cfg() ->> 'resident_post')::boolean, false),
    'auto_resident_post', coalesce((public.estate_cfg() ->> 'auto_resident_post')::boolean, false),
    'part_resident_post', coalesce((public.estate_cfg() ->> 'part_resident_post')::boolean, (public.estate_cfg() ->> 'auto_resident_post')::boolean, false),
    'agents', coalesce((public.estate_cfg() ->> 'agents')::boolean, false),
    'packages', public.estate_cfg() -> 'packages',
    'me', (select json_build_object('status', a.status, 'package', a.package, 'max', a.max_active, 'vip', a.vip_quota, 'company', a.company,
                                    'used', (select count(*) from listings l where l.owner_id = a.user_id and l.kind = 'estate' and l.status in ('active', 'pending')),
                                    'vip_used', (select count(*) from listings l where l.owner_id = a.user_id and l.status = 'active' and l.featured_until > now()))
             from estate_agents a where a.user_id = auth.uid()));
$$;

-- ── Widgetlər: partnyor və "Mənim" (şəxsi kodla), xəbərlər (açıq) ─────────
create or replace function public.widget_personal(p_token text, p_kind text) returns json
language plpgsql stable security definer set search_path = public as $$
declare u uuid; v json;
begin
  u := public.widget_resolve(p_token);
  if u is null then return json_build_object('error', 'token'); end if;
  if p_kind = 'pro' then
    with open_req as (
      select r.id, r.title, r.created_at, b.name as bname
        from service_requests r left join buildings b on b.id = r.building_id
       where r.status = 'open' and r.created_at > now() - interval '7 days' and r.customer_id <> u
         and (r.target_pro = u or (r.target_pro is null and r.category_id in
               (select category_id from pro_categories where user_id = u and coalesce(is_active, true))))
         and not exists (select 1 from service_offers o where o.request_id = r.id and o.pro_id = u))
    select json_build_object(
      'kind', 'pro',
      'open', (select count(*) from open_req),
      'name', (select full_name from profiles where id = u),
      'today', (select count(*) from service_requests r join service_offers o on o.id = r.chosen_offer
                 where o.pro_id = u and r.status = 'assigned'
                   and coalesce(r.slot_at, o.slot_at)::date = (now() at time zone 'Asia/Baku')::date),
      'latest', (select coalesce(json_agg(json_build_object('t', left(x.title, 40), 'b', x.bname, 'at', x.created_at)), '[]'::json)
                   from (select * from open_req order by created_at desc limit 2) x),
      'next', (select json_build_object('t', left(r.title, 40), 'at', to_char(coalesce(r.slot_at, o.slot_at) at time zone 'Asia/Baku', 'DD.MM HH24:MI'), 'addr', coalesce(r.address, b.name))
                 from service_requests r join service_offers o on o.id = r.chosen_offer left join buildings b on b.id = r.building_id
                where o.pro_id = u and r.status = 'assigned' and coalesce(r.slot_at, o.slot_at) > now()
                order by coalesce(r.slot_at, o.slot_at) limit 1),
      'rating', (select rating_avg from pros where user_id = u),
      'reviews', (select rating_count from pros where user_id = u)) into v;
  elsif p_kind = 'estate' then
    select json_build_object(
      'kind', 'estate',
      'active', (select count(*) from listings where owner_id = u and status = 'active'),
      'max', (select max_active from estate_agents where user_id = u),
      'package', (select package from estate_agents where user_id = u),
      'vip_used', (select count(*) from listings where owner_id = u and status = 'active' and featured_until > now()),
      'vip', (select vip_quota from estate_agents where user_id = u),
      'views', (select coalesce(sum(views), 0) from listings where owner_id = u and status = 'active'),
      'last', (select json_build_object('t', left(coalesce(title, ''), 40), 'closed', closed_reason)
                 from listings where owner_id = u order by coalesce(closed_at, created_at) desc limit 1)) into v;
  elsif p_kind = 'partner' then
    -- partnyor: sakin kartı ilə gələnlər, baxışlar, zənglər, reytinq
    with pl as (select * from places where owner_id = u and is_active order by is_partner desc, id limit 1),
         d as (select (now() at time zone 'Asia/Baku')::date as today)
    select json_build_object(
      'kind', 'partner',
      'name', (select name from pl),
      'has', exists (select 1 from pl),
      'partner', (select is_partner from pl),
      'scans_today', (select count(*) from card_scans s, d where s.place_id = (select id from pl) and (s.created_at at time zone 'Asia/Baku')::date = d.today),
      'scans_month', (select count(*) from card_scans s where s.place_id = (select id from pl) and s.created_at > date_trunc('month', now())),
      'sum_month', (select coalesce(sum(coalesce(s.paid, s.amount)), 0) from card_scans s where s.place_id = (select id from pl) and s.created_at > date_trunc('month', now())),
      'views_today', (select count(*) from place_events e, d where e.place_id = (select id from pl) and e.kind = 'view' and (e.created_at at time zone 'Asia/Baku')::date = d.today),
      'calls_week', (select count(*) from place_events e where e.place_id = (select id from pl) and e.kind in ('call', 'whatsapp', 'route') and e.created_at > now() - interval '7 days'),
      'rating', (select rating_avg from pl),
      'reviews', (select rating_count from pl),
      'new_reviews', (select count(*) from place_reviews r where r.place_id = (select id from pl) and r.reply is null and r.created_at > now() - interval '14 days'),
      'flash', (select case when flash_until > now() then flash_text end from pl)) into v;
  elsif p_kind = 'me' then
    -- sakin: oxunmamışlar, sorğularım, bonus
    select json_build_object(
      'kind', 'me',
      'name', (select full_name from profiles where id = u),
      'notif', (select count(*) from notifications where user_id = u and read_at is null and created_at > now() - interval '30 days'),
      'chats', (select count(*) from conversations c where (c.a = u and (c.a_read_at is null or c.a_read_at < c.last_at) and c.a_hidden_at is null)
                                                   or (c.b = u and (c.b_read_at is null or c.b_read_at < c.last_at) and c.b_hidden_at is null)),
      'req_open', (select count(*) from service_requests where customer_id = u and status = 'open'),
      'offers', (select coalesce(sum(offers_count), 0) from service_requests where customer_id = u and status = 'open'),
      'job', (select json_build_object('t', left(r.title, 40), 'at', to_char(coalesce(r.slot_at, o.slot_at) at time zone 'Asia/Baku', 'DD.MM HH24:MI'))
                from service_requests r join service_offers o on o.id = r.chosen_offer
               where r.customer_id = u and r.status = 'assigned' and coalesce(r.slot_at, o.slot_at) > now()
               order by coalesce(r.slot_at, o.slot_at) limit 1),
      'points', (select points from profiles where id = u)) into v;
  else
    v := json_build_object('error', 'kind');
  end if;
  return v;
end $$;
grant execute on function public.widget_personal(text, text) to anon, authenticated;

create or replace function public.widget_news(p_area int default null, p_lang text default 'az')
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'ann', (select coalesce(json_agg(json_build_object('id', a.id, 't', left(a.title, 60), 'k', a.kind,
                     'ago', case when a.created_at > now() - interval '1 hour' then 'indi'
                                 when a.created_at > now() - interval '1 day' then extract(hour from now() - a.created_at)::int || ' saat'
                                 else to_char(a.created_at at time zone 'Asia/Baku', 'DD.MM') end) order by a.pinned desc, a.created_at desc), '[]'::json)
              from (select * from announcements
                     where (expires_at is null or expires_at > now()) and (p_area is null or area_id is null or area_id = p_area)
                     order by pinned desc, created_at desc limit 3) a),
    'poll', (select json_build_object('id', id, 'q', left(question, 70)) from polls
              where is_active and (closes_at is null or closes_at > now()) and (p_area is null or area_id is null or area_id = p_area)
              order by created_at desc limit 1),
    'posts', (select count(*) from posts where status = 'active' and created_at > now() - interval '24 hours'
                and (p_area is null or area_id is null or area_id = p_area)));
$$;
grant execute on function public.widget_news(int, text) to anon, authenticated;
