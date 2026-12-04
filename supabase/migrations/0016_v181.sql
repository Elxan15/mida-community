-- 0016 (v1.8.1): baş admin jurnalı + geri qaytarma, avtomatik şifrə bərpası,
-- statistika (bina/ərazi/cəmi), bir neçə binaya sual, "hələ də var", rol widgetləri.

create or replace function public.is_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'superadmin' and status = 'active');
$$;

-- ═══ 1. Silinənlərin qeydi: admin nə silirsə, baş admin görür və geri qaytara bilir ═══
create table if not exists deleted_rows (
  id          bigserial primary key,
  tx          bigint not null default txid_current(),
  tbl         text not null,
  row_data    jsonb not null,
  actor       uuid,
  created_at  timestamptz not null default now(),
  restored_at timestamptz,
  restored_by uuid
);
create index if not exists deleted_rows_tx_idx on deleted_rows(tx);
create index if not exists deleted_rows_time_idx on deleted_rows(created_at desc);
alter table deleted_rows enable row level security;
drop policy if exists deleted_rows_super on deleted_rows;
create policy deleted_rows_super on deleted_rows for select using (public.is_superadmin());

create or replace function public.capture_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('mida.hard_delete', true) = '1' then return old; end if;
  if auth.uid() is not null and public.is_admin() then
    insert into deleted_rows(tbl, row_data, actor) values (tg_table_name, to_jsonb(old), auth.uid());
  end if;
  return old;
end $$;
revoke execute on function public.capture_delete() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['announcements','areas','buildings','listings','listing_favorites','phonebook','phonebook_favorites',
    'phonebook_claims','phonebook_categories','places','place_events','place_reviews','partner_history','place_categories',
    'polls','poll_votes','posts','post_comments','post_likes','incident_comments','building_questions','building_answers',
    'ai_kb','service_categories','pro_categories','pros','service_requests','service_offers','service_reviews','rides','ride_joins',
    'partner_packages','complexes']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists zz_capture_delete on %I', t);
      execute format('create trigger zz_capture_delete before delete on %I for each row execute function public.capture_delete()', t);
    end if;
  end loop;
end $$;

-- bir əməliyyatda silinənlərin hamısını (əlaqəli şərhlər, bəyənmələr da) qaytarır
create or replace function public.admin_restore(p_tx bigint) returns int
language plpgsql security definer set search_path = public as $$
declare r deleted_rows; n int := 0;
begin
  if not public.is_superadmin() then raise exception 'Yalnız baş admin'; end if;
  for r in select * from deleted_rows where tx = p_tx and restored_at is null order by id loop
    begin
      execute format('insert into %I select * from jsonb_populate_record(null::%I, $1) on conflict do nothing', r.tbl, r.tbl)
        using r.row_data;
      n := n + 1;
    exception when others then
      raise notice 'qaytarılmadı % %: %', r.tbl, r.id, sqlerrm;
    end;
  end loop;
  update deleted_rows set restored_at = now(), restored_by = auth.uid() where tx = p_tx and restored_at is null;
  insert into admin_log(admin_id, action, target, details) values (auth.uid(), 'restore', p_tx::text, jsonb_build_object('rows', n));
  return n;
end $$;
grant execute on function public.admin_restore(bigint) to authenticated;

-- adminin problem statusunu dəyişməsi də jurnala düşsün
create or replace function public.incident_admin_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.status is distinct from old.status and new.status <> 'archived'
     and old.status <> 'archived' and public.is_admin() then
    insert into admin_log(admin_id, action, target, details)
    values (auth.uid(), 'incident_status', new.id::text,
            jsonb_build_object('title', coalesce(new.title, left(new.note, 90)), 'from', old.status, 'to', new.status));
  end if;
  return null;
end $$;
drop trigger if exists incident_admin_log on incidents;
create trigger incident_admin_log after update of status on incidents for each row execute function public.incident_admin_log();

-- jurnal (yalnız baş admin): admin hərəkətləri + silinənlər
create or replace function public.admin_journal(p_limit int default 80) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not public.is_superadmin() then raise exception 'Yalnız baş admin'; end if;
  select coalesce(json_agg(x order by x.at desc), '[]'::json) into v from (
    (select 'log' as kind, l.id::text as id, l.action, l.target, l.details, l.created_at as at,
            l.admin_id as actor, coalesce(p.full_name, 'Sistem') as actor_name, null::json as items, null::timestamptz as restored_at
       from admin_log l left join profiles p on p.id = l.admin_id
      where l.action not in ('estate_settings')
      order by l.created_at desc limit greatest(10, p_limit))
    union all
    (select 'delete', d.tx::text, 'delete', null, null, min(d.created_at), min(d.actor::text)::uuid,
            coalesce(max(p.full_name), '?'),
            json_agg(json_build_object('tbl', d.tbl,
              'title', left(coalesce(d.row_data->>'title', d.row_data->>'name', d.row_data->>'question', d.row_data->>'body',
                                     d.row_data->>'text', d.row_data->>'comment', d.row_data->>'description', ''), 90)) order by d.id),
            max(d.restored_at)
       from deleted_rows d left join profiles p on p.id = d.actor
      group by d.tx order by min(d.created_at) desc limit greatest(10, p_limit))
  ) x;
  return v;
end $$;
grant execute on function public.admin_journal(int) to authenticated;

-- arxivdəki problemlər (admin)
create or replace function public.admin_archived_incidents() returns json
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() then coalesce(json_agg(json_build_object(
      'id', i.id, 'kind', i.kind, 'title', coalesce(i.title, left(i.note, 90)), 'confirm_count', i.confirm_count,
      'archived_at', i.archived_at, 'archived_from', i.archived_from, 'by', p.full_name, 'created_at', i.created_at)
      order by i.archived_at desc), '[]'::json) else '[]'::json end
    from incidents i left join profiles p on p.id = i.archived_by
   where i.status = 'archived';
$$;
grant execute on function public.admin_archived_incidents() to authenticated;

-- ═══ 2. Şifrə bərpası avtomatik: telefonunda tətbiq varsa yeni şifrə bildiriş kimi gedir ═══
alter table password_requests add column if not exists user_id uuid;
alter table password_requests add column if not exists temp_password text;
alter table password_requests add column if not exists handled_at timestamptz;
alter table password_requests drop constraint if exists password_requests_status_check;
alter table password_requests add constraint password_requests_status_check check (status = any (array['new', 'done', 'rejected', 'auto']));

create or replace function public.password_auto_reset() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare t profiles; v text; v_digits text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9);
begin
  if length(v_digits) < 9 or not coalesce((public.auto_cfg() ->> 'password_auto')::boolean, true) then
    return null;
  end if;
  select * into t from profiles p
   where right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 9) = v_digits and p.status = 'active'
   limit 1;
  -- adminlərə, telefonunda tətbiq olmayanlara və 12 saatda ikinci dəfə — avtomatik yox, admin baxır
  if t.id is null or t.role in ('admin', 'superadmin')
     or not exists (select 1 from push_tokens k where k.user_id = t.id and k.updated_at > now() - interval '120 days')
     or exists (select 1 from password_requests r where r.user_id = t.id and r.status = 'auto' and r.handled_at > now() - interval '12 hours') then
    return null;
  end if;
  v := lpad(floor(random() * 1000000)::int::text, 6, '0');
  update auth.users set encrypted_password = crypt(v, gen_salt('bf')), updated_at = now() where id = t.id;
  update password_requests set status = 'auto', user_id = t.id, temp_password = v, handled_at = now() where id = new.id;
  update password_requests set status = 'done' where phone = new.phone and status = 'new' and id <> new.id;
  perform public.notify_users(array[t.id],
    case when t.lang = 'ru' then '🔑 Новый временный пароль' else '🔑 Yeni müvəqqəti şifrə' end,
    case when t.lang = 'ru' then 'Пароль: ' || v || ' · Войдите и смените его в Профиле.'
         else 'Şifrə: ' || v || ' · Daxil olub Profildən dəyişin.' end,
    jsonb_build_object('screen', 'profile'));
  insert into admin_log(admin_id, action, target, details)
  values (null, 'password_auto', t.id::text, jsonb_build_object('name', t.full_name, 'phone', t.phone, 'password', v));
  return null;
end $$;
revoke execute on function public.password_auto_reset() from public, anon, authenticated;
drop trigger if exists password_auto_reset on password_requests;
create trigger password_auto_reset after insert on password_requests for each row execute function public.password_auto_reset();

-- admin əl ilə sıfırlayanda da jurnala yazılsın
create or replace function public.admin_reset_password(p_user uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text := lpad(floor(random() * 1000000)::int::text, 6, '0'); t profiles;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into t from profiles where id = p_user;
  if t.id is null then raise exception 'İstifadəçi tapılmadı'; end if;
  if t.role in ('admin','superadmin') and t.id <> auth.uid()
     and not exists (select 1 from profiles where id = auth.uid() and role = 'superadmin') then
    raise exception 'Adminin şifrəsini yalnız baş admin dəyişə bilər';
  end if;
  update auth.users set encrypted_password = crypt(v, gen_salt('bf')), updated_at = now() where id = p_user;
  update password_requests set status = 'done', user_id = p_user, temp_password = v, handled_at = now()
   where phone = t.phone and status = 'new';
  insert into admin_log(admin_id, action, target, details)
  values (auth.uid(), 'password_reset', p_user::text, jsonb_build_object('name', t.full_name, 'phone', t.phone, 'password', v));
  return v;
end $$;

-- ═══ 3. Statistika: bina / ərazi / bütün tətbiq ═══
create or replace function public.my_building_stats() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'residents', (select count(*) from profiles p where p.building_id = me.building_id and p.status = 'active' and me.building_id is not null),
    'area_residents', (select count(*) from profiles p where p.area_id = me.area_id and p.status = 'active' and me.area_id is not null),
    'total', (select count(*) from profiles p where p.status = 'active'),
    'building', (select name from buildings where id = me.building_id),
    'area', (select name from areas where id = me.area_id))
  from profiles me where me.id = auth.uid();
$$;

-- ═══ 4. "Hələ də var": problem 6 saat sonra solur, kimsə təsdiqləsə yenidən qırmızı olur ═══
create or replace function public.incident_still(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v incidents;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  select * into v from incidents where id = p_id;
  if v.id is null or v.status not in ('active', 'pending') then raise exception 'Problem artıq bağlanıb'; end if;
  if not exists (select 1 from incident_reports r where r.incident_id = p_id and r.user_id = auth.uid()) and not public.is_admin() then
    raise exception 'Əvvəlcə "Məndə də var" basın';
  end if;
  update incidents set last_report_at = now() where id = p_id and coalesce(last_report_at, created_at) < now() - interval '20 minutes';
end $$;
grant execute on function public.incident_still(bigint) to authenticated;

-- ═══ 5. Binamdan soruş: bir neçə binaya (öz binası daxil) ═══
alter table building_questions add column if not exists building_ids int[];

drop function if exists public.ask_building(text, text);
create or replace function public.ask_building(p_question text, p_scope text default 'building', p_buildings int[] default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare me profiles; v_id bigint; v_ent text; v_ids int[]; v_cx int;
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
  -- yalnız öz kompleksindəki binalar, ən çoxu 8, öz binası həmişə daxil
  select array_agg(distinct b.id) into v_ids from buildings b
   where b.id = any(coalesce(p_buildings, '{}'::int[]) || me.building_id) and b.complex_id is not distinct from v_cx;
  if array_length(v_ids, 1) > 8 then raise exception 'Ən çoxu 8 bina seçmək olar'; end if;
  if array_length(v_ids, 1) <= 1 then v_ids := null; end if;
  insert into building_questions(building_id, author_id, question, entrance, building_ids)
  values (me.building_id, me.id, left(trim(p_question), 200), v_ent, v_ids)
  returning id into v_id;
  perform public.notify_users(array(select id from profiles where id <> me.id and status = 'active'
                                      and (building_id = me.building_id or building_id = any(coalesce(v_ids, '{}'::int[])))
                                      and (v_ent is null or entrance = v_ent)),
    case when v_ent is not null then 'Girişinizdən qonşu soruşur 🏢'
         when v_ids is not null then 'Yaxın binadan qonşu soruşur 🏢' else 'Qonşunuz soruşur 🏢' end,
    left(trim(p_question), 200), jsonb_build_object('screen', 'bq', 'id', v_id));
  return v_id;
end $$;
grant execute on function public.ask_building(text, text, int[]) to authenticated;

drop policy if exists bq_read on building_questions;
create policy bq_read on building_questions for select using (
  public.is_admin()
  or building_id = (select building_id from profiles where id = auth.uid())
  or (select building_id from profiles where id = auth.uid()) = any(coalesce(building_ids, '{}'::int[])));
drop policy if exists ba_read on building_answers;
create policy ba_read on building_answers for select using (
  public.is_admin() or exists (select 1 from building_questions q where q.id = question_id
    and (q.building_id = (select building_id from profiles where id = auth.uid())
         or (select building_id from profiles where id = auth.uid()) = any(coalesce(q.building_ids, '{}'::int[])))));

create or replace function public.answer_building(p_question bigint, p_answer boolean, p_comment text default null) returns json
language plpgsql security definer set search_path = public as $$
declare q building_questions; me profiles;
begin
  select * into q from building_questions where id = p_question;
  select * into me from profiles where id = auth.uid();
  if q.id is null or me.building_id is null
     or (me.building_id is distinct from q.building_id and not me.building_id = any(coalesce(q.building_ids, '{}'::int[]))) then
    raise exception 'Bu sual sizin binanız üçün deyil';
  end if;
  if q.closes_at < now() then raise exception 'Sual bağlanıb'; end if;
  insert into building_answers(question_id, user_id, answer, comment) values (q.id, me.id, p_answer, nullif(trim(p_comment), ''))
  on conflict (question_id, user_id) do update set answer = excluded.answer, comment = excluded.comment, created_at = now();
  update building_questions set
    yes_count = (select count(*) from building_answers where question_id = q.id and answer),
    no_count  = (select count(*) from building_answers where question_id = q.id and not answer)
   where id = q.id returning * into q;
  return json_build_object('yes', q.yes_count, 'no', q.no_count);
end $$;

-- ═══ 6. Rol widgetləri (Android): şəxsi açar ilə, yalnız sahibinin telefonunda ═══
create table if not exists widget_tokens (
  user_id    uuid primary key references profiles(id) on delete cascade,
  token      text not null unique,
  created_at timestamptz not null default now()
);
alter table widget_tokens enable row level security;

create or replace function public.my_widget_token() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text;
begin
  if auth.uid() is null then return null; end if;
  insert into widget_tokens(user_id, token) values (auth.uid(), encode(gen_random_bytes(24), 'hex')) on conflict (user_id) do nothing;
  select token into v from widget_tokens where user_id = auth.uid();
  return v;
end $$;
grant execute on function public.my_widget_token() to authenticated;

create or replace function public.widget_personal(p_token text, p_kind text) returns json
language plpgsql stable security definer set search_path = public as $$
declare u uuid; v json;
begin
  select user_id into u from widget_tokens where token = p_token;
  if u is null or length(coalesce(p_token, '')) < 20 then return json_build_object('error', 'token'); end if;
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
  else
    v := json_build_object('error', 'kind');
  end if;
  return v;
end $$;
grant execute on function public.widget_personal(text, text) to anon, authenticated;

-- ═══ 7. Avtomatika: yeni qaydalar ═══
create or replace function public.auto_cfg() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb := '{}'::jsonb;
begin
  begin
    select coalesce(nullif(trim(value), ''), '{}')::jsonb into v from app_settings where key = 'automation';
  exception when others then v := '{}'::jsonb;
  end;
  return jsonb_build_object(
    'incident_auto_activate', true,
    'incident_confirm_threshold', 3,
    'incident_mass_threshold', 10,
    'incident_mass_notify', true,
    'incident_cluster', true,
    'incident_cluster_min', 2,
    'incident_cluster_notify_area', true,
    'incident_auto_restore', true,
    'incident_auto_close', true,
    'incident_close_hours', 24,
    'incident_fade_hours', 6,             -- bu qədər vaxt yeni təsdiq yoxdursa problem "solur"
    'incident_pending_expire_hours', 12,
    'phonebook_auto_merge', true,
    'phonebook_auto_approve', false,
    'phonebook_approve_votes', 3,
    'flash_max_hours', 24,
    'password_auto', true                 -- şifrə bərpası: tətbiq quraşdırılıbsa yeni şifrə bildirişlə gedir
  ) || coalesce(v, '{}'::jsonb);
end $$;
