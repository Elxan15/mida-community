-- 0047: «Ümumi icma» — kompleksin hamısının bir yerdə yazışdığı söhbət.
--  * mətn, səs, şəkil, «Kimdə var?» kartı, admin sorğusu, rəsmi (admin) mesajlar, sancaq, geri almaq
--  * link qadağası (admin aça bilər), yavaş rejim / söz növbəsi, susdurma, şikayət (3 → gizlənir)
--  * açar sözlərlə problem aşkarlama (az/latın/rus): «internet yoxdur» dalğası, kommunal panel
--  * @qonşu və @bina çağırışı, onlayn sayı, oxunmamış sayı, bildiriş (yığcam, 15 dəq-dən bir)
--  * admin mövzusu: aç (dəvətli/dəvətsiz), «mövzuya qayıdaq», bağla → nəticə kartı, ən faydalı fikir, statistika

create table if not exists hall_settings (
  complex_id int primary key references complexes(id) on delete cascade,
  enabled boolean not null default true,
  links boolean not null default false,
  slow_sec int not null default 0,
  wave_n int not null default 5,
  wave_min int not null default 15,
  notify_min int not null default 15,
  red_words text[] not null default '{}',
  green_words text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists hall_topics (
  id bigserial primary key,
  complex_id int not null references complexes(id) on delete cascade,
  title text not null,
  note text,
  created_by uuid references profiles(id) on delete set null,
  opened_at timestamptz not null default now(),
  closes_at timestamptz,
  closed_at timestamptz,
  invited int not null default 0,
  best_msg bigint,
  decision text
);
create index if not exists hall_topics_c on hall_topics(complex_id, opened_at desc);

create table if not exists hall_messages (
  id bigserial primary key,
  complex_id int not null references complexes(id) on delete cascade,
  sender_id uuid references profiles(id) on delete set null,
  kind text not null default 'text' check (kind in ('text','voice','photo','need','poll','notice','nudge','topic','topic_end','system')),
  body text,
  photos text[] not null default '{}',
  meta jsonb not null default '{}'::jsonb,
  reply_to bigint references hall_messages(id) on delete set null,
  mentions uuid[] not null default '{}',
  mention_buildings int[] not null default '{}',
  topic_id bigint references hall_topics(id) on delete set null,
  signal text,
  official boolean not null default false,
  reacts jsonb not null default '{}'::jsonb,
  pinned_at timestamptz,
  hidden_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists hall_messages_c on hall_messages(complex_id, id desc);
create index if not exists hall_messages_sig on hall_messages(complex_id, signal, created_at desc) where signal is not null;
create index if not exists hall_messages_topic on hall_messages(topic_id) where topic_id is not null;

create table if not exists hall_reactions (msg_id bigint references hall_messages(id) on delete cascade, user_id uuid references profiles(id) on delete cascade, emoji text not null, primary key (msg_id, user_id));
create table if not exists hall_reports (msg_id bigint references hall_messages(id) on delete cascade, user_id uuid references profiles(id) on delete cascade, reason text, created_at timestamptz not null default now(), primary key (msg_id, user_id));
create table if not exists hall_reads (complex_id int not null, user_id uuid not null references profiles(id) on delete cascade, last_read_id bigint not null default 0,
  seen_at timestamptz, notified_at timestamptz, primary key (complex_id, user_id));
create index if not exists hall_reads_seen on hall_reads(complex_id, seen_at desc);
create table if not exists hall_mutes (complex_id int not null, user_id uuid not null references profiles(id) on delete cascade, until timestamptz not null,
  by uuid, reason text, created_at timestamptz not null default now(), primary key (complex_id, user_id));
create table if not exists hall_votes (msg_id bigint references hall_messages(id) on delete cascade, user_id uuid references profiles(id) on delete cascade, opt int not null, primary key (msg_id, user_id));
create table if not exists hall_need_helps (msg_id bigint references hall_messages(id) on delete cascade, user_id uuid references profiles(id) on delete cascade, primary key (msg_id, user_id));
create table if not exists hall_waves (id bigserial primary key, complex_id int not null, kind text not null, started_at timestamptz not null default now(),
  ended_at timestamptz, peak int not null default 0);
create index if not exists hall_waves_open on hall_waves(complex_id, kind) where ended_at is null;
create table if not exists hall_wave_joins (wave_id bigint references hall_waves(id) on delete cascade, user_id uuid references profiles(id) on delete cascade, at timestamptz not null default now(), primary key (wave_id, user_id));

alter table hall_settings enable row level security;
alter table hall_topics enable row level security;
alter table hall_messages enable row level security;
alter table hall_reactions enable row level security;
alter table hall_reports enable row level security;
alter table hall_reads enable row level security;
alter table hall_mutes enable row level security;
alter table hall_votes enable row level security;
alter table hall_need_helps enable row level security;
alter table hall_waves enable row level security;
alter table hall_wave_joins enable row level security;

-- realtime üçün: öz kompleksinin mesajlarını oxuya bilər (yazmaq yalnız funksiyalarla)
drop policy if exists hall_messages_read on hall_messages;
create policy hall_messages_read on hall_messages for select to authenticated
  using (public.is_admin() or complex_id = (select p.complex_id from profiles p where p.id = auth.uid() and p.status = 'active'));
drop policy if exists hall_topics_read on hall_topics;
create policy hall_topics_read on hall_topics for select to authenticated
  using (public.is_admin() or complex_id = (select p.complex_id from profiles p where p.id = auth.uid()));
do $$ begin
  begin alter publication supabase_realtime add table hall_messages; exception when others then null; end;
  begin alter publication supabase_realtime add table hall_topics; exception when others then null; end;
end $$;

-- ───────── köməkçilər ─────────
create or replace function public.hall_cfg(p_complex int) returns hall_settings
language plpgsql security definer set search_path = public as $$
declare s hall_settings;
begin
  select * into s from hall_settings where complex_id = p_complex;
  if s.complex_id is null then
    insert into hall_settings(complex_id) values (p_complex) on conflict do nothing;
    select * into s from hall_settings where complex_id = p_complex;
  end if;
  return s;
end $$;

-- hansı kompleks: sakin üçün özününkü, admin üçün seçdiyi (yoxdursa özününkü / ilk)
create or replace function public.hall_cx(p_complex int default null) returns int
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() and p_complex is not null then p_complex
              else coalesce((select complex_id from profiles where id = auth.uid()),
                            case when public.is_admin() then (select id from complexes where is_active order by sort_order, id limit 1) end) end;
$$;

-- mətni sadələşdir: azərbaycan hərfləri → latın, kiçik hərf
create or replace function public.hall_norm(t text) returns text
language sql immutable as $$
  select lower(translate(coalesce(t, ''), 'ƏəIıİÖöÜüĞğŞşÇç', 'eeiiioouuggsscc'));
$$;

-- «internet yoxdur» → 'internet:down', «qaz gəldi» → 'qaz:up'
create or replace function public.hall_detect(t text) returns text
language plpgsql immutable as $$
declare n text := ' ' || public.hall_norm(t) || ' '; k text; d boolean; u boolean;
begin
  k := case
    when n ~ '(internet|inet|wifi|wi-fi|vayfay|vay-fay|интернет|инет|вайфай|вай-фай)' then 'internet'
    when n ~ '(isiq|elektrik|svet|свет|электр)' then 'isiq'
    when n ~ '([^a-z]qaz|[^a-z]gaz|газ)' then 'qaz'
    when n ~ '([^a-z]su[^a-z]|[^a-z]suy|[^a-z]sular|вод)' then 'su'
    when n ~ '([^a-z]lift|лифт)' then 'lift'
    when n ~ '(istilik|kombi|batareya|radiator|отоплен|батаре)' then 'istilik'
    else null end;
  if k is null then return null; end if;
  d := n ~ '(yox|kesil|kesib|getdi|gelmir|gelmedi|gelmeyib|islemir|islemeyib|zeif|xarab|qeza|sondu|sonub|kesik|пропал|нет |нету|отключ|не работ|не ид|слаб|выключ|авари)';
  u := n ~ '(geldi|gelib|qayitdi|verdiler|verildi|acdilar|acildi|isleyir|isledi|yandi|duzeldi|пришл|пришёл|дали|включ|появил|заработ|починил|вернул)';
  if d then return k || ':down'; end if;
  if u and n !~ '\?' then return k || ':up'; end if;
  return null;
end $$;

create or replace function public.hall_has_link(t text) returns boolean
language sql immutable as $$
  select coalesce(t, '') ~* '(https?://|www\.|t\.me/|wa\.me/|[a-z0-9-]+\.(com|az|ru|net|org|info|io|me|ly|link|xyz|tk|shop|site|online|app|biz|club|top|tr|ua)([/\s]|$))';
$$;

-- ───────── dalğa: 5+ fərqli adam 15 dəq ərzində eyni problemi yazır ─────────
create or replace function public.hall_wave_check(p_complex int, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare s hall_settings := public.hall_cfg(p_complex); w hall_waves; n int; v_admins uuid[];
begin
  select * into w from hall_waves where complex_id = p_complex and kind = p_kind and ended_at is null order by id desc limit 1;
  if w.id is null then
    select count(distinct sender_id) into n from hall_messages
     where complex_id = p_complex and signal = p_kind || ':down' and deleted_at is null
       and created_at > now() - make_interval(mins => s.wave_min);
    if n >= s.wave_n then
      insert into hall_waves(complex_id, kind, peak) values (p_complex, p_kind, n) returning * into w;
      insert into hall_wave_joins(wave_id, user_id)
        select distinct w.id, sender_id from hall_messages
         where complex_id = p_complex and signal = p_kind || ':down' and sender_id is not null
           and created_at > now() - make_interval(mins => s.wave_min)
        on conflict do nothing;
      select array_agg(id) into v_admins from profiles where role in ('admin','superadmin') and status = 'active';
      perform public.notify_users(v_admins, '⚠️ İcmada problem dalğası',
        n || ' nəfər eyni anda yazır: ' || p_kind || ' — yoxlayın',
        jsonb_build_object('screen', 'hall', 'cat', 'system'));
    end if;
  else
    select count(*) into n from hall_wave_joins where wave_id = w.id;
    update hall_waves set peak = greatest(peak, n) where id = w.id;
  end if;
end $$;

create or replace function public.hall_wave_close(p_complex int, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare w hall_waves; n int;
begin
  select * into w from hall_waves where complex_id = p_complex and kind = p_kind and ended_at is null order by id desc limit 1;
  if w.id is null then return; end if;
  select count(distinct sender_id) into n from hall_messages
   where complex_id = p_complex and signal = p_kind || ':up' and created_at > w.started_at and deleted_at is null;
  if n >= 2 or public.is_admin() then update hall_waves set ended_at = now() where id = w.id; end if;
end $$;

-- ───────── göndərmək ─────────
create or replace function public.hall_send(p_kind text, p_body text, p_photos text[] default '{}', p_meta jsonb default '{}'::jsonb,
  p_reply bigint default null, p_mentions uuid[] default '{}', p_buildings int[] default '{}', p_complex int default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare me profiles; cx int := public.hall_cx(p_complex); s hall_settings; v_admin boolean := public.is_admin();
        v_id bigint; v_sig text; v_topic hall_topics; v_last timestamptz; v_n int; v_body text := nullif(trim(coalesce(p_body, '')), '');
        v_mu uuid[]; v_bu int[]; v_meta jsonb := coalesce(p_meta, '{}'::jsonb); v_until timestamptz; v_kind text := coalesce(p_kind, 'text');
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Daxil olun'; end if;
  if cx is null then raise exception 'Kompleksiniz seçilməyib'; end if;
  s := public.hall_cfg(cx);
  if not s.enabled and not v_admin then raise exception 'İcma söhbəti hazırda bağlıdır'; end if;
  select until into v_until from hall_mutes where complex_id = cx and user_id = me.id and until > now();
  if v_until is not null and not v_admin then
    raise exception 'Admin sizi % -dək susdurub', to_char(v_until at time zone 'Asia/Baku', 'HH24:MI DD.MM');
  end if;
  if v_kind not in ('text','voice','photo','need','poll','nudge','notice') then raise exception 'Bu növ mesaj olmaz'; end if;
  if v_kind in ('poll','nudge','notice') and not v_admin then raise exception 'Yalnız admin'; end if;
  if v_kind = 'text' and v_body is null then raise exception 'Mesaj boşdur'; end if;
  if length(coalesce(v_body, '')) > 2000 then raise exception 'Mesaj çox uzundur'; end if;
  if v_kind = 'voice' and coalesce(v_meta->>'url', '') !~ '^https://' then raise exception 'Səs faylı yoxdur'; end if;
  if v_kind = 'photo' and coalesce(array_length(p_photos, 1), 0) = 0 then raise exception 'Şəkil yoxdur'; end if;
  if v_kind = 'need' and v_body is null then raise exception 'Nə lazım olduğunu yazın'; end if;
  if v_kind = 'poll' then
    if jsonb_array_length(coalesce(v_meta->'opts', '[]'::jsonb)) < 2 then raise exception 'Ən azı 2 variant'; end if;
    v_meta := v_meta || jsonb_build_object('votes', (select jsonb_agg(0) from jsonb_array_elements(v_meta->'opts')));
  end if;
  if not v_admin then
    if not s.links and (public.hall_has_link(v_body) or public.hall_has_link(v_meta->>'q')) then
      raise exception 'Linklərə icazə yoxdur';
    end if;
    -- spam: dəqiqədə 6-dan çox olmaz
    select count(*) into v_n from hall_messages where complex_id = cx and sender_id = me.id and created_at > now() - interval '1 minute';
    if v_n >= 6 then raise exception 'Çox tez yazırsınız — bir az gözləyin'; end if;
    if s.slow_sec > 0 then
      select max(created_at) into v_last from hall_messages where complex_id = cx and sender_id = me.id and deleted_at is null;
      if v_last is not null and v_last > now() - make_interval(secs => s.slow_sec) then
        raise exception 'Söz növbəsi: % saniyədən sonra yaza bilərsiniz',
          ceil(extract(epoch from (v_last + make_interval(secs => s.slow_sec) - now())))::int;
      end if;
    end if;
  end if;
  if v_kind = 'need' then v_meta := v_meta || jsonb_build_object('until', now() + interval '24 hours', 'helpers', 0); end if;
  -- yalnız bu kompleksin adamları / binaları
  select coalesce(array_agg(distinct p.id), '{}') into v_mu from profiles p where p.id = any(coalesce(p_mentions, '{}')) and p.complex_id = cx and p.id <> me.id;
  select coalesce(array_agg(distinct b.id), '{}') into v_bu from buildings b where b.id = any(coalesce(p_buildings, '{}')) and b.complex_id = cx;
  if array_length(v_bu, 1) > 0 and not v_admin and exists (
       select 1 from hall_messages where complex_id = cx and sender_id = me.id and mention_buildings <> '{}' and created_at > now() - interval '30 minutes') then
    raise exception 'Binaya çağırış 30 dəqiqədə bir dəfə olar';
  end if;
  select * into v_topic from hall_topics where complex_id = cx and closed_at is null order by id desc limit 1;
  v_sig := case when v_kind = 'text' then public.hall_detect(v_body) end;
  insert into hall_messages(complex_id, sender_id, kind, body, photos, meta, reply_to, mentions, mention_buildings, topic_id, signal, official)
  values (cx, me.id, v_kind, v_body, coalesce(p_photos, '{}'), v_meta,
          (select id from hall_messages where id = p_reply and complex_id = cx), v_mu, v_bu,
          case when v_kind in ('text','voice','photo','poll') then v_topic.id end, v_sig, v_admin)
  returning id into v_id;
  insert into hall_reads(complex_id, user_id, last_read_id, seen_at) values (cx, me.id, v_id, now())
    on conflict (complex_id, user_id) do update set last_read_id = greatest(hall_reads.last_read_id, v_id), seen_at = now();
  if v_sig like '%:down' then perform public.hall_wave_check(cx, split_part(v_sig, ':', 1)); end if;
  if v_sig like '%:up' then perform public.hall_wave_close(cx, split_part(v_sig, ':', 1)); end if;
  perform public.hall_notify(v_id);
  return v_id;
end $$;

-- bildirişlər: çağırılanlar hər dəfə; qalanlar yığcam (notify_min dəqiqədən bir), hazırda söhbətdə olanlara yox.
-- Başlıqlar istifadəçinin dilində (az / ru).
create or replace function public.hall_push(p_users uuid[], p_az text, p_ru text, p_m hall_messages, p_name text, p_cat text) returns void
language plpgsql security definer set search_path = public as $$
declare v_az uuid[]; v_ru uuid[]; b_az text; b_ru text;
begin
  if p_users is null or array_length(p_users, 1) is null then return; end if;
  select array_agg(id) filter (where coalesce(lang, 'az') <> 'ru'), array_agg(id) filter (where lang = 'ru') into v_az, v_ru
    from profiles where id = any(p_users);
  b_az := left(coalesce(p_name, 'Qonşu') || ': ' || case p_m.kind when 'voice' then '🎤 Səsli mesaj' when 'photo' then '📷 Şəkil' || coalesce(' · ' || p_m.body, '')
     when 'need' then '🙋 Kimdə var: ' || coalesce(p_m.body, '') when 'poll' then '🗳 Sorğu: ' || coalesce(p_m.meta->>'q', '') else coalesce(p_m.body, '') end, 160);
  b_ru := left(coalesce(p_name, 'Сосед') || ': ' || case p_m.kind when 'voice' then '🎤 Голосовое сообщение' when 'photo' then '📷 Фото' || coalesce(' · ' || p_m.body, '')
     when 'need' then '🙋 У кого есть: ' || coalesce(p_m.body, '') when 'poll' then '🗳 Опрос: ' || coalesce(p_m.meta->>'q', '') else coalesce(p_m.body, '') end, 160);
  if v_az is not null then perform public.notify_users(v_az, p_az, b_az, jsonb_build_object('screen', 'hall', 'id', p_m.id, 'cat', p_cat)); end if;
  if v_ru is not null then perform public.notify_users(v_ru, p_ru, b_ru, jsonb_build_object('screen', 'hall', 'id', p_m.id, 'cat', p_cat)); end if;
end $$;

create or replace function public.hall_notify(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m hall_messages; s hall_settings; v_name text; v_users uuid[];
begin
  select * into m from hall_messages where id = p_id;
  if m.id is null then return; end if;
  s := public.hall_cfg(m.complex_id);
  select full_name into v_name from profiles where id = m.sender_id;
  if array_length(m.mentions, 1) > 0 then
    perform public.hall_push(m.mentions, '📣 Sizi icmada çağırdılar', '📣 Вас упомянули в чате соседей', m, v_name, 'message');
  end if;
  if array_length(m.mention_buildings, 1) > 0 then
    select array_agg(id) into v_users from profiles where complex_id = m.complex_id and building_id = any(m.mention_buildings)
       and status = 'active' and id <> coalesce(m.sender_id, '00000000-0000-0000-0000-000000000000'::uuid) and not (id = any(m.mentions));
    perform public.hall_push(v_users, '📣 Binanıza müraciət', '📣 Обращение к вашему дому', m, v_name, 'hall');
  end if;
  -- ümumi (yığcam) bildiriş
  select array_agg(p.id) into v_users from profiles p
    left join hall_reads r on r.complex_id = m.complex_id and r.user_id = p.id
   where p.complex_id = m.complex_id and p.status = 'active' and p.id <> coalesce(m.sender_id, '00000000-0000-0000-0000-000000000000'::uuid)
     and not (p.id = any(m.mentions))
     and (array_length(m.mention_buildings, 1) is null or p.building_id is null or not (p.building_id = any(m.mention_buildings)))
     and coalesce((p.notif_prefs->>'hall')::boolean, true)
     and (r.seen_at is null or r.seen_at < now() - interval '3 minutes')
     and (r.notified_at is null or r.notified_at < now() - make_interval(mins => greatest(s.notify_min, 1)) or m.official);
  if v_users is not null then
    perform public.hall_push(v_users, case when m.official then '🏷 İcma — rəsmi' else '🏘 Ümumi icma' end,
                             case when m.official then '🏷 Чат соседей — официально' else '🏘 Общий чат соседей' end, m, v_name, 'hall');
    insert into hall_reads(complex_id, user_id, notified_at) select m.complex_id, u, now() from unnest(v_users) u
      on conflict (complex_id, user_id) do update set notified_at = now();
  end if;
end $$;

-- ───────── oxumaq ─────────
create or replace function public.hall_row(m hall_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(m) - 'mentions' - 'mention_buildings' || jsonb_build_object(
    'body', case when m.deleted_at is not null then null when m.hidden_at is not null and not public.is_admin() then null else m.body end,
    'photos', case when m.deleted_at is not null or (m.hidden_at is not null and not public.is_admin()) then '[]'::jsonb else to_jsonb(m.photos) end,
    'name', p.full_name, 'avatar', p.avatar_url, 'frame', p.frame, 'building', coalesce(b.name, p.building_text),
    'mine_react', (select emoji from hall_reactions where msg_id = m.id and user_id = auth.uid()),
    'mine_vote', (select opt from hall_votes where msg_id = m.id and user_id = auth.uid()),
    'reported', exists (select 1 from hall_reports where msg_id = m.id and user_id = auth.uid()),
    'reports', case when public.is_admin() then (select count(*) from hall_reports where msg_id = m.id) end,
    'mention_me', auth.uid() = any(m.mentions) or exists (select 1 from profiles me where me.id = auth.uid() and me.building_id = any(m.mention_buildings)),
    'reply', (select jsonb_build_object('id', r.id, 'name', rp.full_name, 'body', case when r.deleted_at is null then left(coalesce(r.body, case r.kind when 'voice' then '🎤' when 'photo' then '📷' else '' end), 120) end)
                from hall_messages r left join profiles rp on rp.id = r.sender_id where r.id = m.reply_to))
  from profiles p left join buildings b on b.id = p.building_id where p.id = m.sender_id
  union all select to_jsonb(m) - 'mentions' - 'mention_buildings' where m.sender_id is null
  limit 1;
$$;

create or replace function public.hall_feed(p_before bigint default null, p_limit int default 40, p_complex int default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex);
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  return coalesce((select jsonb_agg(public.hall_row(m) order by m.id desc) from (
    select * from hall_messages where complex_id = cx and (p_before is null or id < p_before)
       and (deleted_at is null or deleted_at > now() - interval '2 days')
     order by id desc limit least(greatest(p_limit, 1), 100)) m), '[]'::jsonb);
end $$;

create or replace function public.hall_one(p_id bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.hall_row(m) from hall_messages m where m.id = p_id and m.complex_id = public.hall_cx(m.complex_id);
$$;

-- ekranın yuxarısı: parametrlər, mövzu, sancaqlar, dalğalar, kommunal panel, onlayn, oxunmamış
create or replace function public.hall_info(p_complex int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex); s hall_settings; me profiles; t hall_topics; v_util jsonb := '[]'::jsonb; k text; v_inc incidents;
        v_wave hall_waves; v_up timestamptz; v_n int; v_read bigint;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Daxil olun'; end if;
  s := public.hall_cfg(cx);
  select * into t from hall_topics where complex_id = cx and closed_at is null order by id desc limit 1;
  if t.id is not null and t.closes_at is not null and t.closes_at < now() then
    perform public.hall_topic_close_sys(t.id); t := null;
  end if;
  foreach k in array array['su','isiq','qaz','internet'] loop
    select * into v_inc from incidents i where i.complex_id = cx and i.kind = k and i.status in ('active','pending') and i.archived_at is null
       and (i.scope = 'global' or (i.scope = 'area' and i.area_id is not distinct from me.area_id) or (i.scope = 'building' and i.building_id = me.building_id)
            or me.building_id is null)
     order by (i.status = 'active') desc, i.created_at desc limit 1;
    select * into v_wave from hall_waves where complex_id = cx and kind = k and ended_at is null order by id desc limit 1;
    if v_wave.id is not null and v_wave.started_at < now() - interval '4 hours' then
      update hall_waves set ended_at = now() where id = v_wave.id; v_wave := null;
    end if;
    select max(created_at) into v_up from hall_messages where complex_id = cx and signal = k || ':up' and created_at > now() - interval '6 hours';
    v_util := v_util || jsonb_build_array(jsonb_build_object('kind', k,
      'state', case when v_inc.id is not null and v_inc.status = 'active' then 'down'
                    when v_wave.id is not null or v_inc.id is not null then 'reported' else 'ok' end,
      'since', coalesce(case when v_inc.id is not null then v_inc.created_at end, v_wave.started_at, v_up),
      'incident', v_inc.id, 'wave', v_wave.id,
      'count', case when v_wave.id is not null then (select count(*) from hall_wave_joins where wave_id = v_wave.id) else v_inc.confirm_count end,
      'joined', exists (select 1 from hall_wave_joins where wave_id = v_wave.id and user_id = me.id),
      'up_at', v_up));
    v_inc := null; v_wave := null;
  end loop;
  insert into hall_reads(complex_id, user_id, seen_at) values (cx, me.id, now())
    on conflict (complex_id, user_id) do update set seen_at = now();
  select last_read_id into v_read from hall_reads where complex_id = cx and user_id = me.id;
  return jsonb_build_object(
    'complex', cx, 'complex_name', (select name from complexes where id = cx),
    'enabled', s.enabled, 'links', s.links, 'slow_sec', s.slow_sec, 'red_words', s.red_words, 'green_words', s.green_words,
    'wave_n', s.wave_n, 'wave_min', s.wave_min, 'notify_min', s.notify_min,
    'is_admin', public.is_admin(),
    'muted_until', (select until from hall_mutes where complex_id = cx and user_id = me.id and until > now()),
    'notify', coalesce((me.notif_prefs->>'hall')::boolean, true),
    'topic', case when t.id is not null then jsonb_build_object('id', t.id, 'title', t.title, 'note', t.note, 'opened_at', t.opened_at, 'closes_at', t.closes_at,
       'people', (select count(distinct sender_id) from hall_messages where topic_id = t.id and deleted_at is null),
       'msgs', (select count(*) from hall_messages where topic_id = t.id and deleted_at is null),
       'top', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
          select m.id, left(m.body, 140) body, p.full_name name, coalesce((m.reacts->>'👍')::int, 0) likes from hall_messages m left join profiles p on p.id = m.sender_id
           where m.topic_id = t.id and m.deleted_at is null and m.hidden_at is null and m.kind = 'text' and coalesce((m.reacts->>'👍')::int, 0) > 0
           order by coalesce((m.reacts->>'👍')::int, 0) desc, m.id limit 3) x)) end,
    'pins', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'body', left(coalesce(m.body, m.meta->>'q', ''), 160), 'kind', m.kind) order by m.pinned_at desc), '[]'::jsonb)
               from hall_messages m where m.complex_id = cx and m.pinned_at is not null and m.deleted_at is null),
    'utils', v_util,
    'online', (select count(*) from hall_reads where complex_id = cx and seen_at > now() - interval '2 minutes'),
    'members', (select count(*) from profiles where complex_id = cx and status = 'active'),
    'unread', (select count(*) from hall_messages where complex_id = cx and id > coalesce(v_read, 0) and sender_id is distinct from me.id and deleted_at is null),
    'buildings', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'number', number) order by sort_order, id), '[]'::jsonb) from buildings where complex_id = cx and is_active));
end $$;

-- söhbətin siyahıda görünməsi üçün (açmadan): oxunmamış say + son mesaj
create or replace function public.hall_brief() returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select * from profiles where id = auth.uid()), cx as (select public.hall_cx(null) id)
  select jsonb_build_object(
    'unread', (select count(*) from hall_messages m, cx where m.complex_id = cx.id and m.deleted_at is null and m.hidden_at is null
                 and m.sender_id is distinct from auth.uid()
                 and m.id > coalesce((select last_read_id from hall_reads r where r.complex_id = cx.id and r.user_id = auth.uid()), 0)),
    'last', (select jsonb_build_object('name', p.full_name, 'kind', m.kind, 'body', left(coalesce(m.body, m.meta->>'q', ''), 80), 'at', m.created_at)
               from hall_messages m left join profiles p on p.id = m.sender_id, cx where m.complex_id = cx.id and m.deleted_at is null and m.hidden_at is null
              order by m.id desc limit 1),
    'online', (select count(*) from hall_reads r, cx where r.complex_id = cx.id and r.seen_at > now() - interval '2 minutes'),
    'topic', (select title from hall_topics t, cx where t.complex_id = cx.id and t.closed_at is null order by t.id desc limit 1),
    'alert', (select count(*) from hall_waves w, cx where w.complex_id = cx.id and w.ended_at is null and w.started_at > now() - interval '4 hours'));
$$;

create or replace function public.hall_read(p_id bigint, p_complex int default null) returns void
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex);
begin
  insert into hall_reads(complex_id, user_id, last_read_id, seen_at) values (cx, auth.uid(), p_id, now())
    on conflict (complex_id, user_id) do update set last_read_id = greatest(hall_reads.last_read_id, p_id), seen_at = now();
end $$;

create or replace function public.hall_ping(p_complex int default null) returns int
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex);
begin
  insert into hall_reads(complex_id, user_id, seen_at) values (cx, auth.uid(), now())
    on conflict (complex_id, user_id) do update set seen_at = now();
  return (select count(*) from hall_reads where complex_id = cx and seen_at > now() - interval '2 minutes');
end $$;

create or replace function public.hall_online(p_complex int default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'building', coalesce(b.name, p.building_text),
     'admin', p.role in ('admin','superadmin'), 'seen_at', r.seen_at,
     'muted_until', (select until from hall_mutes mu where mu.complex_id = r.complex_id and mu.user_id = p.id and until > now())) order by r.seen_at desc), '[]'::jsonb)
  from hall_reads r join profiles p on p.id = r.user_id left join buildings b on b.id = p.building_id
  where r.complex_id = public.hall_cx(p_complex) and r.seen_at > now() - interval '2 minutes';
$$;

-- @ yazanda: qonşu axtarışı
create or replace function public.hall_people(p_q text, p_complex int default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select p.id, p.full_name name, p.avatar_url avatar, coalesce(b.name, p.building_text) building
      from profiles p left join buildings b on b.id = p.building_id
     where p.complex_id = public.hall_cx(p_complex) and p.status = 'active' and p.id <> auth.uid() and coalesce(p.full_name, '') <> ''
       and (coalesce(p_q, '') = '' or public.hall_norm(p.full_name) like '%' || public.hall_norm(p_q) || '%')
     order by (select seen_at from hall_reads r where r.user_id = p.id and r.complex_id = p.complex_id) desc nulls last, p.full_name
     limit 8) x;
$$;

-- ───────── əməliyyatlar ─────────
create or replace function public.hall_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m hall_messages;
begin
  select * into m from hall_messages where id = p_id;
  if m.id is null then raise exception 'Mesaj tapılmadı'; end if;
  if m.sender_id is distinct from auth.uid() and not public.is_admin() then raise exception 'Yalnız öz mesajınızı geri ala bilərsiniz'; end if;
  update hall_messages set deleted_at = now(), body = null, photos = '{}', meta = meta - 'url' - 'opts', pinned_at = null, signal = null where id = p_id;
  if m.sender_id is distinct from auth.uid() then perform public.log_admin('hall_delete', p_id::text, jsonb_build_object('body', left(m.body, 200))); end if;
end $$;

create or replace function public.hall_react(p_id bigint, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
declare v_old text; m hall_messages;
begin
  if p_emoji is not null and p_emoji not in ('👍','❤️','😂','😮','😢','🙏') then raise exception 'Bu reaksiya olmaz'; end if;
  select * into m from hall_messages where id = p_id and complex_id = (select complex_id from profiles where id = auth.uid()) and deleted_at is null;
  if m.id is null and not public.is_admin() then raise exception 'Mesaj tapılmadı'; end if;
  select emoji into v_old from hall_reactions where msg_id = p_id and user_id = auth.uid();
  delete from hall_reactions where msg_id = p_id and user_id = auth.uid();
  if p_emoji is not null and p_emoji is distinct from v_old then
    insert into hall_reactions(msg_id, user_id, emoji) values (p_id, auth.uid(), p_emoji);
  end if;
  update hall_messages set reacts = coalesce((select jsonb_object_agg(emoji, n) from (select emoji, count(*) n from hall_reactions where msg_id = p_id group by emoji) x), '{}'::jsonb)
   where id = p_id;
end $$;

create or replace function public.hall_report(p_id bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare n int; m hall_messages; v_admins uuid[];
begin
  select * into m from hall_messages where id = p_id and deleted_at is null;
  if m.id is null then raise exception 'Mesaj tapılmadı'; end if;
  if m.sender_id = auth.uid() then raise exception 'Öz mesajınızdan şikayət olmaz'; end if;
  insert into hall_reports(msg_id, user_id, reason) values (p_id, auth.uid(), left(p_reason, 200)) on conflict do nothing;
  select count(*) into n from hall_reports where msg_id = p_id;
  if n >= 3 and m.hidden_at is null then
    update hall_messages set hidden_at = now() where id = p_id;
    select array_agg(id) into v_admins from profiles where role in ('admin','superadmin') and status = 'active';
    perform public.notify_users(v_admins, '🚩 İcmada mesaj gizləndi', n || ' şikayət: ' || left(coalesce(m.body, ''), 80),
      jsonb_build_object('screen', 'admin-hall', 'cat', 'system'));
  end if;
end $$;

create or replace function public.hall_vote(p_id bigint, p_opt int) returns void
language plpgsql security definer set search_path = public as $$
declare m hall_messages;
begin
  select * into m from hall_messages where id = p_id and kind = 'poll' and deleted_at is null;
  if m.id is null then raise exception 'Sorğu tapılmadı'; end if;
  if (m.meta->>'closed')::boolean then raise exception 'Sorğu bağlanıb'; end if;
  if p_opt < 0 or p_opt >= jsonb_array_length(m.meta->'opts') then raise exception 'Variant yoxdur'; end if;
  insert into hall_votes(msg_id, user_id, opt) values (p_id, auth.uid(), p_opt)
    on conflict (msg_id, user_id) do update set opt = excluded.opt;
  update hall_messages set meta = meta || jsonb_build_object('votes',
     (select jsonb_agg((select count(*) from hall_votes v where v.msg_id = p_id and v.opt = i)) from generate_series(0, jsonb_array_length(m.meta->'opts') - 1) i))
   where id = p_id;
end $$;

-- «Məndə var» → göndərənin id-si (tətbiq şəxsi söhbəti açır)
create or replace function public.hall_need_help(p_id bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare m hall_messages;
begin
  select * into m from hall_messages where id = p_id and kind = 'need' and deleted_at is null;
  if m.id is null then raise exception 'Kart tapılmadı'; end if;
  if m.sender_id = auth.uid() then raise exception 'Bu sizin kartınızdır'; end if;
  insert into hall_need_helps(msg_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  update hall_messages set meta = meta || jsonb_build_object('helpers', (select count(*) from hall_need_helps where msg_id = p_id)) where id = p_id;
  return m.sender_id;
end $$;

create or replace function public.hall_need_done(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update hall_messages set meta = meta || jsonb_build_object('done', true, 'until', now())
   where id = p_id and kind = 'need' and (sender_id = auth.uid() or public.is_admin());
end $$;

-- dalğaya «Məndə də»
create or replace function public.hall_wave_join(p_wave bigint) returns int
language plpgsql security definer set search_path = public as $$
declare w hall_waves; n int;
begin
  select * into w from hall_waves where id = p_wave and ended_at is null;
  if w.id is null then raise exception 'Artıq bitib'; end if;
  insert into hall_wave_joins(wave_id, user_id) values (p_wave, auth.uid()) on conflict do nothing;
  select count(*) into n from hall_wave_joins where wave_id = p_wave;
  update hall_waves set peak = greatest(peak, n) where id = p_wave;
  return n;
end $$;

-- ───────── admin ─────────
create or replace function public.hall_admin_set(p jsonb, p_complex int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex); s hall_settings; v_msg text;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  s := public.hall_cfg(cx);
  update hall_settings set
    enabled = case when p ? 'enabled' then (p->>'enabled')::boolean else enabled end,
    links = case when p ? 'links' then (p->>'links')::boolean else links end,
    slow_sec = case when p ? 'slow_sec' then greatest(0, least(3600, (p->>'slow_sec')::int)) else slow_sec end,
    wave_n = case when p ? 'wave_n' then greatest(2, least(50, (p->>'wave_n')::int)) else wave_n end,
    wave_min = case when p ? 'wave_min' then greatest(5, least(180, (p->>'wave_min')::int)) else wave_min end,
    notify_min = case when p ? 'notify_min' then greatest(1, least(240, (p->>'notify_min')::int)) else notify_min end,
    red_words = case when p ? 'red_words' then array(select lower(trim(x)) from jsonb_array_elements_text(p->'red_words') x where trim(x) <> '') else red_words end,
    green_words = case when p ? 'green_words' then array(select lower(trim(x)) from jsonb_array_elements_text(p->'green_words') x where trim(x) <> '') else green_words end,
    updated_at = now()
  where complex_id = cx;
  -- söhbətə xəbər
  if p ? 'slow_sec' and (p->>'slow_sec')::int is distinct from s.slow_sec then
    v_msg := case when (p->>'slow_sec')::int > 0
      then '🎤 Söz növbəsi açıldı — hər kəs ' || case when (p->>'slow_sec')::int % 60 = 0 then ((p->>'slow_sec')::int / 60) || ' dəqiqədə' else (p->>'slow_sec') || ' saniyədə' end
           || ' bir dəfə yaza bilər. Fikirlərinizi dolğun yazın.'
      else '🎤 Söz növbəsi bağlandı — yenə sərbəst yaza bilərsiniz.' end;
    insert into hall_messages(complex_id, sender_id, kind, body, official, meta) values (cx, auth.uid(), 'notice', v_msg, true, jsonb_build_object('slow', (p->>'slow_sec')::int));
  end if;
  if p ? 'enabled' and (p->>'enabled')::boolean is distinct from s.enabled then
    insert into hall_messages(complex_id, sender_id, kind, body, official) values (cx, auth.uid(), 'notice',
      case when (p->>'enabled')::boolean then '🔓 İcma söhbəti açıldı.' else '🔒 İcma söhbəti müvəqqəti bağlandı. Yalnız admin yaza bilər.' end, true);
  end if;
  if p ? 'links' and (p->>'links')::boolean is distinct from s.links then
    insert into hall_messages(complex_id, sender_id, kind, body, official) values (cx, auth.uid(), 'notice',
      case when (p->>'links')::boolean then '🔗 Link paylaşmağa icazə verildi.' else '🚫 Link paylaşmaq qadağandır.' end, true);
  end if;
  perform public.log_admin('hall_settings', cx::text, p);
  return to_jsonb(public.hall_cfg(cx));
end $$;

create or replace function public.hall_pin(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  update hall_messages set pinned_at = case when p_on then now() end where id = p_id and deleted_at is null;
end $$;

create or replace function public.hall_hide(p_id bigint, p_hide boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  update hall_messages set hidden_at = case when p_hide then now() end where id = p_id;
  if not p_hide then delete from hall_reports where msg_id = p_id; end if;
end $$;

create or replace function public.hall_mute(p_user uuid, p_minutes int, p_reason text default null, p_complex int default null) returns void
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex); v_name text;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if coalesce(p_minutes, 0) <= 0 then
    delete from hall_mutes where complex_id = cx and user_id = p_user;
    return;
  end if;
  insert into hall_mutes(complex_id, user_id, until, by, reason) values (cx, p_user, now() + make_interval(mins => p_minutes), auth.uid(), p_reason)
    on conflict (complex_id, user_id) do update set until = excluded.until, by = excluded.by, reason = excluded.reason, created_at = now();
  select full_name into v_name from profiles where id = p_user;
  perform public.notify_users(array[p_user], '🔇 İcmada susduruldunuz',
    'Admin sizi ' || case when p_minutes >= 1440 then (p_minutes / 1440) || ' gün' when p_minutes >= 60 then (p_minutes / 60) || ' saat' else p_minutes || ' dəqiqə' end
    || ' yazmaqdan saxladı' || coalesce('. Səbəb: ' || nullif(trim(p_reason), ''), ''),
    jsonb_build_object('screen', 'hall', 'cat', 'system'));
  perform public.log_admin('hall_mute', p_user::text, jsonb_build_object('minutes', p_minutes, 'name', v_name));
end $$;

-- mövzu
create or replace function public.hall_topic_open(p_title text, p_note text default null, p_minutes int default null, p_invite boolean default false,
  p_buildings int[] default null, p_complex int default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex); v_id bigint; v_users uuid[];
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if nullif(trim(coalesce(p_title, '')), '') is null then raise exception 'Mövzunu yazın'; end if;
  update hall_topics set closed_at = now() where complex_id = cx and closed_at is null;
  insert into hall_topics(complex_id, title, note, created_by, closes_at)
  values (cx, trim(p_title), nullif(trim(coalesce(p_note, '')), ''), auth.uid(),
          case when coalesce(p_minutes, 0) > 0 then now() + make_interval(mins => p_minutes) end)
  returning id into v_id;
  insert into hall_messages(complex_id, sender_id, kind, body, official, topic_id, meta)
  values (cx, auth.uid(), 'topic', trim(p_title), true, v_id, jsonb_build_object('note', nullif(trim(coalesce(p_note, '')), ''), 'minutes', p_minutes));
  if p_invite then
    select array_agg(id) into v_users from profiles where complex_id = cx and status = 'active' and id <> auth.uid()
       and (p_buildings is null or array_length(p_buildings, 1) is null or building_id = any(p_buildings));
    perform public.notify_users(array(select id from profiles where id = any(v_users) and coalesce(lang, 'az') <> 'ru'), '💬 Müzakirə başladı', trim(p_title) || ' — fikrinizi yazın',
      jsonb_build_object('screen', 'hall', 'cat', 'hall', 'topic', v_id));
    perform public.notify_users(array(select id from profiles where id = any(v_users) and lang = 'ru'), '💬 Началось обсуждение', trim(p_title) || ' — напишите своё мнение',
      jsonb_build_object('screen', 'hall', 'cat', 'hall', 'topic', v_id));
    update hall_topics set invited = coalesce(array_length(v_users, 1), 0) where id = v_id;
  end if;
  perform public.log_admin('hall_topic_open', v_id::text, jsonb_build_object('title', p_title));
  return v_id;
end $$;

create or replace function public.hall_topic_close_sys(p_topic bigint, p_decision text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t hall_topics;
begin
  select * into t from hall_topics where id = p_topic and closed_at is null;
  if t.id is null then return; end if;
  update hall_topics set closed_at = now(), decision = nullif(trim(coalesce(p_decision, '')), '') where id = t.id;
  insert into hall_messages(complex_id, sender_id, kind, body, official, topic_id, meta)
  values (t.complex_id, coalesce(auth.uid(), t.created_by), 'topic_end', t.title, true, t.id, jsonb_build_object(
    'decision', nullif(trim(coalesce(p_decision, '')), ''),
    'people', (select count(distinct sender_id) from hall_messages where topic_id = t.id and kind in ('text','voice','photo') and deleted_at is null),
    'msgs', (select count(*) from hall_messages where topic_id = t.id and kind in ('text','voice','photo') and deleted_at is null),
    'top', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
       select m.id, left(m.body, 160) body, p.full_name name, coalesce((m.reacts->>'👍')::int, 0) likes
         from hall_messages m left join profiles p on p.id = m.sender_id
        where m.topic_id = t.id and m.kind = 'text' and m.deleted_at is null and m.hidden_at is null and coalesce((m.reacts->>'👍')::int, 0) > 0
        order by coalesce((m.reacts->>'👍')::int, 0) desc, m.id limit 3) x)));
end $$;

create or replace function public.hall_topic_close(p_decision text default null, p_complex int default null) returns void
language plpgsql security definer set search_path = public as $$
declare t hall_topics;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into t from hall_topics where complex_id = public.hall_cx(p_complex) and closed_at is null order by id desc limit 1;
  if t.id is null then raise exception 'Açıq mövzu yoxdur'; end if;
  perform public.hall_topic_close_sys(t.id, p_decision);
  perform public.log_admin('hall_topic_close', t.id::text, jsonb_build_object('decision', p_decision));
end $$;

create or replace function public.hall_nudge(p_text text default null, p_complex int default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex); v_id bigint; t hall_topics;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into t from hall_topics where complex_id = cx and closed_at is null order by id desc limit 1;
  insert into hall_messages(complex_id, sender_id, kind, body, official, topic_id, meta)
  values (cx, auth.uid(), 'nudge', coalesce(nullif(trim(coalesce(p_text, '')), ''),
    '🧭 Xahiş edirəm, mövzudan kənara çıxmayaq' || coalesce(': «' || t.title || '»', '') || '. Başqa söhbətləri mövzu bağlanandan sonra davam etdirək.'), true, t.id,
    case when nullif(trim(coalesce(p_text, '')), '') is null then jsonb_build_object('auto', true, 'title', t.title) else '{}'::jsonb end)
  returning id into v_id;
  return v_id;
end $$;

-- 🏅 ən faydalı fikir: müəllifə bonus + nişan
create or replace function public.hall_best(p_id bigint, p_points int default 20) returns void
language plpgsql security definer set search_path = public as $$
declare m hall_messages;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into m from hall_messages where id = p_id and deleted_at is null;
  if m.id is null or m.sender_id is null then raise exception 'Mesaj tapılmadı'; end if;
  if (m.meta->>'best')::boolean then raise exception 'Artıq seçilib'; end if;
  update hall_messages set meta = meta || jsonb_build_object('best', true) where id = p_id;
  if m.topic_id is not null then update hall_topics set best_msg = p_id where id = m.topic_id; end if;
  perform public.give_points(m.sender_id, greatest(1, least(coalesce(p_points, 20), 200)), 'Ən faydalı fikir (icma)', 'hall:' || p_id);
  perform public.notify_users(array[m.sender_id], '🏅 Fikriniz ən faydalı seçildi!',
    '+' || greatest(1, least(coalesce(p_points, 20), 200)) || ' bonus. Təşəkkürlər!', jsonb_build_object('screen', 'hall', 'id', p_id, 'cat', 'bonus'));
end $$;

-- admin paneli: şikayətlər, susdurulanlar, mövzu statistikası
create or replace function public.hall_admin(p_complex int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex);
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return jsonb_build_object(
    'settings', to_jsonb(public.hall_cfg(cx)),
    'complexes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort_order, id), '[]'::jsonb) from complexes where is_active),
    'complex', cx,
    'today', (select count(*) from hall_messages where complex_id = cx and created_at > date_trunc('day', now() at time zone 'Asia/Baku') at time zone 'Asia/Baku' and kind in ('text','voice','photo','need')),
    'week_people', (select count(distinct sender_id) from hall_messages where complex_id = cx and created_at > now() - interval '7 days'),
    'online', (select count(*) from hall_reads where complex_id = cx and seen_at > now() - interval '2 minutes'),
    'reported', (select coalesce(jsonb_agg(public.hall_row(m) || jsonb_build_object('reasons', (select jsonb_agg(reason) from hall_reports r where r.msg_id = m.id))
                   order by m.id desc), '[]'::jsonb)
                 from hall_messages m where m.complex_id = cx and m.deleted_at is null and exists (select 1 from hall_reports r where r.msg_id = m.id)),
    'muted', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'until', mu.until, 'reason', mu.reason) order by mu.until), '[]'::jsonb)
                from hall_mutes mu join profiles p on p.id = mu.user_id where mu.complex_id = cx and mu.until > now()),
    'waves', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'started_at', started_at, 'ended_at', ended_at, 'peak', peak) order by id desc), '[]'::jsonb)
                from (select * from hall_waves where complex_id = cx order by id desc limit 15) w),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'opened_at', t.opened_at, 'closed_at', t.closed_at, 'invited', t.invited,
        'decision', t.decision, 'best', (select left(body, 120) from hall_messages where id = t.best_msg),
        'msgs', (select count(*) from hall_messages m where m.topic_id = t.id and m.kind in ('text','voice','photo') and m.deleted_at is null),
        'people', (select count(distinct m.sender_id) from hall_messages m where m.topic_id = t.id and m.kind in ('text','voice','photo') and m.deleted_at is null),
        'buildings', (select coalesce(jsonb_agg(jsonb_build_object('name', bn, 'n', n) order by n desc), '[]'::jsonb) from (
            select coalesce(b.name, p.building_text, '—') bn, count(distinct m.sender_id) n from hall_messages m join profiles p on p.id = m.sender_id
              left join buildings b on b.id = p.building_id where m.topic_id = t.id and m.kind in ('text','voice','photo') and m.deleted_at is null
             group by 1 order by 2 desc limit 5) z)) order by t.id desc), '[]'::jsonb)
        from (select * from hall_topics where complex_id = cx order by id desc limit 20) t));
end $$;

-- köhnə mesajlar: 60 gündən köhnələr silinir (sancaqlananlar və mövzu nəticələri qalır)
create or replace function public.hall_cleanup() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from hall_messages where created_at < now() - interval '60 days' and pinned_at is null and kind not in ('topic','topic_end')
     and not exists (select 1 from hall_messages c where c.reply_to = hall_messages.id and c.created_at >= now() - interval '60 days');
  get diagnostics n = row_count;
  delete from hall_waves where started_at < now() - interval '90 days';
  return n;
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mida_hall_cleanup';
    perform cron.schedule('mida_hall_cleanup', '17 4 * * *', 'select public.hall_cleanup()');
  end if;
end $$;

-- bildiriş kateqoriyası: «hall»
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
    when 'hall' then 'hall'
    else 'system' end);
$$;

-- «Səssiz et / Aç» — bildirişin üstündəki düymə üçün (telefonda «hall» kateqoriyası)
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
                                      'badge', least(v_badge, 99))
                   || case when v_cat = 'hall' then jsonb_build_object('categoryId', 'hall') else '{}'::jsonb end)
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

-- «Səssiz et» düyməsi: icma bildirişlərini aç/bağla
create or replace function public.hall_notify_set(p_on boolean) returns void
language sql security definer set search_path = public as $$
  update profiles set notif_prefs = coalesce(notif_prefs, '{}'::jsonb) || jsonb_build_object('hall', p_on) where id = auth.uid();
$$;

-- Mesajlar nişanındakı say: şəxsi söhbətlər + icma (oxunmamış varsa +1)
create or replace function public.unread_chats() returns int
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from conversations c
   where auth.uid() in (c.a, c.b)
     and exists (select 1 from messages m where m.conv_id = c.id and m.sender_id is distinct from auth.uid() and m.sender_id is not null
                   and m.created_at > coalesce(case when auth.uid() = c.a then c.a_read_at else c.b_read_at end, 'epoch'::timestamptz)))
   + (select case when exists (
        select 1 from hall_messages m join profiles me on me.id = auth.uid() and me.complex_id = m.complex_id
         where m.deleted_at is null and m.hidden_at is null and m.sender_id is distinct from auth.uid()
           and m.id > coalesce((select last_read_id from hall_reads r where r.complex_id = me.complex_id and r.user_id = me.id), 0)
           and m.created_at > now() - interval '30 days') then 1 else 0 end);
$$;

grant execute on function public.hall_send(text, text, text[], jsonb, bigint, uuid[], int[], int) to authenticated;
grant execute on function public.hall_feed(bigint, int, int) to authenticated;
grant execute on function public.hall_one(bigint) to authenticated;
grant execute on function public.hall_info(int) to authenticated;
grant execute on function public.hall_brief() to authenticated;
grant execute on function public.hall_read(bigint, int) to authenticated;
grant execute on function public.hall_ping(int) to authenticated;
grant execute on function public.hall_online(int) to authenticated;
grant execute on function public.hall_people(text, int) to authenticated;
grant execute on function public.hall_delete(bigint) to authenticated;
grant execute on function public.hall_react(bigint, text) to authenticated;
grant execute on function public.hall_report(bigint, text) to authenticated;
grant execute on function public.hall_vote(bigint, int) to authenticated;
grant execute on function public.hall_need_help(bigint) to authenticated;
grant execute on function public.hall_need_done(bigint) to authenticated;
grant execute on function public.hall_wave_join(bigint) to authenticated;
grant execute on function public.hall_admin_set(jsonb, int) to authenticated;
grant execute on function public.hall_pin(bigint, boolean) to authenticated;
grant execute on function public.hall_hide(bigint, boolean) to authenticated;
grant execute on function public.hall_mute(uuid, int, text, int) to authenticated;
grant execute on function public.hall_topic_open(text, text, int, boolean, int[], int) to authenticated;
grant execute on function public.hall_topic_close(text, int) to authenticated;
grant execute on function public.hall_nudge(text, int) to authenticated;
grant execute on function public.hall_best(bigint, int) to authenticated;
grant execute on function public.hall_admin(int) to authenticated;
grant execute on function public.hall_notify_set(boolean) to authenticated;
revoke execute on function public.hall_notify(bigint) from public, anon, authenticated;
revoke execute on function public.hall_push(uuid[], text, text, hall_messages, text, text) from public, anon, authenticated;
revoke execute on function public.hall_wave_check(int, text) from public, anon, authenticated;
revoke execute on function public.hall_wave_close(int, text) from public, anon, authenticated;
revoke execute on function public.hall_topic_close_sys(bigint, text) from public, anon, authenticated;
revoke execute on function public.hall_cleanup() from public, anon, authenticated;
revoke execute on function public.hall_cfg(int) from public, anon, authenticated;
