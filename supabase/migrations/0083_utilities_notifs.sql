-- 0083: kommunal kəsintilər (bina kartı, «Gəldi», tarixçə), admin «Bu həftə», gündəlik xülasə + gecə rejimi
--
-- Bu fayl YALNIZ yeni obyektlər əlavə edir və bəzi funksiyaları genişləndirir (create or replace).
-- Mövcud sətirlərə (sakin, partnyor, usta məlumatı, app_settings) toxunmur.
--
--  1) auto_cfg()                — yeni susmaya görə dəyərlər (notif_digest = false → bildiriş axını DƏYİŞMİR)
--  2) incident_restore_ok()     — «bildirən + 1 qonşu "gəldi" desə» qaydası (incident_restore_reporter, söndürülə bilər)
--  3) incident_resolved_reporters (trigger) — qonşular «gəldi» deyib problem bağlananda «Məndə də» deyənlərə xəbər;
--     incident_watch_trg sütun siyahısız yenidən yaradılır (izləyənlər avtomatik «gəldi»dən də xəbər tutsun)
--  4) my_building_live()        — ana səhifədəki canlı bina kartı
--  5) building_outage_history() — «Bu ay binada su 3 dəfə kəsilib, cəmi 19 saat» + idarənin nömrəsi
--  6) admin_week()              — admin «Bu həftə» ekranı
--  7) notif_held + push_notification() + notif_digest_flush() + cron — gündəlik xülasə və gecə rejimi
--     (yalnız Admin → Avtomatlaşdırma → «Gündəlik xülasə» açılanda işə düşür; susmaya görə SÖNÜLÜDÜR)

-- ───────────────────────── 1) avtomatlaşdırma: yeni açarlar ─────────────────────────
create or replace function public.auto_cfg()
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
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
    'incident_restore_reporter', true,    -- problemi bildirən + 1 qonşu "gəldi" desə bina yaşıllaşır
    'incident_resolved_notify', false,    -- qonşular "gəldi" deyəndə "Məndə də" deyənlərə xəbər
    'phonebook_auto_merge', true,
    'phonebook_auto_approve', false,
    'phonebook_approve_votes', 3,
    'flash_max_hours', 24,
    'password_auto', true,                -- şifrə bərpası: tətbiq quraşdırılıbsa yeni şifrə bildirişlə gedir
    'resident_review', false,             -- yeni qeydiyyat admin təsdiqi gözləsin (kart, bütün kompleksə problem)
    'req_bq_forward', false,              -- 24 saat cavabsız usta sorğusu «Binamdan soruş»a keçsin
    'review_nudge', false,                -- iş bitəndən 1 gün sonra rəy xatırlatması
    'partner_weekly', false,              -- partnyora bazar ertəsi nəticə bildirişi
    'partner_remind', false,              -- partnyor müddəti bitməzdən 7 gün əvvəl və 48 saat baxılmayan müraciət xatırlatması
    'notif_digest', false,                -- gündəlik xülasə + gecə rejimi (admin açana qədər heç nə dəyişmir)
    'notif_digest_hour', 19,              -- xülasə saatı (Bakı vaxtı)
    'office_name', 'MİDA idarəsi',        -- «İdarəyə müraciət» düyməsi
    'office_phone', ''
  ) || coalesce(v, '{}'::jsonb);
end $$;

-- ───────────────────────── 2) «Gəldi»: bildirən + 1 qonşu ─────────────────────────
create or replace function public.incident_restore_ok(p_id bigint)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  with i as (select admin_restored_at, created_by from incidents where id = p_id),
       r as (select count(*) n, min(created_at) first_at,
                    bool_or(user_id = (select created_by from i)) by_reporter
               from incident_reports where incident_id = p_id and type = 'restored'),
       d as (select count(*) n from incident_reports, r where incident_id = p_id and type = 'down' and r.first_at is not null and created_at > r.first_at)
  -- admin "bərpa olundu" deyibsə, 1 sakinin təsdiqi kifayətdir;
  -- problemi bildirən özü "gəldi" deyibsə — üstəlik 1 qonşu kifayətdir
  select (r.n >= case when (select admin_restored_at from i) is not null then 1 else greatest(1, public.auto_num('incident_restore_min', 2)) end
          or (coalesce(r.by_reporter, false) and r.n >= 2 and public.auto_on('incident_restore_reporter')))
     and r.n > d.n from r, d;
$$;

-- ───────────────────────── 3) bağlananda «Məndə də» deyənlərə xəbər ─────────────────────────
-- incident_watches izləyənləri trg_incident_watch artıq xəbərdar edir — onlar burada təkrarlanmır.
-- Admin «Həll olundu» basanda admin_set_incident özü bütün binaya yazır — o halda bu trigger susur.
create or replace function public.incident_resolved_reporters()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_users uuid[]; v_where text;
begin
  if not (new.status = 'resolved' and old.status in ('active', 'pending')) then return null; end if;
  -- yalnız qonşuların "gəldi"si ilə (və ya cron-un "etiraz olmadı" qaydası ilə) bağlananda
  if not (new.restored_count > coalesce(old.restored_count, 0) or auth.uid() is null) then return null; end if;
  if not public.auto_on('incident_resolved_notify') then return null; end if;
  select array_agg(distinct r.user_id) into v_users
    from incident_reports r join profiles p on p.id = r.user_id and p.status = 'active'
   where r.incident_id = new.id and r.type = 'down'
     and not exists (select 1 from incident_reports x where x.incident_id = new.id and x.user_id = r.user_id and x.type = 'restored')
     and not exists (select 1 from incident_watches w where w.user_id = r.user_id
                      and (w.incident_id = new.id or (w.what = new.kind and w.on_end)));
  if v_users is null then return null; end if;
  v_where := coalesce((select name from buildings where id = new.building_id), 'Binanızda');
  perform public.notify_users(v_users, public.inc_word(new.kind, true),
    'Qonşular təsdiqlədi — ' || v_where || '. Sizdə hələ yoxdursa, problemi açıb «Hələ yoxdur» deyin.',
    jsonb_build_object('screen', 'incident', 'id', new.id, 'cat', 'problem'));
  return null;
end $$;

drop trigger if exists incident_resolved_reporters on public.incidents;
-- «UPDATE OF status» yox: «gəldi» səsi restored_count-u yeniləyir, status isə BEFORE trigger-də (incident_auto) dəyişir —
-- sütun siyahılı trigger o halda işə düşmür. Ad əlifbada «incident_watch_trg»-dən əvvəldir: izləyənlər silinməzdən əvvəl yoxlanılır.
create trigger incident_resolved_reporters after update on public.incidents
  for each row when (new.status = 'resolved' and old.status in ('active', 'pending'))
  execute function public.incident_resolved_reporters();

-- DÜZƏLİŞ: izləyənlər («su gələndə xəbər ver», «bu problemi izlə») qonşuların «gəldi»si ilə bağlanan problemdən
-- xəbər tutmurdu — trigger yalnız «UPDATE OF status, eta, admin_message»-də işləyirdi, status isə incident_auto
-- (BEFORE UPDATE OF restored_count/confirm_count) daxilində dəyişir. Funksiya (trg_incident_watch) dəyişmir,
-- özü status/eta/mesaj dəyişikliyini yoxlayır; yalnız trigger sütun siyahısız yenidən yaradılır.
drop trigger if exists incident_watch_trg on public.incidents;
create trigger incident_watch_trg after insert or update on public.incidents
  for each row execute function public.trg_incident_watch();

-- ───────────────────────── 4) ana səhifə: canlı bina kartı ─────────────────────────
create or replace function public.my_building_live()
returns json
language plpgsql
stable security definer
set search_path = public
as $$
declare me profiles; v_area int; v_green int := greatest(1, public.auto_num('incident_green_hours', 2)); v_items json;
begin
  if auth.uid() is null then return null; end if;
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.building_id is null then
    return json_build_object('building_id', null, 'items', '[]'::json);
  end if;
  v_area := coalesce((select area_id from buildings where id = me.building_id), me.area_id);
  select coalesce(json_agg(json_build_object(
      'id', x.id, 'kind', x.kind, 'scope', x.scope, 'status', x.status, 'weak', x.weak,
      'confirm_count', x.confirm_count, 'restored_count', x.restored_count, 'same_building', x.same_building,
      'eta', x.eta, 'created_at', x.created_at, 'last_report_at', x.seen, 'resolved_at', x.resolved_at,
      'mine', x.mine, 'mine_up', x.mine_up, 'reporter', x.reporter, 'restored_by', x.restored_by)
      order by x.rank, x.seen desc), '[]'::json)
    into v_items
    from (
      select i.id, i.kind, i.scope, i.status, coalesce(i.weak, false) weak, i.confirm_count, i.restored_count, i.eta,
             i.created_at, coalesce(i.last_report_at, i.created_at) seen, i.resolved_at,
             (select count(distinct r.user_id) from incident_reports r join profiles p on p.id = r.user_id
               where r.incident_id = i.id and r.type = 'down' and p.building_id = me.building_id) same_building,
             exists (select 1 from incident_reports r where r.incident_id = i.id and r.user_id = me.id and r.type = 'down') mine,
             exists (select 1 from incident_reports r where r.incident_id = i.id and r.user_id = me.id and r.type = 'restored') mine_up,
             (select nullif(split_part(trim(p.full_name), ' ', 1), '') from profiles p where p.id = i.created_by) reporter,
             (select nullif(split_part(trim(p.full_name), ' ', 1), '') from incident_reports r join profiles p on p.id = r.user_id
               where r.incident_id = i.id and r.type = 'restored' order by r.created_at limit 1) restored_by,
             case i.status when 'active' then 0 when 'pending' then 1 else 2 end rank
        from incidents i
       where i.kind <> 'diger'
         and (i.scope = 'global' or (i.scope = 'area' and i.area_id = v_area) or (i.scope = 'building' and i.building_id = me.building_id))
         and ((i.status in ('pending', 'active')
               and (i.eta is not null or public.incident_live_until(i.status, coalesce(i.last_report_at, i.created_at)) > now()))
           or (i.status = 'resolved' and i.resolved_at > now() - make_interval(hours => v_green)))
       order by case i.status when 'active' then 0 when 'pending' then 1 else 2 end, coalesce(i.last_report_at, i.created_at) desc
       limit 12
    ) x;
  return json_build_object(
    'building_id', me.building_id,
    'building', (select name from buildings where id = me.building_id),
    'area', (select name from areas where id = v_area),
    'residents', (select count(*) from profiles p where p.building_id = me.building_id and p.status = 'active'),
    'items', v_items);
end $$;
grant execute on function public.my_building_live() to authenticated;

-- ───────────────────────── 5) binanın kəsinti tarixçəsi ─────────────────────────
-- p_days null → bu ay (Bakı vaxtı ilə ayın 1-dən). Müddət hər problem üçün ən çoxu 72 saat sayılır.
create or replace function public.building_outage_history(p_building integer default null, p_days integer default null)
returns json
language plpgsql
stable security definer
set search_path = public
as $$
declare b int; v_area int; v_since timestamptz; v_cfg jsonb := public.auto_cfg(); v json;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  b := coalesce(p_building, (select building_id from profiles where id = auth.uid()));
  if b is null or not exists (select 1 from buildings where id = b) then
    return json_build_object('building_id', null, 'kinds', '[]'::json, 'items', '[]'::json);
  end if;
  v_area := (select area_id from buildings where id = b);
  v_since := case when p_days is null
                  then (date_trunc('month', now() at time zone 'Asia/Baku') at time zone 'Asia/Baku')
                  else now() - make_interval(days => least(greatest(p_days, 1), 366)) end;
  with x as (
    select i.id, i.kind, i.scope, i.status, coalesce(i.weak, false) weak, i.created_at, i.resolved_at, i.confirm_count,
           least(case when i.status = 'resolved' then coalesce(i.resolved_at, i.last_report_at, i.created_at) else now() end,
                 i.created_at + interval '72 hours') end_at,
           (select count(distinct r.user_id) from incident_reports r join profiles p on p.id = r.user_id
             where r.incident_id = i.id and r.type = 'down' and p.building_id = b) same_building
      from incidents i
     where i.created_at >= v_since
       and i.kind <> 'diger'
       and i.status in ('active', 'resolved')
       and (i.scope = 'global' or (i.scope = 'area' and i.area_id = v_area) or (i.scope = 'building' and i.building_id = b))
  )
  select json_build_object(
    'building_id', b,
    'building', (select name from buildings where id = b),
    'area', (select name from areas where id = v_area),
    'since', v_since,
    'total_n', (select count(*) from x),
    'total_minutes', (select coalesce(sum(greatest(0, extract(epoch from end_at - created_at) / 60)), 0)::int from x),
    'kinds', (select coalesce(json_agg(json_build_object('kind', kind, 'n', n, 'minutes', m) order by n desc, m desc), '[]'::json)
                from (select kind, count(*) n, coalesce(sum(greatest(0, extract(epoch from end_at - created_at) / 60)), 0)::int m
                        from x group by kind) k),
    'items', (select coalesce(json_agg(json_build_object(
                  'id', id, 'kind', kind, 'scope', scope, 'status', status, 'weak', weak, 'created_at', created_at,
                  'resolved_at', resolved_at, 'minutes', greatest(0, extract(epoch from end_at - created_at) / 60)::int,
                  'confirm_count', confirm_count, 'same_building', same_building) order by created_at desc), '[]'::json)
                from (select * from x order by created_at desc limit 100) y),
    'office', json_build_object('name', coalesce(nullif(v_cfg ->> 'office_name', ''), 'MİDA idarəsi'),
                                'phone', nullif(trim(coalesce(v_cfg ->> 'office_phone', '')), '')),
    -- rəsmi qurumların nömrəsi — yalnız telefon kitabçasında varsa
    'phones', (select coalesce(json_agg(json_build_object('kind', q.k, 'name', pb.name, 'phone', pb.phone)), '[]'::json)
                 from (values ('su', 'azərsu', 'azersu'), ('isiq', 'azərişıq', 'azerishiq'), ('qaz', 'azəriqaz', 'azeriqaz')) q(k, a, b2)
                 cross join lateral (select name, phone from phonebook
                                      where is_active and (name ilike '%' || q.a || '%' or name ilike '%' || q.b2 || '%')
                                      order by id limit 1) pb)
  ) into v;
  return v;
end $$;
grant execute on function public.building_outage_history(integer, integer) to authenticated;

-- ───────────────────────── 6) admin «Bu həftə» ─────────────────────────
create or replace function public.admin_week()
returns json
language plpgsql
stable security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return json_build_object(
    'active_7d', (select count(distinct user_id) from app_opens where at > now() - interval '7 days'),
    'active_prev', (select count(distinct user_id) from app_opens where at > now() - interval '14 days' and at <= now() - interval '7 days'),
    'active_today', (select count(distinct user_id) from app_opens where at > date_trunc('day', now() at time zone 'Asia/Baku') at time zone 'Asia/Baku'),
    'new_users', (select count(*) from profiles where created_at > now() - interval '7 days'),
    'users', (select count(*) from profiles where status = 'active'),
    'residents_pending', (select count(*) from profiles where not coalesce(resident_ok, false) and status = 'active' and role not in ('admin', 'superadmin')),
    'resident_review', public.auto_on('resident_review'),
    'requests_unanswered', (select count(*) from service_requests where status = 'open' and coalesce(offers_count, 0) = 0),
    'requests_list', (select coalesce(json_agg(json_build_object('id', id, 'title', title, 'created_at', created_at) order by created_at), '[]'::json)
                        from (select id, title, created_at from service_requests where status = 'open' and coalesce(offers_count, 0) = 0
                               order by created_at limit 5) t),
    'partners_pending', (select count(*) from partner_applications where status = 'pending'),
    'partners_list', (select coalesce(json_agg(json_build_object('id', id, 'name', name, 'category', category, 'created_at', created_at) order by created_at), '[]'::json)
                        from (select id, name, category, created_at from partner_applications where status = 'pending' order by created_at limit 5) t),
    'asst_unanswered', (select count(*) from ai_unanswered where status = 'open'),
    'asst_list', (select coalesce(json_agg(json_build_object('id', id, 'text', left(text, 140), 'created_at', created_at) order by created_at desc), '[]'::json)
                    from (select id, text, created_at from ai_unanswered where status = 'open' order by created_at desc limit 5) t),
    'problems_new', (select count(*) from incidents where created_at > now() - interval '7 days' and status not in ('rejected', 'archived')),
    'problems_active', (select count(*) from incidents where status = 'active'),
    'problems_pending', (select count(*) from incidents where status = 'pending'),
    'problems_kinds', (select coalesce(json_agg(json_build_object('kind', kind, 'n', n) order by n desc), '[]'::json)
                         from (select kind, count(*) n from incidents where created_at > now() - interval '7 days'
                                 and status not in ('rejected', 'archived') group by kind) t),
    'posts_pending', (select count(*) from posts where status = 'pending'),
    'listings_pending', (select count(*) from listings where status = 'pending'),
    'posts_week', (select count(*) from posts where created_at > now() - interval '7 days'));
end $$;
grant execute on function public.admin_week() to authenticated;

-- ───────────────────────── 7) gündəlik xülasə + gecə rejimi ─────────────────────────
-- Bildiriş siyahısına (notifications) hər şey əvvəlki kimi düşür — yalnız TELEFONA push saxlanılır.
create table if not exists public.notif_held (
  notification_id bigint primary key references public.notifications(id) on delete cascade,
  user_id uuid not null,
  release_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists notif_held_release_idx on public.notif_held(release_at);
alter table public.notif_held enable row level security;   -- yalnız server funksiyaları oxuyur/yazır

-- təcili: kəsintilər, mesajlar, öz sifariş/sorğularınız, xatırlatmalar, sistem/bonus/əlaqə, elanlar, heyvan, bina sualları
-- təcili OLMAYAN (xülasəyə düşə bilən): icma, sorğu, partnyor aksiyası, əmlak/avto elanı — öz paylaşımınıza aid olanlar istisna
create or replace function public.notif_urgent(p_user uuid, p_cat text, p_data jsonb)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  select not (p_cat in ('community', 'poll', 'partner', 'estate'))
      or coalesce((p_data ->> 'urgent')::boolean, false)
      or (p_data ->> 'screen' = 'post' and (p_data ->> 'id') ~ '^\d+$'
          and exists (select 1 from posts where id = (p_data ->> 'id')::bigint and author_id = p_user))
      or (p_data ->> 'screen' = 'poll' and (p_data ->> 'id') ~ '^\d+$'
          and exists (select 1 from polls where id = (p_data ->> 'id')::bigint and created_by = p_user));
$$;

-- null → indi göndər; əks halda push bu vaxta qədər saxlanılır
create or replace function public.notif_hold_until(p_prefs jsonb)
returns timestamptz
language plpgsql
stable security definer
set search_path = public
as $$
declare v_h int := least(23, greatest(0, public.auto_num('notif_digest_hour', 19)));
        v_day timestamp := date_trunc('day', now() at time zone 'Asia/Baku');
        v_t timestamptz;
begin
  if coalesce((p_prefs ->> 'digest')::boolean, true) then
    v_t := (v_day + make_interval(hours => v_h)) at time zone 'Asia/Baku';
    if v_t <= now() then v_t := v_t + interval '1 day'; end if;
    return v_t;
  end if;
  if coalesce((p_prefs ->> 'night')::boolean, true) and public.quiet_now() then
    v_t := (v_day + make_interval(hours => least(23, greatest(0, public.auto_num('quiet_to', 8))))) at time zone 'Asia/Baku';
    if v_t <= now() then v_t := v_t + interval '1 day'; end if;
    return v_t;
  end if;
  return null;
end $$;

-- push_notification: əvvəlki ilə eynidir, yalnız əvvəlinə «saxla» addımı əlavə olundu (notif_digest açıq olanda)
create or replace function public.push_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare msgs jsonb; v_badge int; v_prefs jsonb; v_cat text := public.notif_cat(coalesce(new.data, '{}'::jsonb));
        v_silent boolean; v_h int := extract(hour from now() at time zone 'Asia/Baku'); qf int; qt int; v_hold timestamptz;
begin
  select coalesce(notif_prefs, '{}'::jsonb) into v_prefs from profiles where id = new.user_id;
  -- gündəlik xülasə / gecə rejimi — yalnız admin açıbsa və bildiriş təcili deyilsə
  if new.read_at is null and public.auto_on('notif_digest') then
    begin
      if not public.notif_urgent(new.user_id, v_cat, coalesce(new.data, '{}'::jsonb)) then
        v_hold := public.notif_hold_until(v_prefs);
        if v_hold is not null then
          insert into notif_held(notification_id, user_id, release_at) values (new.id, new.user_id, v_hold)
            on conflict (notification_id) do nothing;
          return new;
        end if;
      end if;
    exception when others then null;  -- nə olursa olsun, bildiriş adi qaydada getsin
    end;
  end if;
  qf := nullif(v_prefs->>'quiet_from', '')::int; qt := nullif(v_prefs->>'quiet_to', '')::int;
  v_silent := coalesce((v_prefs->>(v_cat || ':silent'))::boolean, false)
           or (coalesce((v_prefs->>'quiet')::boolean, false) and qf is not null and qt is not null and qf <> qt
               and case when qf > qt then v_h >= qf or v_h < qt else v_h >= qf and v_h < qt end);
  -- ikon üzərindəki say: oxunmamış bildirişlər + oxunmamış söhbətlər (mesajlar bildiriş siyahısına düşmür)
  v_badge := public.user_badge(new.user_id);
  select jsonb_agg(jsonb_build_object('to', token, 'title', new.title, 'body', new.body, 'data', new.data,
                                      'sound', case when v_silent then null else 'default' end,
                                      'channelId', case when v_silent then 'silent' else 'default' end,
                                      'priority', case when v_silent then 'normal' else 'high' end,
                                      'badge', least(v_badge, 99))
                   || case when v_cat = 'hall' then jsonb_build_object('categoryId', 'hall') when new.data->>'act' = 'rem' then jsonb_build_object('categoryId', 'rem') else '{}'::jsonb end)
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

-- vaxtı çatan saxlanmış push-ları göndər: 1 bildiriş — olduğu kimi, çox — bir xülasə.
-- Artıq oxunmuş bildirişlər üçün push getmir. Rejim söndürülsə də, növbədə qalanlar buradan çıxır.
create or replace function public.notif_digest_flush()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare r record; n int := 0; msgs jsonb; v_badge int; v_title text; v_body text; v_data jsonb;
begin
  for r in
    with due as (
      delete from notif_held h where h.release_at <= now() or not public.auto_on('notif_digest')
      returning h.user_id, h.notification_id
    )
    select d.user_id, count(*)::int cnt,
           array_agg(x.title order by x.created_at desc) titles,
           (array_agg(x.body order by x.created_at desc))[1] body1,
           (array_agg(x.data order by x.created_at desc))[1] data1
      from due d join notifications x on x.id = d.notification_id and x.read_at is null
     group by d.user_id
  loop
    if r.cnt = 1 then
      v_title := r.titles[1]; v_body := coalesce(r.body1, ''); v_data := coalesce(r.data1, '{}'::jsonb);
    else
      v_title := '🔔 Bu gün ' || r.cnt || ' yeni bildiriş';
      v_body := array_to_string(r.titles[1:3], ' · ') || case when r.cnt > 3 then ' və s.' else '' end;
      v_data := jsonb_build_object('screen', 'go', 'route', '/notifications', 'cat', 'system', 'digest', true);
    end if;
    v_badge := public.user_badge(r.user_id);
    select jsonb_agg(jsonb_build_object('to', token, 'title', v_title, 'body', v_body, 'data', v_data,
                                        'sound', 'default', 'channelId', 'default', 'priority', 'normal',
                                        'badge', least(v_badge, 99)))
      into msgs from push_tokens where user_id = r.user_id;
    if msgs is not null then
      begin
        perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs,
          headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb);
        n := n + 1;
      exception when others then null;
      end;
    end if;
  end loop;
  -- köhnəlmiş (2 gündən çox) qalıqlar
  delete from notif_held where created_at < now() - interval '2 days';
  return n;
end $$;

do $$
begin
  perform cron.schedule('mida_notif_digest', '*/10 * * * *', 'select public.notif_digest_flush()');
exception when others then raise notice 'cron.schedule alınmadı: %', sqlerrm;
end $$;
