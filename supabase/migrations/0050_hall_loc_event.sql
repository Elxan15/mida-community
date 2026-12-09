-- 0050: İcma müzakirəsində 📍 məkan (xəritədən / mənim yerim) və 📅 tədbir kartları
alter table hall_messages drop constraint if exists hall_messages_kind_check;
alter table hall_messages add constraint hall_messages_kind_check check (kind in ('text','voice','photo','need','poll','notice','nudge','topic','topic_end','system','place','location','event'));

create or replace function public.hall_send(p_kind text, p_body text, p_photos text[] default '{}', p_meta jsonb default '{}'::jsonb,
  p_reply bigint default null, p_mentions uuid[] default '{}', p_buildings int[] default '{}', p_complex int default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare pl places; ev events; me profiles; cx int := public.hall_cx(p_complex); s hall_settings; v_admin boolean := public.is_admin();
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
  if v_kind not in ('text','voice','photo','need','poll','nudge','notice','place','location','event') then raise exception 'Bu növ mesaj olmaz'; end if;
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
  if v_kind = 'location' then
    if jsonb_typeof(v_meta->'lat') <> 'number' or jsonb_typeof(v_meta->'lng') <> 'number'
       or abs((v_meta->>'lat')::float8) > 90 or abs((v_meta->>'lng')::float8) > 180 then raise exception 'Məkan yoxdur'; end if;
    v_meta := jsonb_build_object('lat', (v_meta->>'lat')::float8, 'lng', (v_meta->>'lng')::float8, 'label', left(nullif(trim(coalesce(v_meta->>'label', '')), ''), 80));
  end if;
  if v_kind = 'event' then
    select * into ev from events where id = nullif(v_meta ->> 'event_id', '')::bigint and status = 'published';
    if ev.id is null then raise exception 'Tədbir tapılmadı'; end if;
    v_meta := jsonb_build_object('event_id', ev.id, 'title', ev.title, 'at', ev.starts_at, 'end', ev.ends_at, 'place', ev.place_name,
                                 'lat', ev.lat, 'lng', ev.lng, 'img', ev.cover_url, 'price', ev.price, 'ekind', ev.kind,
                                 'going', (select count(*) from event_rsvps r where r.event_id = ev.id and r.status = 'going'));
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
          case when v_kind in ('text','voice','photo','poll','place','location','event') then v_topic.id end, v_sig, v_admin)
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
     when 'need' then '🙋 Kimdə var: ' || coalesce(p_m.body, '') when 'place' then '🏪 ' || coalesce(p_m.meta->>'name', 'Məkan') when 'location' then '📍 Məkan' || coalesce(' · ' || p_m.body, '') when 'event' then '📅 Tədbir: ' || coalesce(p_m.meta->>'title', '') when 'poll' then '🗳 Sorğu: ' || coalesce(p_m.meta->>'q', '') else coalesce(p_m.body, '') end, 160);
  b_ru := left(coalesce(p_name, 'Сосед') || ': ' || case p_m.kind when 'voice' then '🎤 Голосовое сообщение' when 'photo' then '📷 Фото' || coalesce(' · ' || p_m.body, '')
     when 'need' then '🙋 У кого есть: ' || coalesce(p_m.body, '') when 'place' then '🏪 ' || coalesce(p_m.meta->>'name', 'Место') when 'location' then '📍 Место' || coalesce(' · ' || p_m.body, '') when 'event' then '📅 Мероприятие: ' || coalesce(p_m.meta->>'title', '') when 'poll' then '🗳 Опрос: ' || coalesce(p_m.meta->>'q', '') else coalesce(p_m.body, '') end, 160);
  if v_az is not null then perform public.notify_users(v_az, p_az, b_az, jsonb_build_object('screen', 'hall', 'id', p_m.id, 'cat', p_cat)); end if;
  if v_ru is not null then perform public.notify_users(v_ru, p_ru, b_ru, jsonb_build_object('screen', 'hall', 'id', p_m.id, 'cat', p_cat)); end if;
end $$;

