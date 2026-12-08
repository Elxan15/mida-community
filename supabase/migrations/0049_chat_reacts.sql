-- 0049: mesajlar bildiriş siyahısına düşmür (yalnız telefona mesaj kimi gedir), ikon sayına oxunmamış söhbətlər daxildir;
--       ❤️ WhatsApp kimi mesaja reaksiya (basıb saxla → ürək, gülüş...)

create or replace function public.notify_users(p_users uuid[], p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int; v_msg boolean; v_cat text := public.notif_cat(coalesce(p_data, '{}'::jsonb));
begin
  if auth.uid() is not null and exists (select 1 from profiles where id = auth.uid() and is_demo) then
    p_users := array(select u from unnest(p_users) u where u = auth.uid());
  end if;
  -- mesajlar (şəxsi və icma) telefona mesaj kimi gedir, amma «Bildirişlər» siyahısına və sayğacına düşmür
  v_msg := coalesce(p_data->>'screen', '') in ('chat', 'hall');
  if v_msg then
    delete from notifications where user_id = any(p_users) and data->>'screen' in ('chat', 'hall') and created_at < now() - interval '1 day';
  end if;
  insert into notifications(user_id, title, body, data, read_at)
    select distinct u, p_title, coalesce(p_body, ''), coalesce(p_data, '{}'::jsonb), case when v_msg then now() end
      from unnest(p_users) u
      join profiles p on p.id = u and p.status = 'active'
     where u is not null
       and (v_cat in ('system','contact','bonus') or coalesce((p.notif_prefs->>v_cat)::boolean, true));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.notify_users(uuid[], text, text, jsonb) from public, anon, authenticated;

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
  -- ikon üzərindəki say: oxunmamış bildirişlər + oxunmamış söhbətlər (mesajlar bildiriş siyahısına düşmür)
  select count(*) into v_badge from notifications where user_id = new.user_id and read_at is null;
  v_badge := v_badge + (select count(*) from conversations c
     where new.user_id in (c.a, c.b)
       and exists (select 1 from messages m where m.conv_id = c.id and m.sender_id is distinct from new.user_id and m.sender_id is not null
                     and m.created_at > coalesce(case when new.user_id = c.a then c.a_read_at else c.b_read_at end, 'epoch'::timestamptz)));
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

-- köhnə mesaj bildirişləri siyahıdan təmizlənsin
update notifications set read_at = coalesce(read_at, now()) where data->>'screen' in ('chat', 'hall') and read_at is null;
delete from notifications where data->>'screen' in ('chat', 'hall') and created_at < now() - interval '1 day';

-- ❤️ reaksiyalar: { "<istifadəçi id>": "❤️" } — iki nəfərlik söhbətdə sadə və yüngül
alter table messages add column if not exists reacts jsonb not null default '{}'::jsonb;

create or replace function public.chat_react(p_msg bigint, p_emoji text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m messages; c conversations; v jsonb; me profiles; v_other uuid;
begin
  select * into m from messages where id = p_msg;
  select * into c from conversations where id = m.conv_id;
  if m.id is null or auth.uid() not in (c.a, c.b) then raise exception 'İcazə yoxdur'; end if;
  if m.deleted_at is not null then raise exception 'Mesaj geri alınıb'; end if;
  if p_emoji is not null and p_emoji not in ('❤️', '👍', '😂', '😮', '😢', '🙏', '🔥', '👏') then raise exception 'Bu reaksiya olmaz'; end if;
  v := coalesce(m.reacts, '{}'::jsonb);
  if p_emoji is null or v->>auth.uid()::text = p_emoji then v := v - auth.uid()::text;
  else v := v || jsonb_build_object(auth.uid()::text, p_emoji); end if;
  update messages set reacts = v where id = m.id;
  -- başqasının mesajına reaksiya → ona qısa xəbər (mesaj kimi)
  if p_emoji is not null and v ? auth.uid()::text and m.sender_id is not null and m.sender_id <> auth.uid() then
    select * into me from profiles where id = auth.uid();
    perform public.notify_users(array[m.sender_id], me.full_name,
      p_emoji || ' ' || coalesce('«' || left(nullif(m.body, ''), 60) || '»', 'mesajınıza') || ' — reaksiya',
      jsonb_build_object('screen', 'chat', 'id', m.conv_id, 'cat', 'message'));
  end if;
  return v;
end $$;
grant execute on function public.chat_react(bigint, text) to authenticated;

-- 📍 xidmət göstərənin iş yeri: «evdə işləyirəm, 5-ci bina, 1-ci mərtəbə» — xəritədə nöqtə + qeyd, profildə Yol / AR
alter table pros add column if not exists work_lat double precision;
alter table pros add column if not exists work_lng double precision;
alter table pros add column if not exists work_note text;

create or replace function public.pro_set_place(p_lat double precision, p_lng double precision, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pros where user_id = auth.uid()) then raise exception 'Əvvəlcə xidmət göstərən kimi qeydiyyatdan keçin'; end if;
  if (p_lat is null) <> (p_lng is null) or (p_lat is not null and (p_lat not between -90 and 90 or p_lng not between -180 and 180)) then raise exception 'Yer düzgün deyil'; end if;
  update pros set work_lat = p_lat, work_lng = p_lng, work_note = case when p_lat is null then null else nullif(left(trim(coalesce(p_note, '')), 160), '') end
   where user_id = auth.uid();
end $$;
grant execute on function public.pro_set_place(double precision, double precision, text) to authenticated;

-- 🔔 «Elan tapılmadı»: elan / alqı-satqı silinəndə ona aid bildirişlər də silinsin; köhnə «yetim» bildirişlər təmizlənsin
create or replace function public.trg_notif_orphans() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where data->>'id' = old.id::text
     and data->>'screen' = any(case tg_table_name when 'announcements' then array['ann', 'announcement'] else array['listing'] end);
  return old;
end $$;
drop trigger if exists notif_orphans_ann on announcements;
create trigger notif_orphans_ann after delete on announcements for each row execute function public.trg_notif_orphans();
drop trigger if exists notif_orphans_listing on listings;
create trigger notif_orphans_listing after delete on listings for each row execute function public.trg_notif_orphans();

delete from notifications n where n.data->>'screen' in ('ann', 'announcement')
   and not exists (select 1 from announcements a where a.id::text = n.data->>'id');
delete from notifications n where n.data->>'screen' = 'listing'
   and not exists (select 1 from listings l where l.id::text = n.data->>'id');
