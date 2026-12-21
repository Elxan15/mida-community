-- Mesajlaşma:
--  1) Təkrar göndərmə qoruması: tətbiq hər mesaja unikal «cid» verir (meta.cid). Eyni cid ilə ikinci dəfə
--     göndərilsə (internet kəsilib, «göndər» yenə basılıb) yeni mesaj yaranmır, əvvəlkinin id-si qaytarılır.
--  2) Qapalı yaddaşdakı səs/şəkil (chat:<söhbət>/<göndərən>/...) qəbul olunur — yalnız bu söhbətin və göndərənin yolu.
CREATE OR REPLACE FUNCTION public.send_message_x(p_conv bigint, p_kind text, p_body text, p_photos text[] DEFAULT '{}'::text[], p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_reply bigint DEFAULT NULL::bigint, p_request bigint DEFAULT NULL::bigint, p_meta jsonb DEFAULT NULL::jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare pl places; c conversations; v_other uuid; v_id bigint; me profiles; v_preview text; v_first boolean; v_req boolean; v_meta jsonb := p_meta;
        v_cid text := left(nullif(p_meta ->> 'cid', ''), 64); v_priv text; v_ph text;
begin
  -- eyni mesaj ikinci dəfə gəlibsə — yenisini yaratmırıq
  if v_cid is not null then
    select id into v_id from messages
     where conv_id = p_conv and sender_id = auth.uid() and meta ->> 'cid' = v_cid and created_at > now() - interval '2 days'
     limit 1;
    if v_id is not null then return v_id; end if;
  end if;
  perform public.rl_hit('msg_m', 40, 60); perform public.rl_hit('msg_d', 2000, 86400);
  select * into c from conversations where id = p_conv;
  if c.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  v_other := case when auth.uid() = c.a then c.b else c.a end;
  if public.is_blocked_between(auth.uid(), v_other) then raise exception 'Bu istifadəçi ilə yazışma mümkün deyil'; end if;
  if c.closed_at is not null then
    raise exception '%', case when c.closed_by = auth.uid() then 'Söhbəti siz bağlamısınız — yazmaq üçün yenidən açın' else 'Qarşı tərəf söhbəti bağlayıb' end;
  end if;
  if p_kind not in ('text', 'photo', 'location', 'request', 'offer', 'slot', 'reserve', 'voice', 'meet', 'place', 'pro', 'contact') then raise exception 'Yanlış mesaj növü'; end if;
  if p_kind = 'text' and trim(coalesce(p_body, '')) = '' then raise exception 'Mesaj boşdur'; end if;
  if p_kind = 'photo' and coalesce(array_length(p_photos, 1), 0) = 0 then raise exception 'Şəkil seçin'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 10 then raise exception 'Bir dəfəyə ən çoxu 10 şəkil'; end if;
  if p_kind = 'location' and (p_lat is null or p_lng is null) then raise exception 'Məkan yoxdur'; end if;
  -- qapalı fayl yalnız bu söhbətin və göndərənin qovluğundan ola bilər
  v_priv := '^chat:' || p_conv || '/' || auth.uid() || '/';
  if p_kind = 'voice' and coalesce(v_meta ->> 'url', '') !~ '^https://' and coalesce(v_meta ->> 'url', '') !~ v_priv then raise exception 'Səs faylı yoxdur'; end if;
  foreach v_ph in array coalesce(p_photos, '{}') loop
    if v_ph like 'chat:%' and v_ph !~ v_priv then raise exception 'Şəkil bu söhbətə aid deyil'; end if;
  end loop;
  if p_kind = 'meet' and (p_lat is null or p_lng is null or coalesce(v_meta ->> 'at', '') = '') then raise exception 'Yer və vaxt seçin'; end if;
  -- 🏪 məkan kartı: yalnız xəritədəki aktiv obyekt; ad / koordinat serverdən götürülür (saxta kart olmasın)
  if p_kind = 'contact' then
    v_meta := public.contact_meta(v_meta);
    p_body := '📇 ' || coalesce(v_meta ->> 'name', v_meta ->> 'phone');
  end if;
  if p_kind = 'pro' then
    v_meta := public.pro_card(nullif(v_meta ->> 'user_id', '')::uuid);
    if v_meta is null then raise exception 'Xidmət göstərən tapılmadı'; end if;
    p_body := '🛠 ' || (v_meta ->> 'name');
  end if;
  if p_kind = 'place' then
    select * into pl from places where id = nullif(v_meta ->> 'place_id', '')::bigint and is_active;
    if pl.id is null then raise exception 'Məkan tapılmadı'; end if;
    v_meta := jsonb_build_object('place_id', pl.id, 'name', pl.name, 'cat', pl.category, 'img', coalesce(pl.image_url, pl.photos[1]),
                                 'addr', pl.address, 'partner', pl.is_partner, 'disc', pl.discount_text);
    p_lat := pl.lat; p_lng := pl.lng;
    p_body := '🏪 ' || pl.name; -- köhnə versiyalarda da mətn kimi görünsün
  end if;
  if p_kind in ('offer', 'slot', 'reserve', 'meet') then v_meta := coalesce(v_meta, '{}'::jsonb) || jsonb_build_object('status', 'pending'); end if;
  -- cid server tərəfindən dəyişdirilən meta-da da qalsın
  if v_cid is not null then v_meta := coalesce(v_meta, '{}'::jsonb) || jsonb_build_object('cid', v_cid); end if;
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
                           when 'pro' then '🛠 ' || coalesce(v_meta ->> 'name', 'Xidmət göstərən')
                           when 'contact' then '📇 ' || coalesce(v_meta ->> 'name', 'Kontakt')
                           when 'meet' then '📍 Görüş: yer və vaxt' || coalesce(' · ' || nullif(v_meta ->> 'price', '') || ' ₼', '')
                           else left(trim(p_body), 120) end;
  update conversations set last_at = now(), last_text = v_preview,
         a_read_at = case when auth.uid() = a then now() else a_read_at end,
         b_read_at = case when auth.uid() = b then now() else b_read_at end,
         a_hidden_at = null, b_hidden_at = null
   where id = p_conv;
  perform public.notify_users(array[v_other], case when v_req then '📩 Mesaj istəyi: ' || me.full_name else me.full_name end, v_preview,
    jsonb_build_object('screen', 'chat', 'id', p_conv, 'cat', 'message'));

  if p_kind = 'text' then perform public.pro_faq_auto(p_conv, v_other, p_body); end if;
  -- avto-cavab: xidmət göstərən işdə / iş vaxtı deyil → 6 saatda bir dəfə avtomatik cavab
  if exists (select 1 from pros p where p.user_id = v_other and p.status = 'approved' and p.auto_reply)
     and not public.pro_is_open(v_other)
     and not exists (select 1 from messages m where m.conv_id = p_conv and m.sender_id = v_other and (m.meta ->> 'auto') = 'true' and m.created_at > now() - interval '6 hours') then
    insert into messages(conv_id, sender_id, kind, body, meta) values (p_conv, v_other, 'text', public.pro_auto_text(v_other), jsonb_build_object('auto', true));
  end if;
  return v_id;
end $function$;

create index if not exists messages_cid_idx on public.messages (conv_id, sender_id, (meta ->> 'cid')) where meta ? 'cid';
