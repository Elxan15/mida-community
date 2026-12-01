-- =====================================================================
-- MIDA Community v1.4: hesab silmə, admin nəzarəti, problem "istilik xəritəsi",
-- bina girişləri, binamdan soruş (giriş üzrə), kateqoriya sırası
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bina strukturu: girişlər, mərtəbə, mərtəbədə mənzil
-- ---------------------------------------------------------------------
alter table buildings add column if not exists entrances text;            -- "33,34,35" (giriş nömrələri)
alter table buildings add column if not exists apt_per_floor int;          -- hər mərtəbədə mənzil (hər giriş üçün)
alter table profiles  add column if not exists floor int;

-- ---------------------------------------------------------------------
-- 2. Problemlər: son bildiriş vaxtı, avtomatik aktivləşmə, sönmə
-- ---------------------------------------------------------------------
alter table incidents add column if not exists last_report_at timestamptz;
update incidents set last_report_at = created_at where last_report_at is null;
alter table incidents alter column last_report_at set default now();

create or replace function public.incident_auto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.confirm_count > coalesce(old.confirm_count, 0) then
    new.last_report_at := now();
    -- eyni problemi 3 nəfər bildirdisə: admin gözləmədən aktiv olur
    if new.status = 'pending' and new.confirm_count >= 3 then
      new.status := 'active';
      new.approved_at := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists incident_auto on incidents;
create trigger incident_auto before update of confirm_count on incidents
  for each row execute function public.incident_auto();

create or replace function public.incident_auto_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'pending' and new.status = 'active' and new.approved_by is null then
    perform public.notify_users(
      public.audience(case new.scope when 'global' then 'all' else new.scope end, new.area_id, new.building_id),
      '⚠️ ' || coalesce(new.title, public.incident_label(new.kind)),
      new.confirm_count || ' qonşu bildirdi. Sizdə də belədirsə, "Məndə də" basın.',
      jsonb_build_object('screen', 'incident', 'id', new.id));
  end if;
  return null;
end $$;
drop trigger if exists incident_auto_notify on incidents;
create trigger incident_auto_notify after update on incidents
  for each row when (old.status = 'pending' and new.status = 'active') execute function public.incident_auto_notify();

-- birləşdirmə: son 12 saatda bildirilən eyni problemə qoşulur (yaranma vaxtına yox, son bildirişə baxır)
create or replace function public.report_incident(
  p_kind text, p_scope text, p_area int, p_building int, p_title text, p_note text, p_photo text
) returns json language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint; v_merged boolean := false; v_b int; v_a int; v_scope text := coalesce(p_scope, 'building');
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Giriş edin'; end if;
  v_b := case when v_scope = 'building' then coalesce(p_building, me.building_id) end;
  v_a := case when v_scope = 'global' then null
              else coalesce(p_area, (select area_id from buildings where id = v_b), me.area_id) end;
  if v_scope = 'building' and v_b is null then raise exception 'Binanı seçin'; end if;

  if p_kind <> 'diger' then
    select id into v_id from incidents
     where kind = p_kind and status in ('pending','active')
       and coalesce(last_report_at, created_at) > now() - interval '12 hours'
       and (scope = 'global'
            or (scope = 'area' and area_id is not distinct from v_a and v_scope <> 'global')
            or (scope = 'building' and v_scope = 'building' and building_id = v_b))
     order by (scope = 'global') desc, (scope = 'area') desc, id desc limit 1;
  end if;

  if v_id is not null then
    insert into incident_reports(incident_id, user_id, type) values (v_id, me.id, 'down') on conflict do nothing;
    if found then
      perform public.sys_on();
      update incidents set confirm_count = confirm_count + 1 where id = v_id;
    else
      perform public.sys_on();
      update incidents set last_report_at = now() where id = v_id;
    end if;
    v_merged := true;
  else
    insert into incidents(kind, scope, area_id, building_id, title, note, photo_url, created_by, last_report_at)
    values (p_kind, v_scope, v_a, v_b, nullif(trim(p_title), ''), nullif(trim(p_note), ''), nullif(p_photo, ''), me.id, now())
    returning id into v_id;
    insert into incident_reports(incident_id, user_id, type) values (v_id, me.id, 'down');
    perform public.notify_admins('Yeni problem: ' || public.incident_label(p_kind),
      coalesce(nullif(trim(p_title), ''), nullif(trim(p_note), ''), me.full_name),
      jsonb_build_object('screen', 'incident', 'id', v_id));
  end if;
  return json_build_object('id', v_id, 'merged', v_merged);
end $$;

-- xəritə üçün: hamıya görünən "canlı" problemlər (şəxsi məlumat yoxdur)
create or replace function public.live_incidents() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
           'id', id, 'kind', kind, 'scope', scope, 'area_id', area_id, 'building_id', building_id,
           'title', title, 'status', status, 'confirm_count', confirm_count, 'eta', eta,
           'last_report_at', last_report_at)), '[]'::json)
    from incidents
   where (status = 'active' and coalesce(last_report_at, created_at) > now() - interval '24 hours')
      or (status = 'pending' and confirm_count >= 2 and coalesce(last_report_at, created_at) > now() - interval '8 hours');
$$;

-- ---------------------------------------------------------------------
-- 3. Hesabı silmək (Apple tələbi) və admin nəzarəti
-- ---------------------------------------------------------------------
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare me profiles;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Giriş edin'; end if;
  if me.role = 'superadmin' and (select count(*) from profiles where role = 'superadmin' and status = 'active') <= 1 then
    raise exception 'Yeganə baş admin hesabı silinə bilməz — əvvəlcə başqa baş admin təyin edin';
  end if;
  update places set owner_id = null, is_partner = false where owner_id = me.id;
  delete from auth.users where id = me.id;   -- profil və bağlı məlumat cascade ilə silinir
end $$;

create or replace function public.admin_delete_user(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
declare t profiles; my_role text;
begin
  select role into my_role from profiles where id = auth.uid() and status = 'active';
  if my_role not in ('admin','superadmin') then raise exception 'İcazə yoxdur'; end if;
  select * into t from profiles where id = p_user;
  if t.id is null then raise exception 'İstifadəçi tapılmadı'; end if;
  if t.id = auth.uid() then raise exception 'Öz hesabınızı buradan silə bilməzsiniz'; end if;
  if t.role in ('admin','superadmin') and my_role <> 'superadmin' then raise exception 'Admini yalnız baş admin silə bilər'; end if;
  update places set owner_id = null, is_partner = false where owner_id = t.id;
  delete from auth.users where id = t.id;
end $$;

-- blok: istifadəçi + xidməti + partnyorluğu dayanır
create or replace function public.admin_set_user_status(p_user uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t profiles; my_role text;
begin
  select role into my_role from profiles where id = auth.uid() and status = 'active';
  if my_role not in ('admin','superadmin') then raise exception 'İcazə yoxdur'; end if;
  if p_status not in ('active','blocked') then raise exception 'Yanlış status'; end if;
  select * into t from profiles where id = p_user;
  if t.id = auth.uid() then raise exception 'Özünüzü bloklaya bilməzsiniz'; end if;
  if t.role in ('admin','superadmin') and my_role <> 'superadmin' then raise exception 'Admini yalnız baş admin bloklaya bilər'; end if;
  perform public.sys_on();
  update profiles set status = p_status where id = p_user;
  if p_status = 'blocked' then
    update pros set status = 'blocked', admin_note = coalesce(nullif(trim(p_reason), ''), admin_note), updated_at = now()
     where user_id = p_user and status <> 'blocked';
    update service_offers set status = 'withdrawn' where pro_id = p_user and status = 'sent';
    update places set is_partner = false where owner_id = p_user;
    delete from push_tokens where user_id = p_user;
  end if;
end $$;

-- yalnız xidməti dayandır / bərpa et (hesab aktiv qalır)
create or replace function public.admin_set_pro_status(p_user uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if p_status not in ('approved','blocked','pending','rejected') then raise exception 'Yanlış status'; end if;
  update pros set status = p_status, admin_note = coalesce(nullif(trim(p_reason), ''), admin_note), updated_at = now() where user_id = p_user;
  if p_status = 'blocked' then
    update service_offers set status = 'withdrawn' where pro_id = p_user and status = 'sent';
  end if;
  perform public.notify_users(array[p_user],
    case p_status when 'blocked' then 'Xidmət profiliniz dayandırıldı' when 'approved' then 'Xidmət profiliniz aktivdir ✅' else 'Xidmət profiliniz yeniləndi' end,
    coalesce(nullif(trim(p_reason), ''), ''), jsonb_build_object('screen', 'services'));
end $$;

-- ---------------------------------------------------------------------
-- 4. Binamdan soruş: bütün bina və ya yalnız mənim girişim
-- ---------------------------------------------------------------------
alter table building_questions add column if not exists entrance text;

drop function if exists public.ask_building(text);
create or replace function public.ask_building(p_question text, p_scope text default 'building') returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint; v_ent text;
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
  insert into building_questions(building_id, author_id, question, entrance)
  values (me.building_id, me.id, left(trim(p_question), 200), v_ent)
  returning id into v_id;
  perform public.notify_users(array(select id from profiles where building_id = me.building_id and id <> me.id and status = 'active'
                                      and (v_ent is null or entrance = v_ent)),
    case when v_ent is null then 'Qonşunuz soruşur 🏢' else 'Girişinizdən qonşu soruşur 🏢' end,
    left(trim(p_question), 200), jsonb_build_object('screen', 'bq', 'id', v_id));
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 5. Hüquqlar
-- ---------------------------------------------------------------------
revoke execute on function public.incident_auto(), public.incident_auto_notify() from public, anon, authenticated;
grant execute on function public.live_incidents(), public.delete_my_account(), public.admin_delete_user(uuid),
  public.admin_set_user_status(uuid, text, text), public.admin_set_pro_status(uuid, text, text),
  public.ask_building(text, text), public.report_incident(text, text, int, int, text, text, text) to authenticated;
grant execute on function public.live_incidents() to anon;
