-- 0024 (v1.14): "Gəldi" məntiqi bina-bina, paylaşma icazələri, icma təsdiqi,
-- telefon kitabçası ↔ xidmət göstərən, kateqoriya birləşdirmə

-- ═══════════════════════════════════════════════════════════════════
-- 1. PROBLEM "GƏLDİ" MƏNTİQİ
--    Hər binanın problemi ayrıca izlənir: 🔴 yoxdur → 🟡 gəlir → 🟢 gəldi.
--    🟢 olan bina bir müddət klasterdə yaşıl görünür, sonra arxivə düşür.
-- ═══════════════════════════════════════════════════════════════════
alter table incidents add column if not exists restored_asked_at timestamptz;

create or replace function public.auto_num(p_key text, p_def int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(public.auto_cfg() ->> p_key, '')::int, p_def);
$$;

-- gecə saatları (Bakı vaxtı) — sual bildirişləri göndərilmir
create or replace function public.quiet_now() returns boolean
language sql stable security definer set search_path = public as $$
  select case when public.auto_num('quiet_from', 23) = public.auto_num('quiet_to', 8) then false
              when public.auto_num('quiet_from', 23) > public.auto_num('quiet_to', 8)
                then extract(hour from now() at time zone 'Asia/Baku')::int >= public.auto_num('quiet_from', 23)
                  or extract(hour from now() at time zone 'Asia/Baku')::int < public.auto_num('quiet_to', 8)
              else extract(hour from now() at time zone 'Asia/Baku')::int between public.auto_num('quiet_from', 23) and public.auto_num('quiet_to', 8) - 1 end;
$$;

-- binada "gəldi" deyənlər vs sonradan "hələ yox" deyənlər
create or replace function public.incident_restore_ok(p_id bigint) returns boolean
language sql stable security definer set search_path = public as $$
  with r as (select count(*) n, min(created_at) first_at from incident_reports where incident_id = p_id and type = 'restored'),
       d as (select count(*) n from incident_reports, r where incident_id = p_id and type = 'down' and r.first_at is not null and created_at > r.first_at)
  select r.n >= greatest(1, public.auto_num('incident_restore_min', 2)) and r.n > d.n from r, d;
$$;

-- avtomatik triggerin "gəldi" hissəsi yenilənir (bina üçün push yoxdur — kart özü yaşıllaşır)
create or replace function public.incident_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_mass int := greatest(2, public.auto_int('incident_mass_threshold'));
begin
  if new.confirm_count > coalesce(old.confirm_count, 0) then
    new.last_report_at := now();
    if new.status = 'pending' and public.auto_on('incident_auto_activate')
       and new.confirm_count >= greatest(1, public.auto_int('incident_confirm_threshold')) then
      new.status := 'active';
      new.approved_at := now();
      perform public.auto_log('incident_activate', new.id::text, new.confirm_count || ' bildiriş');
    end if;
    if new.mass_at is null and new.confirm_count >= v_mass and new.status in ('pending', 'active') then
      new.mass_at := now();
      if new.status = 'pending' then new.status := 'active'; new.approved_at := now(); end if;
      perform public.auto_log('incident_mass', new.id::text, new.confirm_count || ' bildiriş');
      if public.auto_on('incident_mass_notify') then
        perform public.notify_users(
          public.audience(case new.scope when 'global' then 'all' else new.scope end, new.area_id, new.building_id),
          '🔴 Kütləvi problem: ' || coalesce(new.title, public.incident_label(new.kind)),
          new.confirm_count || ' sakin bildirib. Admin xəbərdardır.',
          jsonb_build_object('screen', 'incident', 'id', new.id));
      end if;
    end if;
  end if;
  if new.restored_count > coalesce(old.restored_count, 0) and new.status in ('active', 'pending')
     and public.auto_on('incident_auto_restore') and public.incident_restore_ok(new.id) then
    new.status := 'resolved';
    new.resolved_at := now();
    new.admin_message := coalesce(new.admin_message, 'Qonşular həll olunduğunu təsdiqlədi');
    perform public.auto_log('incident_restored', new.id::text, new.restored_count || ' nəfər "gəldi" dedi');
  end if;
  return new;
end $$;

-- ilk "gəldi" → yalnız bu binada problemi bildirənlərə bir dəfə sual (gecə yox — səhər tidy göndərir)
create or replace function public.incident_ask_restored(p_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare v incidents; v_users uuid[];
begin
  select * into v from incidents where id = p_id;
  if v.id is null or v.restored_asked_at is not null or v.status not in ('active', 'pending') or v.restored_count < 1 then return false; end if;
  if public.quiet_now() then return false; end if;
  select array_agg(r.user_id) into v_users from incident_reports r
   where r.incident_id = p_id and r.type = 'down'
     and not exists (select 1 from incident_reports x where x.incident_id = p_id and x.user_id = r.user_id and x.type = 'restored');
  if v_users is not null then
    perform public.notify_users(v_users,
      case v.kind when 'su' then '💧 Su gəldi?' when 'isiq' then '⚡ İşıq gəldi?' when 'qaz' then '🔥 Qaz gəldi?'
                  when 'internet' then '📶 İnternet gəldi?' when 'istilik' then '🌡 İstilik gəldi?' when 'lift' then '🛗 Lift işləyir?'
                  else '✅ Problem düzəldi?' end,
      'Qonşunuz deyir ki, düzəlib. Sizdə də belədirsə — bir toxunuşla qeyd edin.',
      jsonb_build_object('screen', 'incident', 'id', p_id, 'ask', 'restored'));
  end if;
  update incidents set restored_asked_at = now() where id = p_id;
  return true;
end $$;
revoke execute on function public.incident_ask_restored(bigint) from public, anon, authenticated;

create or replace function public.incident_restored_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(old.restored_count, 0) = 0 and new.restored_count >= 1 then
    perform public.incident_ask_restored(new.id);
  end if;
  return null;
end $$;

-- bu sakin bu problemə səs verə bilərmi (öz binası / ərazisi / bildirib / admin)
create or replace function public.can_vote_incident(p_id bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or exists (select 1 from incident_reports r where r.incident_id = p_id and r.user_id = auth.uid())
      or exists (select 1 from incidents i join profiles p on p.id = auth.uid()
                  where i.id = p_id and (i.scope = 'global'
                     or (i.scope = 'building' and i.building_id = p.building_id)
                     or (i.scope = 'area' and i.area_id = (select area_id from buildings where id = p.building_id))));
$$;

-- TƏK düymə: "Gəldi?" → Bəli / Hələ yox
create or replace function public.incident_restore_vote(p_id bigint, p_yes boolean) returns json
language plpgsql security definer set search_path = public as $$
declare v incidents; v_had boolean; v_ins boolean; v_green int := public.auto_num('incident_green_hours', 2); n int;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  select * into v from incidents where id = p_id;
  if v.id is null then raise exception 'Tapılmadı'; end if;
  if not (v.status in ('active', 'pending') or (v.status = 'resolved' and v.resolved_at > now() - make_interval(hours => greatest(1, v_green) + 4))) then
    raise exception 'Problem artıq bağlanıb';
  end if;
  if not public.can_vote_incident(p_id) then raise exception 'Yalnız bu binanın sakinləri qeyd edə bilər'; end if;
  perform public.sys_on();
  v_had := exists (select 1 from incident_reports where incident_id = p_id and user_id = auth.uid() and type = 'restored');

  if p_yes then
    if not v_had then
      insert into incident_reports(incident_id, user_id, type) values (p_id, auth.uid(), 'restored');
      update incidents set restored_count = restored_count + 1 where id = p_id;
      perform public.give_points(auth.uid(), 3, 'Problemin həllini bildirdiniz', 'inc:' || p_id);
    end if;
  else
    if v_had then
      delete from incident_reports where incident_id = p_id and user_id = auth.uid() and type = 'restored';
      update incidents set restored_count = greatest(0, restored_count - 1) where id = p_id;
    end if;
    insert into incident_reports(incident_id, user_id, type) values (p_id, auth.uid(), 'down')
      on conflict (incident_id, user_id, type) do update set created_at = now()
      returning (xmax = 0) into v_ins;
    if v_ins then update incidents set confirm_count = confirm_count + 1 where id = p_id;
    else update incidents set last_report_at = now() where id = p_id; end if;
    -- yaşıl olmuşdu, amma 2+ nəfər "hələ yox" deyir → yenidən qırmızı
    select * into v from incidents where id = p_id;
    if v.status = 'resolved' then
      select count(*) into n from incident_reports where incident_id = p_id and type = 'down' and created_at > v.resolved_at;
      if n >= greatest(1, public.auto_num('incident_restore_min', 2)) then
        delete from incident_reports where incident_id = p_id and type = 'restored';
        update incidents set status = 'active', resolved_at = null, restored_count = 0, restored_asked_at = null,
               still_asked_at = null, last_report_at = now(),
               admin_message = nullif(admin_message, 'Qonşular həll olunduğunu təsdiqlədi')
         where id = p_id;
        perform public.auto_log('incident_reopen', p_id::text, n || ' nəfər "hələ yoxdur" dedi');
      end if;
    end if;
  end if;
  select * into v from incidents where id = p_id;
  return json_build_object('status', v.status, 'restored', v.restored_count, 'down', v.confirm_count,
    'state', case when v.status = 'resolved' then 'green' when v.restored_count > 0 then 'yellow' else 'red' end);
end $$;
grant execute on function public.incident_restore_vote(bigint, boolean) to authenticated;

-- köhnə düymə də eyni yolla işləsin
create or replace function public.report_restored(p_id bigint) returns integer
language plpgsql security definer set search_path = public as $$
begin
  perform public.incident_restore_vote(p_id, true);
  return (select restored_count from incidents where id = p_id);
end $$;

-- admin: bu növ problemi bütün binalarda (və ya bir ərazidə) bir toxunuşla "gəldi" et
create or replace function public.admin_resolve_kind(p_kind text, p_area int default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  perform public.sys_on();
  update incidents set status = 'resolved', resolved_at = now(), approved_by = coalesce(approved_by, auth.uid()),
         admin_message = coalesce(admin_message, 'Admin: bərpa olundu')
   where kind = p_kind and status in ('active', 'pending') and (p_area is null or area_id = p_area);
  get diagnostics n = row_count;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'incident_resolve_kind', p_kind, jsonb_build_object('area', p_area, 'n', n));
  return n;
end $$;
grant execute on function public.admin_resolve_kind(text, int) to authenticated;

-- ═══ Lent: klasterdə yaşıl binalar da görünür (bir müddət) ═══
create or replace function public.incident_feed() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  v_conf int := greatest(1, public.auto_int('incident_confirm_threshold'));
  v_mass int := greatest(2, public.auto_int('incident_mass_threshold'));
  v_cmin int := greatest(2, public.auto_int('incident_cluster_min'));
  v_green int := greatest(1, public.auto_num('incident_green_hours', 2));
  v_items json; v_clusters json;
begin
  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where i.status in ('pending', 'active')
       and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now())
  ), cl as (
    select kind, area_id from base where scope = 'building' and area_id is not null and kind <> 'diger'
     group by kind, area_id having count(distinct building_id) >= v_cmin
  ), lv as (
    select b.*,
      case when b.confirm_count >= v_mass or b.mass_at is not null
                or exists (select 1 from cl where cl.kind = b.kind and cl.area_id = b.area_id and b.scope = 'building') then 'mass'
           when b.status = 'active' then 'confirmed'
           else 'signal' end as level,
      exists (select 1 from incident_reports r where r.incident_id = b.id and r.user_id = auth.uid() and r.type = 'down') as mine,
      exists (select 1 from incident_reports r where r.incident_id = b.id and r.user_id = auth.uid() and r.type = 'restored') as mine_up
    from base b
  )
  select coalesce(json_agg(json_build_object(
      'id', id, 'kind', kind, 'scope', scope, 'area_id', area_id, 'building_id', building_id,
      'title', case when status = 'active' then title end, 'status', status, 'level', level,
      'confirm_count', confirm_count, 'restored_count', restored_count, 'comments_count', comments_count,
      'eta', eta, 'admin_message', admin_message, 'created_at', created_at, 'last_report_at', seen, 'mine', mine,
      'mine_up', mine_up, 'created_by', created_by)
    order by case level when 'mass' then 0 when 'confirmed' then 1 else 2 end, confirm_count desc, seen desc), '[]'::json)
    into v_items from lv;

  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where i.scope = 'building' and i.building_id is not null and i.kind <> 'diger'
       and ((i.status in ('pending', 'active')
             and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now()))
         or (i.status = 'resolved' and i.resolved_at > now() - make_interval(hours => v_green)))
  ), per_b as (
    select kind, building_id, max(area_id) area_id, sum(confirm_count) n, sum(restored_count) up, max(seen) seen,
           (array_agg(id order by (status = 'resolved'), confirm_count desc, seen desc))[1] incident_id,
           bool_or(status = 'active') active,
           bool_and(status = 'resolved') green,
           bool_or(exists (select 1 from incident_reports r where r.incident_id = base.id and r.user_id = auth.uid() and r.type = 'down')) mine,
           bool_or(exists (select 1 from incident_reports r where r.incident_id = base.id and r.user_id = auth.uid() and r.type = 'restored')) mine_up
      from base group by kind, building_id
  )
  select coalesce(json_agg(json_build_object('kind', kind, 'area_id', area_id, 'area_ids', area_ids, 'buildings', n_b, 'reports', reports,
                                             'green', n_green, 'yellow', n_yellow,
                                             'building_ids', b_ids, 'last_report_at', seen, 'items', items) order by (n_b - n_green) desc, reports desc), '[]'::json)
    into v_clusters
    from (select kind, min(area_id) area_id, array_agg(distinct area_id) area_ids, count(*) n_b, sum(n) reports,
                 count(*) filter (where green) n_green, count(*) filter (where not green and up > 0) n_yellow,
                 array_agg(building_id order by n desc) b_ids, max(seen) seen,
                 json_agg(json_build_object('building_id', building_id, 'area_id', area_id, 'n', n, 'up', up, 'incident_id', incident_id,
                                            'active', active, 'mine', mine, 'mine_up', mine_up, 'last_report_at', seen,
                                            'state', case when green then 'green' when up > 0 then 'yellow' else 'red' end)
                          order by area_id, building_id) items
            from per_b group by kind
          having count(*) >= 2 and bool_or(not green)) t;

  return json_build_object('items', v_items, 'clusters', v_clusters,
    'cfg', json_build_object('confirm', v_conf, 'mass', v_mass, 'cluster_min', v_cmin));
end $$;
grant execute on function public.incident_feed() to authenticated;

-- ═══ Widget: "🟡 N qonşu «gəldi» deyir" ═══
create or replace function public.widget_feed(p_building int default null, p_area int default null, p_lang text default 'az')
returns json language sql stable security definer set search_path = public as $$
  with b as (select id, name, area_id from buildings where id = p_building),
  ar as (select coalesce(p_area, (select area_id from b)) as area_id),
  act as (
    select i.kind, i.scope, i.building_id, i.area_id, i.confirm_count, i.restored_count, i.status, bb.name as bname
      from incidents i left join buildings bb on bb.id = i.building_id
     where i.status in ('pending', 'active') and i.kind in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet')
       and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now())
  ),
  lbl(kind, az, ru, emoji) as (values
    ('su', 'Su yoxdur', 'Нет воды', '💧'), ('isiq', 'İşıq yoxdur', 'Нет света', '⚡'), ('qaz', 'Qaz yoxdur', 'Нет газа', '🔥'),
    ('lift', 'Lift işləmir', 'Лифт не работает', '🛗'), ('istilik', 'İstilik yoxdur', 'Нет отопления', '🌡'), ('internet', 'İnternet yoxdur', 'Нет интернета', '📶'))
  select json_build_object(
    'building', (select name from b),
    'mine', (select coalesce(json_agg(json_build_object('emoji', l.emoji, 'text', case when p_lang = 'ru' then l.ru else l.az end,
                                                         'n', x.n, 'up', x.up, 'signal', not x.active)), '[]'::json)
               from (select kind, sum(confirm_count) n, sum(restored_count) up, bool_or(status = 'active') active from act a
                      where (a.scope = 'building' and a.building_id = p_building) or (a.scope = 'area' and a.area_id = (select area_id from ar)) or a.scope = 'global'
                      group by kind) x join lbl l on l.kind = x.kind),
    'area', (select coalesce(json_agg(x), '[]'::json) from (
               select l.emoji, case when p_lang = 'ru' then l.ru else l.az end as text,
                      string_agg(distinct a.bname, ', ') as where_, count(distinct a.building_id) as b
                 from act a join lbl l on l.kind = a.kind
                where a.scope = 'building' and a.building_id is distinct from p_building
                  and (p_area is null and p_building is null or a.area_id = (select area_id from ar))
                group by l.emoji, l.az, l.ru order by count(distinct a.building_id) desc limit 3) x),
    'ann', (select json_build_object('title', n.title, 'kind', n.kind, 'at', n.created_at) from announcements n
             where (n.expires_at is null or n.expires_at > now()) and n.created_at > now() - interval '3 days'
               and (n.area_id is null or n.area_id = (select area_id from ar))
             order by (n.kind = 'xeberdarliq') desc, n.pinned desc, n.created_at desc limit 1),
    'at', now());
$$;
grant execute on function public.widget_feed(int, int, text) to anon, authenticated;

-- ═══ Tidy: kiçik bina qaydası + səhər sualları ═══
create or replace function public.incident_tidy_restore() returns json
language plpgsql security definer set search_path = public as $$
declare v_solo int := greatest(10, public.auto_num('incident_restore_solo_min', 60)); r record; v_solo_n int := 0; v_ask int := 0;
begin
  perform public.sys_on();
  -- 1 nəfər "gəldi" dedi və müddət ərzində heç kim "hələ yox" demədi → yaşıl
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
  end if;
  -- gecə göndərilməyən suallar səhər
  for r in select id from incidents where status in ('active', 'pending') and restored_count >= 1 and restored_asked_at is null loop
    if public.incident_ask_restored(r.id) then v_ask := v_ask + 1; end if;
  end loop;
  if v_solo_n > 0 then perform public.auto_log('incident_restored', null, v_solo_n || ' binada etiraz olmadı — yaşıllaşdı'); end if;
  return json_build_object('solo', v_solo_n, 'asked', v_ask);
end $$;
revoke execute on function public.incident_tidy_restore() from public, anon, authenticated;

do $$ begin perform cron.unschedule('mida_incident_restore'); exception when others then null; end $$;
do $$ begin perform cron.schedule('mida_incident_restore', '*/10 * * * *', 'select public.incident_tidy_restore()');
exception when others then raise notice 'cron alınmadı: %', sqlerrm; end $$;

-- "hələ də var?" sualı gecə getmir
create or replace function public.incident_tidy() returns json
language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb := public.auto_cfg();
  v_merged int := 0; v_asked int := 0; v_hidden int := 0;
  r record; v_users uuid[];
  v_fade int := greatest(1, coalesce(nullif(cfg ->> 'incident_fade_hours', '')::int, 6));
  v_days int := greatest(1, coalesce(nullif(cfg ->> 'incident_archive_days', '')::int, 30));
begin
  perform public.sys_on();

  -- a) eyni binada eyni problem iki dəfə açılıbsa — birləşdir (səslər köhnəyə keçir)
  if coalesce((cfg ->> 'incident_merge_dupes')::boolean, true) then
    for r in
      select d.id dup, k.id keep from incidents d
        join lateral (select id from incidents k where k.kind = d.kind and k.building_id = d.building_id and k.scope = 'building'
                         and k.status in ('pending', 'active') and k.id < d.id order by k.id limit 1) k on true
       where d.scope = 'building' and d.status in ('pending', 'active') and d.kind <> 'diger'
    loop
      insert into incident_reports(incident_id, user_id, type, created_at)
      select r.keep, user_id, type, created_at from incident_reports where incident_id = r.dup
      on conflict do nothing;
      update incidents k set
        confirm_count = (select count(*) from incident_reports where incident_id = r.keep and type = 'down'),
        restored_count = (select count(*) from incident_reports where incident_id = r.keep and type = 'restored'),
        last_report_at = greatest(k.last_report_at, (select coalesce(last_report_at, created_at) from incidents where id = r.dup)),
        status = case when (select status from incidents where id = r.dup) = 'active' then 'active' else k.status end
       where k.id = r.keep;
      update incidents set status = 'archived', archived_at = now(), archived_from = status,
             admin_message = coalesce(admin_message, 'Eyni problemlə birləşdirildi #' || r.keep)
       where id = r.dup;
      v_merged := v_merged + 1;
    end loop;
  end if;

  -- b) "Hələ də var?" — problem solmağa başlayanda bildirənlərdən bir dəfə soruş
  if coalesce((cfg ->> 'incident_still_ask')::boolean, true) and not public.quiet_now() then
    for r in
      select i.id, i.kind, i.title from incidents i
       where i.status = 'active' and i.eta is null and i.still_asked_at is null
         and coalesce(i.last_report_at, i.created_at) < now() - make_interval(hours => v_fade)
    loop
      select array_agg(user_id) into v_users from incident_reports where incident_id = r.id and type = 'down';
      if v_users is not null then
        perform public.notify_users(v_users, '❓ ' || public.incident_label(r.kind) || ' — hələ də belədir?',
          'Problem hələ varsa "Hələ də var", həll olunubsa "Gəldi" basın — qonşular bilsin.',
          jsonb_build_object('screen', 'incident', 'id', r.id));
      end if;
      update incidents set still_asked_at = now() where id = r.id;
      v_asked := v_asked + 1;
    end loop;
  end if;

  -- c) köhnə həll olunanlar arxivdən gizlənir (admin arxivində qalır, geri qaytarmaq olar)
  if coalesce((cfg ->> 'incident_archive_old')::boolean, true) then
    update incidents set status = 'archived', archived_at = now(), archived_from = 'resolved'
     where status in ('resolved', 'rejected') and coalesce(resolved_at, last_report_at, created_at) < now() - make_interval(days => v_days);
    get diagnostics v_hidden = row_count;
  end if;

  if v_merged > 0 then perform public.auto_log('incident_merge', null, v_merged || ' təkrar problem birləşdirildi'); end if;
  if v_asked > 0 then perform public.auto_log('incident_still_ask', null, v_asked || ' problem üçün "hələ də var?" soruşuldu'); end if;
  if v_hidden > 0 then perform public.auto_log('incident_archive_old', null, v_hidden || ' köhnə problem arxivləndi'); end if;
  return json_build_object('merged', v_merged, 'asked', v_asked, 'archived', v_hidden);
end $$;

-- yeni parametrlərin ilkin dəyərləri (artıq yazılıbsa toxunulmur)
update app_settings set value = (jsonb_build_object('incident_restore_min', 2, 'incident_restore_solo_min', 60, 'incident_green_hours', 2,
                                                    'quiet_from', 23, 'quiet_to', 8)
                                 || coalesce(nullif(trim(value), ''), '{}')::jsonb)::text
 where key = 'automation';
