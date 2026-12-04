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

-- ═══════════════════════════════════════════════════════════════════
-- 2. PAYLAŞMA İCAZƏLƏRİ
-- ═══════════════════════════════════════════════════════════════════
-- Əmlak: yalnız admin + admin təsdiqlədiyi əmlakçı partnyorlar (+ istəsə sakinlər).
-- Avto: indi ayrıca açar — "Sakinlər avto elanı verə bilsin" (ilkin: bağlı).
create or replace function public.listing_estate_rule() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg jsonb := public.estate_cfg(); a estate_agents; v_used int; v_agent boolean;
begin
  if public.is_admin() or public.is_sys() then return new; end if;
  if tg_op = 'UPDATE' and old.kind = new.kind then return new; end if;
  if not public.estate_on(new.kind) then
    raise exception '%', case when new.kind = 'estate' then 'Əmlak bölməsi hazırda bağlıdır' else 'Avto elanları hazırda bağlıdır' end;
  end if;
  select * into a from estate_agents where user_id = auth.uid();
  v_agent := coalesce((cfg ->> 'agents')::boolean, false) and a.status = 'active';
  if new.kind <> 'estate' then
    if v_agent or coalesce((cfg ->> 'auto_resident_post')::boolean, false) then return new; end if;
    raise exception 'Avto elanlarını hazırda yalnız admin yerləşdirir';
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

-- avto açarı ilkin olaraq bağlı (admin istəsə açır)
insert into app_settings(key, value) values ('estate', '{}') on conflict (key) do nothing;
update app_settings set value = (jsonb_build_object('auto_resident_post', false) || coalesce(nullif(trim(value), ''), '{}')::jsonb)::text where key = 'estate';

create or replace function public.estate_settings() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'enabled', public.estate_on('estate'),
    'auto_enabled', public.estate_on('auto'),
    'resident_post', coalesce((public.estate_cfg() ->> 'resident_post')::boolean, false),
    'auto_resident_post', coalesce((public.estate_cfg() ->> 'auto_resident_post')::boolean, false),
    'agents', coalesce((public.estate_cfg() ->> 'agents')::boolean, false),
    'packages', public.estate_cfg() -> 'packages',
    'me', (select json_build_object('status', a.status, 'package', a.package, 'max', a.max_active, 'vip', a.vip_quota, 'company', a.company,
                                    'used', (select count(*) from listings l where l.owner_id = a.user_id and l.kind = 'estate' and l.status in ('active', 'pending')),
                                    'vip_used', (select count(*) from listings l where l.owner_id = a.user_id and l.status = 'active' and l.featured_until > now()))
             from estate_agents a where a.user_id = auth.uid()));
$$;
grant execute on function public.estate_settings() to authenticated, anon;

-- ═══════════════════════════════════════════════════════════════════
-- 3. İCMA PAYLAŞIMLARI — ADMIN TƏSDİQİ
-- ═══════════════════════════════════════════════════════════════════
alter table posts drop constraint if exists posts_status_check;
alter table posts add constraint posts_status_check check (status in ('active', 'closed', 'hidden', 'pending'));
alter table posts add column if not exists mod_note text;
alter table posts add column if not exists reviewed_by uuid;
alter table posts add column if not exists reviewed_at timestamptz;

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
      new.mod_note := null; new.reviewed_by := null; new.reviewed_at := null;
      new.area_id := coalesce(new.area_id, me.area_id); new.building_id := coalesce(new.building_id, me.building_id);
    end if;
  else
    if not public.is_admin() and not public.is_sys() then
      new.author_id := old.author_id; new.pinned := old.pinned; new.helper_id := old.helper_id;
      new.likes_count := old.likes_count; new.comments_count := old.comments_count; new.kind := old.kind;
      new.mod_note := old.mod_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
      -- sakin statusu "hidden"/"active" edə bilməz (təsdiqi keçə bilməsin)
      if new.status in ('hidden', 'active') and old.status in ('hidden', 'pending') then new.status := old.status; end if;
      if new.status = 'hidden' then new.status := old.status; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

drop policy if exists posts_read on posts;
create policy posts_read on posts for select using (status not in ('hidden', 'pending') or author_id = auth.uid() or public.is_admin());

-- push yalnız dərc olunanda (birbaşa və ya təsdiqdən sonra)
create or replace function public.post_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid[];
begin
  if new.status <> 'active' then return null; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return null; end if;
  if tg_op = 'UPDATE' and old.status <> 'pending' then return null; end if;
  if new.kind = 'komek' then
    v := array(select id from profiles where status = 'active' and id <> new.author_id
                and (new.area_id is null or area_id = new.area_id));
    perform public.notify_users(v, '🤝 Qonşuya kömək lazımdır', new.title, jsonb_build_object('screen', 'post', 'id', new.id));
  elsif new.kind = 'itdi' then
    v := array(select id from profiles where status = 'active' and id <> new.author_id);
    perform public.notify_users(v, '🔎 İtib: ' || new.title, coalesce(new.body, ''), jsonb_build_object('screen', 'post', 'id', new.id));
  end if;
  return null;
end $$;
drop trigger if exists post_created on posts;
create trigger post_created after insert or update of status on posts for each row execute function public.post_created();

-- admin qərarı: approve | reject | delete  (səbəb müəllifə bildiriş kimi gedir)
create or replace function public.admin_post_review(p_id bigint, p_action text, p_reason text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v posts; v_r text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  select * into v from posts where id = p_id;
  if v.id is null then raise exception 'Tapılmadı'; end if;
  if p_action = 'approve' then
    update posts set status = 'active', reviewed_by = auth.uid(), reviewed_at = now(), mod_note = null where id = p_id;
    perform public.notify_users(array[v.author_id], '✅ Paylaşımınız dərc olundu', v.title, jsonb_build_object('screen', 'post', 'id', p_id));
  elsif p_action = 'reject' then
    update posts set status = 'hidden', reviewed_by = auth.uid(), reviewed_at = now(), mod_note = v_r where id = p_id;
    perform public.notify_users(array[v.author_id], '⛔ Paylaşımınız dərc olunmadı',
      v.title || coalesce(E'\nSəbəb: ' || v_r, ''), jsonb_build_object('screen', 'post', 'id', p_id));
  elsif p_action = 'delete' then
    perform public.notify_users(array[v.author_id], '🗑 Paylaşımınız silindi',
      v.title || coalesce(E'\nSəbəb: ' || v_r, ''), jsonb_build_object('screen', 'community'));
    delete from posts where id = p_id;
  else
    raise exception 'Naməlum əməliyyat';
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'post_' || p_action, p_id::text, jsonb_build_object('reason', v_r, 'title', v.title));
  return p_action;
end $$;
grant execute on function public.admin_post_review(bigint, text, text) to authenticated;

update app_settings set value = (jsonb_build_object('post_approval', true) || coalesce(nullif(trim(value), ''), '{}')::jsonb)::text where key = 'automation';

-- ═══════════════════════════════════════════════════════════════════
-- 4. TELEFON KİTABÇASI ↔ XİDMƏT GÖSTƏRƏN
-- ═══════════════════════════════════════════════════════════════════
create or replace function public.phone9(t text) returns text language sql immutable as $$
  select nullif(right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 9), '');
$$;

create table if not exists pro_invites (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  phonebook_id int references phonebook(id) on delete set null,
  category_id int references service_categories(id) on delete set null,
  status text not null default 'sent' check (status in ('sent', 'accepted', 'declined', 'hidden')),
  invited_by uuid,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  unique (user_id, phonebook_id)
);
alter table pro_invites enable row level security;
drop policy if exists pro_invites_read on pro_invites;
create policy pro_invites_read on pro_invites for select using (user_id = auth.uid() or public.is_admin());

-- admin: qeydiyyatdan keçmiş sakinlərdən kimin nömrəsi kitabçada var (hələ xidmət göstərən deyil)
create or replace function public.admin_pb_matches() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.invited nulls first, x.name), '[]'::json) from (
    select distinct on (p.id) p.id user_id, p.full_name name, p.phone, p.building_id,
           b.id pb_id, b.name pb_name, b.description pb_desc, b.service_category_id cat_id,
           (select name from service_categories where id = b.service_category_id) cat_name,
           (select status from pro_invites i where i.user_id = p.id and i.phonebook_id = b.id) invited
      from profiles p join phonebook b
        on b.is_active and public.phone9(p.phone) is not null
       and public.phone9(p.phone) in (public.phone9(b.phone), public.phone9(b.phone2), public.phone9(b.whatsapp))
     where public.is_admin() and p.status = 'active'
       and not exists (select 1 from pros r where r.user_id = p.id and r.status in ('approved', 'pending'))
     order by p.id, b.service_category_id nulls last
  ) x where coalesce(x.invited, '') <> 'hidden';
$$;
grant execute on function public.admin_pb_matches() to authenticated;

-- admin: dəvət göndər (və ya gizlət)
create or replace function public.admin_pb_invite(p_user uuid, p_pb int, p_hide boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare b phonebook;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  select * into b from phonebook where id = p_pb;
  insert into pro_invites(user_id, phonebook_id, category_id, status, invited_by)
  values (p_user, p_pb, b.service_category_id, case when p_hide then 'hidden' else 'sent' end, auth.uid())
  on conflict (user_id, phonebook_id) do update set status = excluded.status, category_id = excluded.category_id, created_at = now(), answered_at = null;
  if not p_hide then
    perform public.notify_users(array[p_user], '🛠 Xidmət göstərən kimi qeyd olunmaq istəyirsiniz?',
      'Telefon kitabçasında "' || b.name || '" kimi varsınız. Qəbul etsəniz, sakinlər sizə tətbiqdən birbaşa müraciət edəcək.',
      jsonb_build_object('screen', 'pro_invite'));
  end if;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), case when p_hide then 'pb_match_hide' else 'pb_invite' end, p_user::text, jsonb_build_object('pb', p_pb));
end $$;
grant execute on function public.admin_pb_invite(uuid, int, boolean) to authenticated;

-- sakin: mənə dəvət var? (admin dəvəti və ya avtomatik uyğunluq)
create or replace function public.my_pro_invite() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', i.id, 'pb_id', b.id, 'name', b.name, 'description', b.description,
                           'cat_id', coalesce(i.category_id, b.service_category_id),
                           'cat_name', (select name from service_categories where id = coalesce(i.category_id, b.service_category_id)))
    from pro_invites i join phonebook b on b.id = i.phonebook_id
   where i.user_id = auth.uid() and i.status = 'sent'
     and not exists (select 1 from pros r where r.user_id = auth.uid() and r.status in ('approved', 'pending'))
   order by i.created_at desc limit 1;
$$;
grant execute on function public.my_pro_invite() to authenticated;

-- sakin: qəbul et → dərhal təsdiqlənmiş xidmət göstərən (admin özü dəvət edib)
create or replace function public.answer_pro_invite(p_id bigint, p_yes boolean) returns text
language plpgsql security definer set search_path = public as $$
declare i pro_invites; b phonebook; v_cat int;
begin
  select * into i from pro_invites where id = p_id and user_id = auth.uid();
  if i.id is null then raise exception 'Dəvət tapılmadı'; end if;
  update pro_invites set status = case when p_yes then 'accepted' else 'declined' end, answered_at = now() where id = p_id;
  if not p_yes then return 'declined'; end if;
  select * into b from phonebook where id = i.phonebook_id;
  v_cat := coalesce(i.category_id, b.service_category_id);
  perform public.sys_on();
  insert into pros(user_id, bio, work_hours, status, title, phonebook_id, approved_once)
  values (auth.uid(), b.description, b.work_hours, 'approved', b.name, b.id, true)
  on conflict (user_id) do update set status = 'approved', phonebook_id = excluded.phonebook_id,
         title = coalesce(pros.title, excluded.title), bio = coalesce(pros.bio, excluded.bio), approved_once = true, updated_at = now();
  if v_cat is not null then
    insert into pro_categories(user_id, category_id) values (auth.uid(), v_cat) on conflict do nothing;
  end if;
  update profiles set is_pro = true where id = auth.uid();
  update phonebook set owner_id = auth.uid() where id = b.id and owner_id is null;
  perform public.notify_users(array(select id from profiles where role in ('admin', 'superadmin')),
    '✅ Dəvət qəbul olundu', coalesce((select full_name from profiles where id = auth.uid()), '') || ' — ' || b.name || ' xidmət göstərən oldu',
    jsonb_build_object('screen', 'pro', 'id', auth.uid()));
  return case when v_cat is null then 'need_category' else 'approved' end;
end $$;
grant execute on function public.answer_pro_invite(bigint, boolean) to authenticated;

-- admin: kateqoriyaya kitabçadan uyğun nömrələri təklif et (ad / təsvir / kitabça kateqoriyası üzrə)
create or replace function public.norm_az(t text) returns text language sql immutable as $$
  select regexp_replace(translate(lower(coalesce(t, '')), 'əıöüşçğİIƏÖÜŞÇĞ', 'eiouscgiieouscg'), '[^a-z0-9]', '', 'g');
$$;

create or replace function public.admin_pb_for_category(p_cat int) returns json
language sql stable security definer set search_path = public as $$
  with c as (select id, name, public.norm_az(name) n from service_categories where id = p_cat),
       k as (select left(n, greatest(4, length(n) - 3)) stem from c)
  select coalesce(json_agg(x order by x.linked desc, x.score desc, x.name), '[]'::json) from (
    select b.id, b.name, b.phone, b.description, b.service_category_id,
           coalesce(b.service_category_id = p_cat, false) linked,
           (select name from phonebook_categories pc where pc.id = b.category_id) pb_cat,
           (case when public.norm_az(b.name) like '%' || k.stem || '%' then 3 else 0 end
          + case when public.norm_az(b.description) like '%' || k.stem || '%' then 2 else 0 end
          + case when public.norm_az((select name from phonebook_categories pc where pc.id = b.category_id)) like '%' || k.stem || '%' then 2 else 0 end) score
      from phonebook b, k
     where public.is_admin() and b.is_active
  ) x where x.linked or x.score > 0;
$$;
grant execute on function public.admin_pb_for_category(int) to authenticated;

create or replace function public.admin_pb_link(p_pb int, p_cat int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  update phonebook set service_category_id = p_cat where id = p_pb;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'pb_link', p_pb::text, jsonb_build_object('cat', p_cat));
end $$;
grant execute on function public.admin_pb_link(int, int) to authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 5. OXŞAR KATEQORİYALARI BİRLƏŞDİRMƏ (heç kim itmir, heç nə silinmir)
-- ═══════════════════════════════════════════════════════════════════
create or replace function public.admin_category_dupes() returns json
language sql stable security definer set search_path = public as $$
  with c as (
    select sc.id, sc.name, sc.is_active, public.norm_az(sc.name) n,
           (select count(*) from pro_categories pc where pc.category_id = sc.id) pros,
           (select count(*) from service_requests r where r.category_id = sc.id) reqs
      from service_categories sc where public.is_admin()
  ), g as (
    -- eyni yazılış (Əmlakçı / emlakci / ƏMLAKÇI) və ya biri o birinin kökü (Emlak / Emlakçı)
    select a.id aid, b.id bid from c a join c b on a.id < b.id
     where a.n = b.n or (length(a.n) >= 4 and length(b.n) >= 4 and (a.n like b.n || '%' or b.n like a.n || '%')
                         and abs(length(a.n) - length(b.n)) <= 3)
  )
  select coalesce(json_agg(grp), '[]'::json) from (
    select json_agg(json_build_object('id', c.id, 'name', c.name, 'pros', c.pros, 'reqs', c.reqs, 'active', c.is_active)
                    order by c.pros desc, c.reqs desc, c.id) grp
      from (select aid, array_agg(distinct x) ids from (select aid, aid x from g union all select aid, bid from g) t group by aid) s
      join c on c.id = any(s.ids)
     where not exists (select 1 from g g2 where g2.bid = s.aid)
     group by s.aid
  ) z;
$$;
grant execute on function public.admin_category_dupes() to authenticated;

create or replace function public.admin_merge_categories(p_keep int, p_from int[]) returns json
language plpgsql security definer set search_path = public as $$
declare v_pros int; v_reqs int; v_pb int; v_from int[] := array(select x from unnest(p_from) x where x <> p_keep);
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  if not exists (select 1 from service_categories where id = p_keep) then raise exception 'Kateqoriya tapılmadı'; end if;
  perform public.sys_on();
  insert into pro_categories(user_id, category_id, is_active, price_from)
  select user_id, p_keep, bool_or(is_active), max(price_from) from pro_categories where category_id = any(v_from) group by user_id
  on conflict do nothing;
  get diagnostics v_pros = row_count;
  update service_requests set category_id = p_keep where category_id = any(v_from);
  get diagnostics v_reqs = row_count;
  update phonebook set service_category_id = p_keep where service_category_id = any(v_from);
  get diagnostics v_pb = row_count;
  delete from pro_categories where category_id = any(v_from);
  update service_categories set is_active = true where id = p_keep;
  update service_categories set is_active = false where id = any(v_from);
  insert into admin_log(admin_id, action, target, details)
  values (auth.uid(), 'category_merge', p_keep::text, jsonb_build_object('from', v_from, 'pros', v_pros, 'reqs', v_reqs, 'pb', v_pb));
  return json_build_object('pros', v_pros, 'reqs', v_reqs, 'pb', v_pb);
end $$;
grant execute on function public.admin_merge_categories(int, int[]) to authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 6. MİDA ASİSTAN — "Bu gün nə var?" strukturlaşdırılmış xülasə
-- ═══════════════════════════════════════════════════════════════════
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
    -- bu gün düzələnlər
    'fixed', (select coalesce(json_agg(json_build_object('id', i.id, 'kind', i.kind, 'at', i.resolved_at) order by i.resolved_at desc), '[]'::json)
               from incidents i where i.status = 'resolved' and i.resolved_at > now() - interval '18 hours'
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
