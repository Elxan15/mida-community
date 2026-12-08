-- 0048: 🏪 söhbətdə xəritədəki məkanı (dükan, market, aptek...) kart kimi paylaşmaq (şəxsi + icma);
--       ✨ admin xəbərdarlığı vizual effektlə; 💞 balaca sakinlər üçün cüt axtarışı; server yükünü azaldan indekslər
alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check check (kind in ('text', 'photo', 'location', 'request', 'system', 'offer', 'slot', 'reserve', 'voice', 'meet', 'place'));

create or replace function public.send_message_x(p_conv bigint, p_kind text, p_body text, p_photos text[] default '{}', p_lat double precision default null,
                                                 p_lng double precision default null, p_reply bigint default null, p_request bigint default null, p_meta jsonb default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare pl places; c conversations; v_other uuid; v_id bigint; me profiles; v_preview text; v_first boolean; v_req boolean; v_meta jsonb := p_meta;
begin
  select * into c from conversations where id = p_conv;
  if c.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  v_other := case when auth.uid() = c.a then c.b else c.a end;
  if public.is_blocked_between(auth.uid(), v_other) then raise exception 'Bu istifadəçi ilə yazışma mümkün deyil'; end if;
  if c.closed_at is not null then
    raise exception '%', case when c.closed_by = auth.uid() then 'Söhbəti siz bağlamısınız — yazmaq üçün yenidən açın' else 'Qarşı tərəf söhbəti bağlayıb' end;
  end if;
  if p_kind not in ('text', 'photo', 'location', 'request', 'offer', 'slot', 'reserve', 'voice', 'meet', 'place') then raise exception 'Yanlış mesaj növü'; end if;
  if p_kind = 'text' and trim(coalesce(p_body, '')) = '' then raise exception 'Mesaj boşdur'; end if;
  if p_kind = 'photo' and coalesce(array_length(p_photos, 1), 0) = 0 then raise exception 'Şəkil seçin'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 10 then raise exception 'Bir dəfəyə ən çoxu 10 şəkil'; end if;
  if p_kind = 'location' and (p_lat is null or p_lng is null) then raise exception 'Məkan yoxdur'; end if;
  if p_kind = 'voice' and coalesce(v_meta ->> 'url', '') !~ '^https://' then raise exception 'Səs faylı yoxdur'; end if;
  if p_kind = 'meet' and (p_lat is null or p_lng is null or coalesce(v_meta ->> 'at', '') = '') then raise exception 'Yer və vaxt seçin'; end if;
  -- 🏪 məkan kartı: yalnız xəritədəki aktiv obyekt; ad / koordinat serverdən götürülür (saxta kart olmasın)
  if p_kind = 'place' then
    select * into pl from places where id = nullif(v_meta ->> 'place_id', '')::bigint and is_active;
    if pl.id is null then raise exception 'Məkan tapılmadı'; end if;
    v_meta := jsonb_build_object('place_id', pl.id, 'name', pl.name, 'cat', pl.category, 'img', coalesce(pl.image_url, pl.photos[1]),
                                 'addr', pl.address, 'partner', pl.is_partner, 'disc', pl.discount_text);
    p_lat := pl.lat; p_lng := pl.lng;
    p_body := '🏪 ' || pl.name; -- köhnə versiyalarda da mətn kimi görünsün
  end if;
  if p_kind in ('offer', 'slot', 'reserve', 'meet') then v_meta := coalesce(v_meta, '{}'::jsonb) || jsonb_build_object('status', 'pending'); end if;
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
                           when 'voice' then '🎤 Səsli mesaj'
                           when 'place' then '🏪 ' || coalesce(v_meta ->> 'name', 'Məkan')
                           when 'meet' then '📍 Görüş: yer və vaxt' || coalesce(' · ' || nullif(v_meta ->> 'price', '') || ' ₼', '')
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

alter table hall_messages drop constraint if exists hall_messages_kind_check;
alter table hall_messages add constraint hall_messages_kind_check check (kind in ('text','voice','photo','need','poll','notice','nudge','topic','topic_end','system','place'));

create or replace function public.hall_send(p_kind text, p_body text, p_photos text[] default '{}', p_meta jsonb default '{}'::jsonb,
  p_reply bigint default null, p_mentions uuid[] default '{}', p_buildings int[] default '{}', p_complex int default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare pl places; me profiles; cx int := public.hall_cx(p_complex); s hall_settings; v_admin boolean := public.is_admin();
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
  if v_kind not in ('text','voice','photo','need','poll','nudge','notice','place') then raise exception 'Bu növ mesaj olmaz'; end if;
  if v_kind in ('poll','nudge','notice') and not v_admin then raise exception 'Yalnız admin'; end if;
  if v_kind = 'text' and v_body is null then raise exception 'Mesaj boşdur'; end if;
  if length(coalesce(v_body, '')) > 2000 then raise exception 'Mesaj çox uzundur'; end if;
  if v_kind = 'voice' and coalesce(v_meta->>'url', '') !~ '^https://' then raise exception 'Səs faylı yoxdur'; end if;
  if v_kind = 'photo' and coalesce(array_length(p_photos, 1), 0) = 0 then raise exception 'Şəkil yoxdur'; end if;
  if v_kind = 'need' and v_body is null then raise exception 'Nə lazım olduğunu yazın'; end if;
  if v_kind = 'place' then
    select * into pl from places where id = nullif(v_meta ->> 'place_id', '')::bigint and is_active;
    if pl.id is null then raise exception 'Məkan tapılmadı'; end if;
    v_meta := jsonb_build_object('place_id', pl.id, 'name', pl.name, 'cat', pl.category, 'img', coalesce(pl.image_url, pl.photos[1]),
                                 'addr', pl.address, 'partner', pl.is_partner, 'disc', pl.discount_text, 'lat', pl.lat, 'lng', pl.lng);
    v_body := '🏪 ' || pl.name;
  end if;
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
          case when v_kind in ('text','voice','photo','poll','place') then v_topic.id end, v_sig, v_admin)
  returning id into v_id;
  insert into hall_reads(complex_id, user_id, last_read_id, seen_at) values (cx, me.id, v_id, now())
    on conflict (complex_id, user_id) do update set last_read_id = greatest(hall_reads.last_read_id, v_id), seen_at = now();
  if v_sig like '%:down' then perform public.hall_wave_check(cx, split_part(v_sig, ':', 1)); end if;
  if v_sig like '%:up' then perform public.hall_wave_close(cx, split_part(v_sig, ':', 1)); end if;
  perform public.hall_notify(v_id);
  return v_id;
end $$;

create or replace function public.hall_push(p_users uuid[], p_az text, p_ru text, p_m hall_messages, p_name text, p_cat text) returns void
language plpgsql security definer set search_path = public as $$
declare v_az uuid[]; v_ru uuid[]; b_az text; b_ru text;
begin
  if p_users is null or array_length(p_users, 1) is null then return; end if;
  select array_agg(id) filter (where coalesce(lang, 'az') <> 'ru'), array_agg(id) filter (where lang = 'ru') into v_az, v_ru
    from profiles where id = any(p_users);
  b_az := left(coalesce(p_name, 'Qonşu') || ': ' || case p_m.kind when 'voice' then '🎤 Səsli mesaj' when 'photo' then '📷 Şəkil' || coalesce(' · ' || p_m.body, '')
     when 'need' then '🙋 Kimdə var: ' || coalesce(p_m.body, '') when 'place' then '🏪 ' || coalesce(p_m.meta->>'name', 'Məkan') when 'poll' then '🗳 Sorğu: ' || coalesce(p_m.meta->>'q', '') else coalesce(p_m.body, '') end, 160);
  b_ru := left(coalesce(p_name, 'Сосед') || ': ' || case p_m.kind when 'voice' then '🎤 Голосовое сообщение' when 'photo' then '📷 Фото' || coalesce(' · ' || p_m.body, '')
     when 'need' then '🙋 У кого есть: ' || coalesce(p_m.body, '') when 'place' then '🏪 ' || coalesce(p_m.meta->>'name', 'Место') when 'poll' then '🗳 Опрос: ' || coalesce(p_m.meta->>'q', '') else coalesce(p_m.body, '') end, 160);
  if v_az is not null then perform public.notify_users(v_az, p_az, b_az, jsonb_build_object('screen', 'hall', 'id', p_m.id, 'cat', p_cat)); end if;
  if v_ru is not null then perform public.notify_users(v_ru, p_ru, b_ru, jsonb_build_object('screen', 'hall', 'id', p_m.id, 'cat', p_cat)); end if;
end $$;

-- ✨ effektli xəbərdarlıq: topic (mövzuya qayıdaq) · calm (sakit olaq) · alert (diqqət, vacib) · party (təbrik)
drop function if exists public.hall_nudge(text, int);
create or replace function public.hall_nudge(p_text text default null, p_complex int default null, p_effect text default 'topic') returns bigint
language plpgsql security definer set search_path = public as $$
declare cx int := public.hall_cx(p_complex); v_id bigint; t hall_topics; v_fx text := coalesce(nullif(p_effect, ''), 'topic'); v_txt text := nullif(trim(coalesce(p_text, '')), '');
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if v_fx not in ('topic', 'calm', 'alert', 'party') then raise exception 'Effekt tapılmadı'; end if;
  select * into t from hall_topics where complex_id = cx and closed_at is null order by id desc limit 1;
  if v_txt is null and v_fx <> 'topic' then raise exception 'Mətn yazın'; end if;
  insert into hall_messages(complex_id, sender_id, kind, body, official, topic_id, meta)
  values (cx, auth.uid(), 'nudge', coalesce(v_txt,
    '🧭 Xahiş edirəm, mövzudan kənara çıxmayaq' || coalesce(': «' || t.title || '»', '') || '. Başqa söhbətləri mövzu bağlanandan sonra davam etdirək.'), true, t.id,
    jsonb_build_object('fx', v_fx) || case when v_txt is null then jsonb_build_object('auto', true, 'title', t.title) else '{}'::jsonb end)
  returning id into v_id;
  -- vacib elan və təbrik hamıya bildiriş kimi də gedir
  if v_fx in ('alert', 'party') then perform public.hall_notify(v_id); end if;
  return v_id;
end $$;
grant execute on function public.hall_nudge(text, int, text) to authenticated;

-- server yükü: sayğac sorğuları indekslə işləsin
create index if not exists notifications_user_unread_idx on notifications(user_id) where read_at is null;
create index if not exists notifications_user_at_idx on notifications(user_id, created_at desc);
create index if not exists messages_conv_sender_at_idx on messages(conv_id, created_at desc) where sender_id is not null;


-- ═════════ Balaca sakinlər: 💞 cüt axtarır ═════════
-- Sahib öz heyvanını 60 günlük «cüt axtarır» siyahısına qoyur; eyni növdən qonşular görür və sahibinə yazır.
alter table pets add column if not exists mate_until timestamptz;
alter table pets add column if not exists mate_note text;
alter table pets add column if not exists mate_vax boolean not null default false;
create index if not exists pets_mate_idx on pets(species, mate_until desc) where mate_until is not null;

create or replace function public.pet_json(p pets, p_full boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'species', p.species, 'breed', p.breed, 'sex', p.sex, 'born', p.born, 'color', p.color,
    'traits', p.traits, 'story', p.story, 'marks', p.marks, 'photos', p.photos, 'hidden', p.hidden, 'created_at', p.created_at,
    'star', coalesce(p.star_until > now(), false),
    'buddy', exists (select 1 from profiles o where o.id = p.owner_id and o.buddy_pet_id = p.id),
    'building', (select b.name from buildings b where b.id = p.building_id),
    'owner', public.pet_owner_json(p.owner_id),
    'mine', p.owner_id = auth.uid(),
    'likes', (select count(*) from pet_likes l where l.pet_id = p.id),
    'liked', exists (select 1 from pet_likes l where l.pet_id = p.id and l.user_id = auth.uid()),
    'alert', (select a.id from pet_alerts a where a.pet_id = p.id and a.status in ('pending', 'active') order by a.id desc limit 1),
    'mate', case when p.mate_until > now() then jsonb_build_object('until', p.mate_until, 'note', p.mate_note, 'vax', p.mate_vax) end)
  || case when p_full and (p.owner_id = auth.uid() or coalesce(public.is_admin(), false))
          then jsonb_build_object('chip', p.chip, 'vaccine_at', p.vaccine_at) else '{}'::jsonb end;
$$;

create or replace function public.pet_mate_set(p_pet bigint, p_on boolean, p_note text default null, p_vax boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare p pets;
begin
  select * into p from pets where id = p_pet;
  if p.id is null or p.owner_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if not p_on then update pets set mate_until = null where id = p.id; return; end if;
  if p.sex is null then raise exception 'Əvvəlcə heyvanın cinsiyyətini (erkək / dişi) qeyd edin'; end if;
  if p.species in ('dog', 'cat', 'rabbit') and not coalesce(p_vax, false) then raise exception 'Cüt axtarmaq üçün peyvəndlər vaxtında olmalıdır'; end if;
  update pets set mate_until = now() + interval '60 days', mate_note = nullif(left(trim(coalesce(p_note, '')), 300), ''), mate_vax = coalesce(p_vax, false), updated_at = now()
   where id = p.id;
end $$;

create or replace function public.pets_mates(p_species text default null) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.pet_json(p) order by p.mate_until desc), '[]'::json) from pets p
   where p.mate_until > now() and not p.hidden and (p_species is null or p.species = p_species)
     and (p.complex_id is null or p.complex_id = (select complex_id from profiles where id = auth.uid()) or (select complex_id from profiles where id = auth.uid()) is null);
$$;
grant execute on function public.pet_mate_set(bigint, boolean, text, boolean) to authenticated;
grant execute on function public.pets_mates(text) to authenticated;
