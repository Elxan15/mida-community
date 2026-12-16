-- 0088: Admin jurnalı — bir yerdə: adminlər nə etdi, sakinlər nə etdi, sifarişlər, xidmətlər, kart, partnyorlar,
--       heyvanlar, tədbirlər, silinənlər, avtomat qərarlar. Köhnə admin_activity / admin_journal toxunulmur (köhnə tətbiq üçün).
-- actor: 'admin' | 'user' | 'system';  area: inc, bq, post, listing, svc, order, other, user, admin
-- Şəxsi mesajlar və silinənlər yalnız baş admin üçün (mesajın mətni heç kimə göstərilmir).
create or replace function public.admin_audit(p_limit int default 400, p_days int default 30)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 90)));
        v_super boolean := public.is_superadmin(); r json;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  with ev as (
    -- ── sakinlər: problemlər, suallar, icma, elanlar ──
    select r.created_at at, r.user_id who, 'user' actor, 'inc' area, case r.type when 'down' then '⚠️' else '✅' end icon,
           case r.type when 'down' then case when r.user_id = i.created_by and r.created_at - i.created_at < interval '5 seconds' then 'problem bildirdi' else '"Məndə də" dedi' end
                else '"gəldi / həll olundu" dedi' end || ': ' || coalesce(i.title, i.kind) txt, 'incident' scr, i.id::text ref
      from incident_reports r join incidents i on i.id = r.incident_id where r.created_at > v_from
    union all
    select c.created_at, c.user_id, 'user', 'inc', '💬', 'problemə şərh yazdı: ' || left(c.body, 120), 'incident', c.incident_id::text
      from incident_comments c where c.created_at > v_from
    union all
    select q.created_at, q.author_id, 'user', 'bq', '🏢', 'binaya soruşdu: ' || q.question || coalesce(' (' || array_length(q.building_ids, 1) || ' bina)', ''), 'bq', q.id::text
      from building_questions q where q.created_at > v_from
    union all
    select a.created_at, a.user_id, 'user', 'bq', case when a.answer then '👍' else '👎' end, 'cavab verdi: ' || left(q.question, 80) || coalesce(' — ' || left(a.comment, 80), ''), 'bq', q.id::text
      from building_answers a join building_questions q on q.id = a.question_id where a.created_at > v_from
    union all
    select p.created_at, p.author_id, 'user', 'post', '📣', 'icmada paylaşdı (' || p.kind || '): ' || left(coalesce(nullif(p.title, ''), p.body), 120), 'post', p.id::text
      from posts p where p.created_at > v_from
    union all
    select c.created_at, c.user_id, 'user', 'post', '💬', 'paylaşıma şərh yazdı: ' || left(c.body, 120), 'post', c.post_id::text
      from post_comments c where c.created_at > v_from
    union all
    select l.created_at, l.owner_id, 'user', 'listing', '🏠', 'elan yerləşdirdi: ' || left(coalesce(nullif(l.title, ''), l.kind || ' ' || coalesce(l.deal, '')), 100) || ' [' || l.status || ']', 'listing', l.id::text
      from listings l where l.created_at > v_from
    -- ── xidmətlər ──
    union all
    select s.created_at, s.customer_id, 'user', 'svc', '🧰', 'xidmət sorğusu göndərdi: ' || left(s.title, 100) || case when s.target_pro is not null then ' → ' || coalesce((select full_name from profiles where id = s.target_pro), '') else ' (hamıya)' end || ' [' || s.status || ']', 'request', s.id::text
      from service_requests s where s.created_at > v_from
    union all
    select o.created_at, o.pro_id, 'user', 'svc', '💼', 'xidmət təklifi verdi' || coalesce(': ' || o.price || ' AZN', '') || ' → ' || coalesce((select title from service_requests where id = o.request_id), ''), 'request', o.request_id::text
      from service_offers o where o.created_at > v_from
    union all
    select p.created_at, p.user_id, 'user', 'svc', '🛠', 'xidmət göstərən kimi qeydiyyatdan keçdi' || coalesce(': ' || nullif(p.title, ''), '') || ' [' || p.status || ']', 'pro', p.user_id::text
      from pros p where p.created_at > v_from
    -- ── sifarişlər, partnyorlar, kart ──
    union all
    select o.created_at, o.customer_id, 'user', 'order', '🛍', 'sifariş verdi → ' || coalesce((select name from places where id = o.place_id), '?') || coalesce(' · ' || o.total || ' AZN', '') || ' [' || o.status || ']', 'order', o.id::text
      from orders o where o.created_at > v_from
    union all
    select o.delivered_at, coalesce(o.handled_by, (select owner_id from places where id = o.place_id)), 'user', 'order', '📦', 'sifarişi təhvil verdi → ' || coalesce((select full_name from profiles where id = o.customer_id), '') || ' · ' || coalesce((select name from places where id = o.place_id), ''), 'order', o.id::text
      from orders o where o.delivered_at > v_from
    union all
    select c.created_at, c.user_id, 'user', 'order', '💳', 'sakin kartını oxutdu → ' || coalesce((select name from places where id = c.place_id), '?') || coalesce(' · ' || c.amount || ' AZN', '') || coalesce(' · +' || nullif(c.points, 0) || ' bonus', ''), 'place', c.place_id::text
      from card_scans c where c.created_at > v_from
    union all
    select a.created_at, a.user_id, 'user', 'order', '🤝', 'partnyorluq müraciəti göndərdi: ' || coalesce(a.name, '') || ' [' || a.status || ']', 'admin_partners', a.id::text
      from partner_applications a where a.created_at > v_from
    union all
    select r.created_at, r.user_id, 'user', 'order', '⭐', 'obyektə rəy yazdı (' || r.stars || '★) → ' || coalesce((select name from places where id = r.place_id), '') || coalesce(': ' || left(r.body, 80), ''), 'place', r.place_id::text
      from place_reviews r where r.created_at > v_from
    -- ── heyvanlar, tədbirlər, yolüstü, sorğu, nömrə, qeydiyyat ──
    union all
    select p.created_at, p.owner_id, 'user', 'other', '🐾', 'balaca sakin əlavə etdi: ' || p.name || coalesce(' (' || p.species || ')', ''), 'pet', p.id::text
      from pets p where p.created_at > v_from
    union all
    select a.created_at, a.created_by, 'user', 'other', '📢', case a.kind when 'lost' then 'itən heyvan elanı: ' when 'found' then 'tapılan heyvan elanı: ' else 'heyvan elanı: ' end || coalesce(a.name, a.species, '') || ' [' || a.status || ']', 'pet_alert', a.id::text
      from pet_alerts a where a.created_at > v_from
    union all
    select e.created_at, e.created_by, 'user', 'other', '🎈', 'tədbir ' || case when e.official then 'yaratdı' else 'təklif etdi' end || ': ' || left(e.title, 100) || ' [' || e.status || ']', 'event', e.id::text
      from events e where e.created_at > v_from
    union all
    select r.created_at, r.user_id, 'user', 'other', '🚗', 'yolüstü: ' || coalesce(r.from_text, '') || ' → ' || coalesce(r.to_text, ''), 'rides', r.id::text
      from rides r where r.created_at > v_from
    union all
    select c.created_at, c.from_id, 'user', 'other', '📇', 'nömrə istədi → ' || coalesce((select full_name from profiles where id = c.to_id), '') || ' [' || c.status || ']', null, null
      from contact_requests c where c.created_at > v_from
    union all
    select v.created_at, v.user_id, 'user', 'other', '🗳', 'sorğuda səs verdi', null, null from poll_votes v where v.created_at > v_from
    union all
    select p.created_at, p.id, 'user', 'user', '🆕', 'qeydiyyatdan keçdi' || coalesce(' — ' || (select name from buildings where id = p.building_id), ' — ' || p.building_text, ''), 'user', p.id::text
      from profiles p where p.created_at > v_from
    union all
    -- şəxsi mesajlar: yalnız baş admin görür, mətni GÖSTƏRİLMİR (kim kimə yazdı)
    select m.created_at, m.sender_id, 'user', 'other', '✉️', 'mesaj yazdı → ' || coalesce((select full_name from profiles where id = case when cv.a = m.sender_id then cv.b else cv.a end), ''), null, null
      from messages m join conversations cv on cv.id = m.conv_id where v_super and m.created_at > v_from
    -- ── adminlər və sistem ──
    union all
    select l.created_at, l.admin_id, case when l.admin_id is null then 'system' else 'admin' end, 'admin', '🛡',
           l.action || coalesce(' · ' || l.target, '') || coalesce(' · ' || left(nullif(l.details::text, '{}'), 120), ''), null, l.id::text
      from admin_log l where l.created_at > v_from and l.action not in ('estate_settings')
    union all
    select min(d.created_at), min(d.actor::text)::uuid, 'admin', 'admin', '🗑',
           'sildi: ' || string_agg(d.tbl || ' «' || left(coalesce(d.row_data->>'title', d.row_data->>'name', d.row_data->>'question', d.row_data->>'body', d.row_data->>'text', ''), 50) || '»', ', ')
             || case when max(d.restored_at) is not null then ' (geri qaytarılıb)' else '' end,
           'deleted', d.tx::text
      from deleted_rows d where v_super and d.created_at > v_from group by d.tx
    union all
    select a.created_at, null::uuid, 'system', 'admin', '⚙️', 'avtomat: ' || a.rule || coalesce(' · ' || left(a.note, 120), ''), null, a.ref::text
      from automation_log a where a.created_at > v_from
  )

  select coalesce(json_agg(x order by x.at desc), '[]'::json) into r from (
    select ev.at, ev.who, coalesce(nullif(trim(pr.full_name), ''), pr.phone, case when ev.actor = 'system' then 'Sistem' else '—' end) who_name,
           pr.role who_role, (select name from buildings where id = pr.building_id) who_building,
           -- admin öz adından sakin kimi də iş görə bilər: rolu admin olsa da, hərəkət növü saxlanılır
           ev.actor, ev.area, ev.icon, ev.txt, ev.scr, ev.ref
      from ev left join profiles pr on pr.id = ev.who
     where ev.at is not null
     order by ev.at desc limit greatest(20, least(coalesce(p_limit, 400), 1500))
  ) x;
  return json_build_object('from', v_from, 'super', v_super, 'items', r);
end $$;
revoke execute on function public.admin_audit(int, int) from public, anon;
grant execute on function public.admin_audit(int, int) to authenticated, service_role;
