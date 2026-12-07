-- 0045: mesajlar — səsli mesaj, «görüş» kartı (yer + vaxt + qiymət → qəbul → yola çıxdım / çatdım / bitdi),
--       əlaqə istəyini geri götürmək və paylaşılmış əlaqəni silmək
alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check check (kind in ('text', 'photo', 'location', 'request', 'system', 'offer', 'slot', 'reserve', 'voice', 'meet'));

create or replace function public.send_message_x(p_conv bigint, p_kind text, p_body text, p_photos text[] default '{}', p_lat double precision default null,
                                                 p_lng double precision default null, p_reply bigint default null, p_request bigint default null, p_meta jsonb default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare c conversations; v_other uuid; v_id bigint; me profiles; v_preview text; v_first boolean; v_req boolean; v_meta jsonb := p_meta;
begin
  select * into c from conversations where id = p_conv;
  if c.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  v_other := case when auth.uid() = c.a then c.b else c.a end;
  if public.is_blocked_between(auth.uid(), v_other) then raise exception 'Bu istifadəçi ilə yazışma mümkün deyil'; end if;
  if c.closed_at is not null then
    raise exception '%', case when c.closed_by = auth.uid() then 'Söhbəti siz bağlamısınız — yazmaq üçün yenidən açın' else 'Qarşı tərəf söhbəti bağlayıb' end;
  end if;
  if p_kind not in ('text', 'photo', 'location', 'request', 'offer', 'slot', 'reserve', 'voice', 'meet') then raise exception 'Yanlış mesaj növü'; end if;
  if p_kind = 'text' and trim(coalesce(p_body, '')) = '' then raise exception 'Mesaj boşdur'; end if;
  if p_kind = 'photo' and coalesce(array_length(p_photos, 1), 0) = 0 then raise exception 'Şəkil seçin'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 10 then raise exception 'Bir dəfəyə ən çoxu 10 şəkil'; end if;
  if p_kind = 'location' and (p_lat is null or p_lng is null) then raise exception 'Məkan yoxdur'; end if;
  if p_kind = 'voice' and coalesce(v_meta ->> 'url', '') !~ '^https://' then raise exception 'Səs faylı yoxdur'; end if;
  if p_kind = 'meet' and (p_lat is null or p_lng is null or coalesce(v_meta ->> 'at', '') = '') then raise exception 'Yer və vaxt seçin'; end if;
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

create or replace function public.chat_card_answer(p_msg bigint, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare m messages; c conversations; v_txt text;
begin
  select * into m from messages where id = p_msg;
  select * into c from conversations where id = m.conv_id;
  if m.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  if m.sender_id = auth.uid() then raise exception 'Öz təklifinizə cavab verə bilməzsiniz'; end if;
  if m.kind not in ('offer', 'slot', 'reserve', 'meet') or coalesce(m.meta ->> 'status', '') <> 'pending' then raise exception 'Artıq cavab verilib'; end if;
  update messages set meta = meta || jsonb_build_object('status', case when p_accept then 'accepted' else 'declined' end,
                                                          'answered_at', now(), 'answer_note', nullif(trim(coalesce(p_note, '')), ''))
   where id = p_msg;
  v_txt := case m.kind when 'offer' then case when p_accept then '✅ Təklif qəbul edildi' else '✖️ Təklif qəbul edilmədi' end
                       when 'slot' then case when p_accept then '✅ Vaxt təsdiqləndi' else '✖️ Bu vaxt uyğun deyil' end
                       when 'meet' then case when p_accept then '✅ Görüş təsdiqləndi — yer, vaxt və qiymət razılaşdırıldı' else '✖️ Görüş qəbul edilmədi' end
                       else case when p_accept then '✅ Rezerv təsdiqləndi' else '✖️ Rezerv mümkün olmadı' end end
           || coalesce(' — ' || nullif(trim(coalesce(p_note, '')), ''), '');
  insert into messages(conv_id, sender_id, kind, body, reply_to) values (m.conv_id, auth.uid(), 'text', v_txt, m.id);
  update conversations set last_at = now(), last_text = v_txt where id = m.conv_id;
  perform public.notify_users(array[m.sender_id], (select full_name from profiles where id = auth.uid()), v_txt,
    jsonb_build_object('screen', 'chat', 'id', m.conv_id, 'cat', 'message'));
end $$;
grant execute on function public.chat_card_answer(bigint, boolean, text) to authenticated;

-- görüşün gedişatı: qəbul edən «yola çıxdım» → «çatdım»; hər iki tərəf «bitdi» və ya «ləğv»
create or replace function public.chat_meet_step(p_msg bigint, p_step text) returns json
language plpgsql security definer set search_path = public as $$
declare m messages; c conversations; v_other uuid; v_txt text; v_me text;
begin
  select * into m from messages where id = p_msg;
  select * into c from conversations where id = m.conv_id;
  if m.id is null or m.kind <> 'meet' or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  if p_step not in ('onway', 'arrived', 'done', 'cancel') then raise exception 'Yanlış addım'; end if;
  if coalesce(m.meta ->> 'step', '') in ('done', 'cancel') then raise exception 'Görüş artıq bağlanıb'; end if;
  if p_step in ('onway', 'arrived') then
    if m.meta ->> 'status' <> 'accepted' then raise exception 'Əvvəl görüş təsdiqlənməlidir'; end if;
    if m.sender_id = auth.uid() then raise exception 'Bunu görüşü qəbul edən tərəf qeyd edir'; end if;
  end if;
  if p_step = 'cancel' and m.meta ->> 'status' = 'pending' and m.sender_id <> auth.uid() then raise exception 'Təklifi rədd edin'; end if;
  update messages set meta = meta || jsonb_build_object('step', p_step, 'step_at', now(),
                         'steps', coalesce(meta -> 'steps', '{}'::jsonb) || jsonb_build_object(p_step, now()))
   where id = p_msg;
  v_txt := case p_step when 'onway' then '🚗 Yola çıxdım' when 'arrived' then '📍 Çatdım — gözləyirəm'
                       when 'done' then '✅ Görüş başa çatdı' else '✖️ Görüş ləğv edildi' end;
  insert into messages(conv_id, sender_id, kind, body, reply_to) values (m.conv_id, auth.uid(), 'text', v_txt, m.id);
  update conversations set last_at = now(), last_text = v_txt where id = m.conv_id;
  v_other := case when auth.uid() = c.a then c.b else c.a end;
  select full_name into v_me from profiles where id = auth.uid();
  perform public.notify_users(array[v_other], coalesce(v_me, 'Qonşunuz'), v_txt, jsonb_build_object('screen', 'chat', 'id', m.conv_id, 'cat', 'message'));
  return (select meta from messages where id = p_msg)::json;
end $$;
grant execute on function public.chat_meet_step(bigint, text) to authenticated;

-- əlaqə istəyini geri götür (hələ cavab verilməyib)
create or replace function public.contact_withdraw(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from contact_requests where id = p_id and from_id = auth.uid() and status in ('pending', 'declined');
  if not found then raise exception 'İstək tapılmadı'; end if;
end $$;
-- paylaşılmış əlaqəni sil: nömrələr yenidən gizlənir (hər iki tərəf edə bilər)
create or replace function public.contact_remove(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from contact_requests where id = p_id and status = 'accepted' and auth.uid() in (from_id, to_id);
  if not found then raise exception 'Əlaqə tapılmadı'; end if;
end $$;
-- profildən: bu şəxsə göndərdiyim gözləyən istəyi geri götür
create or replace function public.contact_withdraw_to(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from contact_requests where from_id = auth.uid() and to_id = p_user and status = 'pending';
$$;
grant execute on function public.contact_withdraw(bigint), public.contact_remove(bigint), public.contact_withdraw_to(uuid) to authenticated;
