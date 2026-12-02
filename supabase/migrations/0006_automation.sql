-- =====================================================================
-- MIDA Community v1.6: avtomatlaşdırma (admin açıb-bağlaya bilir),
-- ağıllı problem alqoritmi (siqnal → təsdiqli → kütləvi, bina üzrə birləşmə),
-- kitabça təkliflərinin avtomatik birləşməsi, partnyor "flash" təklifləri
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Avtomatlaşdırma qaydaları (app_settings.automation = JSON)
-- ---------------------------------------------------------------------
insert into app_settings(key, value) values ('automation', '{}') on conflict (key) do nothing;

create or replace function public.auto_cfg() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb := '{}'::jsonb;
begin
  begin
    select coalesce(nullif(trim(value), ''), '{}')::jsonb into v from app_settings where key = 'automation';
  exception when others then v := '{}'::jsonb;
  end;
  return jsonb_build_object(
    'incident_auto_activate', true,       -- N nəfər bildirəndə admin gözləmədən aktiv
    'incident_confirm_threshold', 3,
    'incident_mass_threshold', 10,        -- bu qədər bildiriş = kütləvi
    'incident_mass_notify', true,         -- kütləvi olanda əraziyə bildiriş
    'incident_cluster', true,             -- eyni ərazidə bir neçə binada eyni problem = kütləvi
    'incident_cluster_min', 2,
    'incident_cluster_notify_area', true,
    'incident_auto_restore', true,        -- qonşular "gəldi" deyəndə avtomatik həll olunur
    'incident_auto_close', true,          -- uzun müddət yeni bildiriş yoxdursa bağlanır
    'incident_close_hours', 24,
    'incident_pending_expire_hours', 12,  -- təsdiq toplamayan siqnal sönür
    'phonebook_auto_merge', true,         -- eyni nömrə təkrar təklif olunanda birləşir
    'phonebook_auto_approve', false,      -- N nəfər eyni nömrəni təklif edəndə avtomatik əlavə
    'phonebook_approve_votes', 3,
    'flash_max_hours', 24                 -- partnyor flash təklifinin maks. müddəti
  ) || coalesce(v, '{}'::jsonb);
end $$;

create or replace function public.auto_on(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((public.auto_cfg() ->> p_key)::boolean, false);
$$;
create or replace function public.auto_int(p_key text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((public.auto_cfg() ->> p_key)::numeric, 0)::int;
$$;

-- avtomatik əməliyyatların jurnalı (admin görür)
create table if not exists automation_log (
  id         bigserial primary key,
  rule       text not null,
  ref        text,
  note       text,
  created_at timestamptz not null default now()
);
create index if not exists automation_log_time_idx on automation_log(created_at desc);
alter table automation_log enable row level security;
drop policy if exists automation_log_admin on automation_log;
create policy automation_log_admin on automation_log for select using (public.is_admin());

create or replace function public.auto_log(p_rule text, p_ref text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into automation_log(rule, ref, note) values (p_rule, p_ref, p_note);
  delete from automation_log where created_at < now() - interval '60 days';
$$;

create or replace function public.admin_set_automation(p_cfg jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  insert into app_settings(key, value) values ('automation', p_cfg::text)
  on conflict (key) do update set value = excluded.value;
  perform public.log_admin('automation', null, p_cfg);
  return public.auto_cfg();
end $$;

-- ---------------------------------------------------------------------
-- 2. Problemlər: avtomatik aktivləşmə, kütləvi, qonşular "həll olundu" deyəndə bağlanma
-- ---------------------------------------------------------------------
alter table incidents add column if not exists mass_at timestamptz;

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
  -- qonşular "bərpa olundu" deyir: ən azı 2 nəfər və bildirənlərin yarısı qədər
  if new.restored_count > coalesce(old.restored_count, 0) and new.status = 'active'
     and public.auto_on('incident_auto_restore')
     and new.restored_count >= 2 and new.restored_count * 2 >= new.confirm_count then
    new.status := 'resolved';
    new.resolved_at := now();
    new.admin_message := coalesce(new.admin_message, 'Qonşular problemin həll olunduğunu təsdiqlədi');
    perform public.auto_log('incident_restored', new.id::text, new.restored_count || ' nəfər "həll olundu" dedi');
    perform public.notify_users(
      public.audience(case new.scope when 'global' then 'all' else new.scope end, new.area_id, new.building_id),
      '✅ ' || public.incident_label(new.kind) || ' — həll olundu',
      'Qonşular bərpa olunduğunu bildirdi.', jsonb_build_object('screen', 'incident', 'id', new.id));
  end if;
  return new;
end $$;
drop trigger if exists incident_auto on incidents;
create trigger incident_auto before update of confirm_count, restored_count on incidents
  for each row execute function public.incident_auto();

-- ---------------------------------------------------------------------
-- 3. Bina üzrə birləşmə (klaster): eyni ərazidə bir neçə binada eyni problem
-- ---------------------------------------------------------------------
create table if not exists incident_clusters (
  kind        text not null,
  area_id     int not null references areas(id) on delete cascade,
  buildings   int not null default 0,
  notified_at timestamptz,
  primary key (kind, area_id)
);
alter table incident_clusters enable row level security;
drop policy if exists incident_clusters_read on incident_clusters;
create policy incident_clusters_read on incident_clusters for select using (true);

create or replace function public.incident_cluster_check(p_kind text, p_area int) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int; v_reports int; v_area text; c incident_clusters; v_win interval := make_interval(hours => greatest(1, public.auto_int('incident_pending_expire_hours')));
begin
  if p_area is null or p_kind = 'diger' or not public.auto_on('incident_cluster') then return 0; end if;
  select count(distinct building_id), coalesce(sum(confirm_count), 0) into v_n, v_reports
    from incidents
   where kind = p_kind and area_id = p_area and scope = 'building' and status in ('pending', 'active')
     and coalesce(last_report_at, created_at) > now() - v_win;
  select * into c from incident_clusters where kind = p_kind and area_id = p_area;
  if v_n < greatest(2, public.auto_int('incident_cluster_min')) then
    if c.kind is not null then update incident_clusters set buildings = v_n where kind = p_kind and area_id = p_area; end if;
    return v_n;
  end if;
  insert into incident_clusters(kind, area_id, buildings) values (p_kind, p_area, v_n)
  on conflict (kind, area_id) do update set buildings = excluded.buildings;
  if c.notified_at is null or c.notified_at < now() - interval '12 hours' then
    update incident_clusters set notified_at = now() where kind = p_kind and area_id = p_area;
    select name into v_area from areas where id = p_area;
    -- klasterdəki siqnallar təsdiqlənmiş sayılır
    if public.auto_on('incident_auto_activate') then
      perform public.sys_on();
      update incidents set status = 'active', approved_at = now()
       where kind = p_kind and area_id = p_area and scope = 'building' and status = 'pending'
         and coalesce(last_report_at, created_at) > now() - v_win;
    end if;
    perform public.auto_log('incident_cluster', p_kind || ':' || p_area, coalesce(v_area, '') || ' — ' || v_n || ' bina');
    perform public.notify_admins('🔴 Kütləvi: ' || coalesce(v_area, 'ərazi') || ' — ' || v_n || ' binada ' || lower(public.incident_label(p_kind)),
      v_reports || ' bildiriş', jsonb_build_object('screen', 'problems'));
    if public.auto_on('incident_cluster_notify_area') then
      perform public.notify_users(public.audience('area', p_area, null),
        '🔴 ' || coalesce(v_area, '') || ': ' || v_n || ' binada ' || lower(public.incident_label(p_kind)),
        'Sizdə də belədirsə, tətbiqdə "Məndə də" basın.', jsonb_build_object('screen', 'problems'));
    end if;
  end if;
  return v_n;
end $$;

create or replace function public.incident_cluster_trg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 2 then return null; end if;
  perform public.incident_cluster_check(new.kind, new.area_id);
  return null;
end $$;
drop trigger if exists incident_cluster_trg on incidents;
create trigger incident_cluster_trg after insert or update of confirm_count, status on incidents
  for each row when (new.scope = 'building' and new.status in ('pending', 'active'))
  execute function public.incident_cluster_trg();

-- ---------------------------------------------------------------------
-- 4. Ağıllı lent: siqnal (1 nəfər) → təsdiqli → kütləvi; klasterlər yuxarıda
-- ---------------------------------------------------------------------
create or replace function public.incident_feed() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  v_conf int := greatest(1, public.auto_int('incident_confirm_threshold'));
  v_mass int := greatest(2, public.auto_int('incident_mass_threshold'));
  v_cmin int := greatest(2, public.auto_int('incident_cluster_min'));
  v_win interval := make_interval(hours => greatest(1, public.auto_int('incident_pending_expire_hours')));
  v_items json; v_clusters json;
begin
  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where (i.status = 'active' and coalesce(i.last_report_at, i.created_at) > now() - interval '72 hours')
        or (i.status = 'pending' and coalesce(i.last_report_at, i.created_at) > now() - v_win)
  ), cl as (
    select kind, area_id, count(distinct building_id) n, sum(confirm_count) reports,
           array_agg(distinct building_id) b_ids, max(seen) seen
      from base where scope = 'building' and area_id is not null and kind <> 'diger'
     group by kind, area_id having count(distinct building_id) >= v_cmin
  ), lv as (
    select b.*,
      case when b.confirm_count >= v_mass or b.mass_at is not null
                or exists (select 1 from cl where cl.kind = b.kind and cl.area_id = b.area_id and b.scope = 'building') then 'mass'
           when b.status = 'active' then 'confirmed'
           else 'signal' end as level,
      exists (select 1 from incident_reports r where r.incident_id = b.id and r.user_id = auth.uid() and r.type = 'down') as mine
    from base b
  )
  select coalesce(json_agg(json_build_object(
      'id', id, 'kind', kind, 'scope', scope, 'area_id', area_id, 'building_id', building_id,
      -- təsdiqlənməmiş siqnalların mətni göstərilmir (moderasiya olunmayıb)
      'title', case when status = 'active' then title end, 'status', status, 'level', level,
      'confirm_count', confirm_count, 'restored_count', restored_count, 'comments_count', comments_count,
      'eta', eta, 'admin_message', admin_message, 'created_at', created_at, 'last_report_at', seen, 'mine', mine)
    order by case level when 'mass' then 0 when 'confirmed' then 1 else 2 end, confirm_count desc, seen desc), '[]'::json)
    into v_items from lv;
  with base as (
    select i.*, coalesce(i.last_report_at, i.created_at) as seen
      from incidents i
     where i.scope = 'building' and i.area_id is not null and i.kind <> 'diger'
       and ((i.status = 'active' and coalesce(i.last_report_at, i.created_at) > now() - interval '72 hours')
         or (i.status = 'pending' and coalesce(i.last_report_at, i.created_at) > now() - v_win))
  )
  select coalesce(json_agg(json_build_object('kind', kind, 'area_id', area_id, 'buildings', n, 'reports', reports,
                                             'building_ids', b_ids, 'last_report_at', seen) order by n desc, reports desc), '[]'::json)
    into v_clusters
    from (select kind, area_id, count(distinct building_id) n, sum(confirm_count) reports,
                 array_agg(distinct building_id) b_ids, max(seen) seen
            from base group by kind, area_id having count(distinct building_id) >= v_cmin) t;
  return json_build_object('items', v_items, 'clusters', v_clusters,
    'cfg', json_build_object('confirm', v_conf, 'mass', v_mass, 'cluster_min', v_cmin));
end $$;

-- xəritə: siqnallar da görünsün (səviyyə ilə)
create or replace function public.live_incidents() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
           'id', x->>'id', 'kind', x->>'kind', 'scope', x->>'scope', 'area_id', (x->>'area_id')::int,
           'building_id', (x->>'building_id')::int, 'title', x->>'title', 'status', x->>'status',
           'confirm_count', (x->>'confirm_count')::int, 'eta', x->>'eta', 'level', x->>'level',
           'last_report_at', x->>'last_report_at')), '[]'::json)
    from json_array_elements(public.incident_feed() -> 'items') x
   where x->>'status' = 'active' or (x->>'confirm_count')::int >= 2 or x->>'level' = 'mass';
$$;

-- ---------------------------------------------------------------------
-- 5. Təmizlik (cron): köhnə problemləri bağla, təsdiq toplamayan siqnalları söndür
-- ---------------------------------------------------------------------
create or replace function public.auto_housekeeping() returns json
language plpgsql security definer set search_path = public as $$
declare v_closed int := 0; v_expired int := 0; v_partners int := 0; v_h int;
begin
  perform public.sys_on();
  if public.auto_on('incident_auto_close') then
    v_h := greatest(2, public.auto_int('incident_close_hours'));
    with u as (
      update incidents set status = 'resolved', resolved_at = now(),
             admin_message = coalesce(admin_message, 'Avtomatik bağlandı: ' || v_h || ' saatdır yeni bildiriş yoxdur')
       where status = 'active' and approved_by is null and eta is null
         and coalesce(last_report_at, created_at) < now() - make_interval(hours => v_h)
      returning id)
    select count(*) into v_closed from u;
  end if;
  with u as (
    update incidents set status = 'rejected', admin_message = coalesce(admin_message, 'Kifayət qədər təsdiq toplanmadı')
     where status = 'pending' and approved_by is null
       and coalesce(last_report_at, created_at) < now() - make_interval(hours => greatest(1, public.auto_int('incident_pending_expire_hours')))
    returning id)
  select count(*) into v_expired from u;
  -- flash təklifinin vaxtı keçibsə təmizlə
  update places set flash_text = null, flash_until = null where flash_until is not null and flash_until < now();
  get diagnostics v_partners = row_count;
  if v_closed > 0 then perform public.auto_log('incident_close', null, v_closed || ' problem bağlandı'); end if;
  if v_expired > 0 then perform public.auto_log('incident_expire', null, v_expired || ' siqnal söndü'); end if;
  return json_build_object('closed', v_closed, 'expired', v_expired, 'flash_cleared', v_partners);
end $$;

-- ---------------------------------------------------------------------
-- 6. Telefon kitabçası: eyni nömrə → avtomatik birləşmə, səslər, avto-təsdiq
-- ---------------------------------------------------------------------
alter table phonebook add column if not exists confirmations int not null default 0;
alter table phonebook_submissions add column if not exists votes int not null default 1;
alter table phonebook_submissions add column if not exists voters uuid[] not null default '{}';
alter table phonebook_submissions drop constraint if exists phonebook_submissions_status_check;
alter table phonebook_submissions add constraint phonebook_submissions_status_check check (status in ('pending','approved','rejected','merged'));

create or replace function public.phone_approve_auto(p_id bigint) returns int
language plpgsql security definer set search_path = public as $$
declare s phonebook_submissions; v_entry int;
begin
  select * into s from phonebook_submissions where id = p_id and status = 'pending';
  if s.id is null or s.category_id is null then return null; end if;
  insert into phonebook(category_id, name, phone, whatsapp, description, work_hours, submitted_by, confirmations)
  values (s.category_id, s.name, s.phone, s.whatsapp, s.description, s.work_hours, s.user_id, s.votes)
  returning id into v_entry;
  update phonebook_submissions set status = 'approved', entry_id = v_entry, admin_note = 'Avtomatik təsdiq: ' || s.votes || ' sakin təklif etdi',
         decided_at = now() where id = p_id;
  perform public.auto_log('phonebook_approve', v_entry::text, s.name || ' — ' || s.votes || ' səs');
  perform public.notify_users(array(select distinct unnest(array[s.user_id] || s.voters)), 'Nömrə kitabçaya əlavə olundu ✅', s.name, '{"screen":"phonebook"}');
  return v_entry;
end $$;

create or replace function public.submit_phone_v2(p_name text, p_phone text, p_whatsapp text, p_desc text, p_hours text,
                                                  p_category int, p_new_category text)
returns json language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_cat int := p_category; v_new text := nullif(trim(p_new_category), ''); e phonebook; s phonebook_submissions;
        v_d text := public.digits(p_phone); v_merge boolean := public.auto_on('phonebook_auto_merge');
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  if trim(coalesce(p_name, '')) = '' or length(v_d) < 7 then raise exception 'Ad və düzgün nömrə yazın'; end if;
  if (select count(*) from phonebook_submissions where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Gündəlik limit dolub';
  end if;
  if v_cat is null and v_new is not null then
    select id into v_cat from phonebook_categories where lower(trim(name)) = lower(v_new) limit 1;
    if v_cat is not null then v_new := null; end if;
  end if;

  -- 1) nömrə artıq kitabçadadır → təsdiq kimi sayılır, boş sahələr tamamlanır
  select * into e from phonebook where public.digits(phone) = v_d or public.digits(phone2) = v_d limit 1;
  if e.id is not null then
    if not v_merge then raise exception 'Bu nömrə artıq kitabçadadır'; end if;
    if exists (select 1 from phonebook_submissions where entry_id = e.id and user_id = auth.uid()) then
      return json_build_object('status', 'already', 'id', null, 'name', e.name, 'entry_id', e.id);
    end if;
    update phonebook set confirmations = confirmations + 1,
           whatsapp = coalesce(whatsapp, nullif(trim(p_whatsapp), '')),
           description = coalesce(description, nullif(trim(p_desc), '')),
           work_hours = coalesce(work_hours, nullif(trim(p_hours), ''))
     where id = e.id;
    insert into phonebook_submissions(user_id, name, phone, whatsapp, description, work_hours, category_id, new_category, status, entry_id, decided_at, admin_note)
    values (auth.uid(), trim(p_name), trim(p_phone), nullif(trim(p_whatsapp), ''), nullif(trim(p_desc), ''), nullif(trim(p_hours), ''),
            v_cat, v_new, 'merged', e.id, now(), 'Avtomatik birləşdi: nömrə artıq kitabçadadır')
    returning id into v_id;
    perform public.auto_log('phonebook_merge', e.id::text, trim(p_name) || ' → ' || e.name);
    return json_build_object('status', 'merged_entry', 'id', v_id, 'name', e.name, 'entry_id', e.id);
  end if;

  -- 2) eyni nömrə artıq yoxlanılır → səs əlavə olunur
  select * into s from phonebook_submissions where status = 'pending' and public.digits(phone) = v_d order by id limit 1;
  if s.id is not null then
    if not v_merge then raise exception 'Bu nömrə artıq yoxlanılır'; end if;
    if s.user_id = auth.uid() or auth.uid() = any(s.voters) then
      return json_build_object('status', 'already', 'id', s.id, 'name', s.name, 'votes', s.votes);
    end if;
    update phonebook_submissions set votes = votes + 1, voters = voters || auth.uid(),
           whatsapp = coalesce(whatsapp, nullif(trim(p_whatsapp), '')),
           description = coalesce(description, nullif(trim(p_desc), '')),
           work_hours = coalesce(work_hours, nullif(trim(p_hours), '')),
           category_id = coalesce(category_id, v_cat),
           new_category = case when coalesce(category_id, v_cat) is not null then null else coalesce(new_category, v_new) end
     where id = s.id returning * into s;
    perform public.auto_log('phonebook_vote', s.id::text, s.name || ' — ' || s.votes || ' səs');
    if public.auto_on('phonebook_auto_approve') and s.votes >= greatest(2, public.auto_int('phonebook_approve_votes')) and s.category_id is not null then
      perform public.phone_approve_auto(s.id);
      return json_build_object('status', 'auto_approved', 'id', s.id, 'name', s.name, 'votes', s.votes);
    end if;
    return json_build_object('status', 'merged_pending', 'id', s.id, 'name', s.name, 'votes', s.votes);
  end if;

  -- 3) yeni təklif
  if v_cat is null and v_new is null then raise exception 'Kateqoriya seçin və ya yenisini təklif edin'; end if;
  insert into phonebook_submissions(user_id, name, phone, whatsapp, description, work_hours, category_id, new_category)
  values (auth.uid(), trim(p_name), trim(p_phone), nullif(trim(p_whatsapp), ''), nullif(trim(p_desc), ''), nullif(trim(p_hours), ''), v_cat, v_new)
  returning id into v_id;
  perform public.notify_admins(case when v_new is not null then 'Yeni kateqoriya təklifi: ' || v_new else 'Kitabçaya yeni nömrə' end,
    trim(p_name), '{"screen":"admin_phonebook"}');
  return json_build_object('status', 'new', 'id', v_id, 'name', trim(p_name));
end $$;

-- köhnə tətbiq versiyaları üçün (bigint qaytarır, təkrar nömrədə xəta vermir)
create or replace function public.submit_phone(p_name text, p_phone text, p_whatsapp text, p_desc text, p_hours text,
                                               p_category int, p_new_category text)
returns bigint language plpgsql security definer set search_path = public as $$
begin
  return (public.submit_phone_v2(p_name, p_phone, p_whatsapp, p_desc, p_hours, p_category, p_new_category) ->> 'id')::bigint;
end $$;

-- ---------------------------------------------------------------------
-- 7. Partnyorlar: "flash" təklif (vaxtla məhdud), ictimai statistika
-- ---------------------------------------------------------------------
alter table places add column if not exists flash_text text;
alter table places add column if not exists flash_until timestamptz;

create or replace function public.guard_place() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and not public.is_sys() then
    new.owner_id := old.owner_id; new.is_partner := old.is_partner; new.featured_until := old.featured_until;
    new.category := old.category; new.lat := old.lat; new.lng := old.lng; new.is_active := old.is_active;
    new.complex_id := old.complex_id; new.area_id := old.area_id; new.building_id := old.building_id;
    new.package_id := old.package_id; new.package_until := old.package_until; new.partner_since := old.partner_since;
    new.push_month := old.push_month; new.push_used := old.push_used;
    new.discount_percent := greatest(0, least(90, coalesce(new.discount_percent, 0)));
    new.bonus_per_azn := greatest(0, least(100, coalesce(new.bonus_per_azn, 0)));
    new.bonus_rate := greatest(0.001, least(1, coalesce(new.bonus_rate, 0.01)));
    new.bonus_max_pct := greatest(0, least(100, coalesce(new.bonus_max_pct, 0)));
    if coalesce(array_length(new.photos, 1), 0) > coalesce((select photo_limit from partner_packages where id = old.package_id), 3) then
      raise exception 'Paketinizdə şəkil limiti dolub';
    end if;
    -- flash təklif: yalnız aktiv partnyor, maks. müddət qaydası
    if not old.is_partner then
      new.flash_text := old.flash_text; new.flash_until := old.flash_until;
    elsif new.flash_until is distinct from old.flash_until or new.flash_text is distinct from old.flash_text then
      new.flash_text := nullif(left(trim(coalesce(new.flash_text, '')), 120), '');
      if new.flash_text is null then new.flash_until := null;
      else
        new.flash_until := least(coalesce(new.flash_until, now() + interval '6 hours'),
                                 now() + make_interval(hours => greatest(1, public.auto_int('flash_max_hours'))));
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.partners_public() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'scans_month', (select count(*) from card_scans where kind = 'partner' and created_at > date_trunc('month', now())),
    'people_month', (select count(distinct user_id) from card_scans where kind = 'partner' and created_at > date_trunc('month', now())),
    'partners', (select count(*) from places where is_partner and is_active),
    'popular', (select coalesce(json_object_agg(place_id, n), '{}'::json) from (
                  select place_id, count(*) n from card_scans
                   where kind = 'partner' and created_at > now() - interval '30 days' and place_id is not null
                   group by place_id) t));
$$;

-- ---------------------------------------------------------------------
-- 8. Admin sayğacları: bütün gözləyən işlər bir yerdə
-- ---------------------------------------------------------------------
create or replace function public.admin_counts() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return json_build_object(
    'pros', (select count(*) from pros where status = 'pending'),
    'partners', (select count(*) from partner_applications where status in ('pending','reviewing','info_requested')),
    'phones', (select count(*) from phonebook_submissions where status = 'pending'),
    'claims', (select count(*) from phonebook_claims where status = 'pending'),
    'reports', (select count(*) from user_reports where status = 'open'),
    'incidents', (select count(*) from incidents where status = 'pending'),
    'requests', (select count(*) from service_requests where status in ('open','assigned')),
    'auto_today', (select count(*) from automation_log where created_at > now() - interval '24 hours'));
end $$;

-- ---------------------------------------------------------------------
-- 9. Cron
-- ---------------------------------------------------------------------
do $$
begin
  begin perform cron.unschedule('mida_auto'); exception when others then null; end;
  begin
    perform cron.schedule('mida_auto', '*/15 * * * *', 'select public.auto_housekeeping()');
  exception when others then raise notice 'cron.schedule alınmadı: %', sqlerrm;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 10. Hüquqlar
-- ---------------------------------------------------------------------
revoke execute on function public.auto_log(text, text, text) from public, anon, authenticated;
revoke execute on function public.auto_housekeeping() from public, anon, authenticated;
revoke execute on function public.phone_approve_auto(bigint) from public, anon, authenticated;
revoke execute on function public.incident_cluster_check(text, int) from public, anon, authenticated;
revoke execute on function public.auto_on(text) from public, anon;
revoke execute on function public.auto_int(text) from public, anon;
grant execute on function public.auto_cfg() to authenticated;
grant execute on function public.incident_feed() to authenticated;
grant execute on function public.partners_public() to authenticated;
grant execute on function public.submit_phone_v2(text, text, text, text, text, int, text) to authenticated;
grant execute on function public.admin_set_automation(jsonb) to authenticated;
