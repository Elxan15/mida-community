-- MİDA Asistan: API-siz köməkçi. Niyyət lüğəti + ağıllı axtarış + bilik bazası + admin modulları (gecə növbətçisi, moderator, hesabat)
create extension if not exists pg_trgm;

-- mətni sadələşdir: kiçik hərf, ə→e, ş→s ..., durğu işarələri → boşluq
create or replace function public.ai_norm(p text) returns text language sql immutable as $$
  select trim(regexp_replace(translate(lower(coalesce(p, '')), 'əışçğöüİƏIŞÇĞÖÜ', 'eiscgouieiscgou'), '[^a-z0-9а-яё ]+', ' ', 'g'));
$$;

-- ═══ cədvəllər ═══
create table if not exists ai_intents (
  id serial primary key,
  key text unique not null,
  title text not null,
  emoji text not null default '🤖',
  keywords text[] not null default '{}',
  reply text,
  actions jsonb not null default '[]',
  audience text not null default 'resident' check (audience in ('resident', 'admin')),
  enabled boolean not null default true,
  builtin boolean not null default false,
  sort int not null default 100,
  hits int not null default 0
);
create table if not exists ai_kb (
  id serial primary key,
  question text not null,
  answer text not null,
  keywords text[] not null default '{}',
  enabled boolean not null default true,
  hits int not null default 0,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists ai_unanswered (
  id bigserial primary key,
  user_id uuid references profiles(id) on delete cascade,
  text text not null,
  status text not null default 'open' check (status in ('open', 'answered', 'ignored')),
  answer text,
  created_at timestamptz not null default now()
);
create table if not exists ai_flags (
  id bigserial primary key,
  kind text not null,
  ref_id bigint,
  ref_uuid uuid,
  reason text not null,
  snippet text,
  status text not null default 'open' check (status in ('open', 'ok', 'removed')),
  created_at timestamptz not null default now(),
  unique (kind, ref_id, reason)
);
create table if not exists ai_log (
  id bigserial primary key, user_id uuid, text text, intent text, created_at timestamptz not null default now()
);
alter table ai_intents enable row level security;
alter table ai_kb enable row level security;
alter table ai_unanswered enable row level security;
alter table ai_flags enable row level security;
alter table ai_log enable row level security;
drop policy if exists ai_intents_admin on ai_intents;
create policy ai_intents_admin on ai_intents for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists ai_kb_read on ai_kb;
create policy ai_kb_read on ai_kb for select using (enabled or public.is_admin());
drop policy if exists ai_kb_admin on ai_kb;
create policy ai_kb_admin on ai_kb for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists ai_un_admin on ai_unanswered;
create policy ai_un_admin on ai_unanswered for all using (public.is_admin() or user_id = auth.uid()) with check (public.is_admin());
drop policy if exists ai_flags_admin on ai_flags;
create policy ai_flags_admin on ai_flags for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on ai_intents, ai_kb, ai_unanswered, ai_flags to authenticated;
grant usage, select on all sequences in schema public to authenticated;

insert into app_settings(key, value) values ('ai', '{"assistant":true,"night_watch":true,"moderator":true,"weekly_report":true,"stale_reminder":true,"bad_words":["axmaq","eşşək","gicbəsər","alçaq","əclaf","qəhbə","dələduz"]}')
  on conflict (key) do nothing;
create or replace function public.ai_on(p_mod text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value::jsonb ->> p_mod)::boolean from app_settings where key = 'ai'), true);
$$;

-- ═══ hazır niyyətlər (admin söndürə, sözlərini dəyişə bilər) ═══
insert into ai_intents(key, title, emoji, keywords, reply, builtin, sort) values
  ('greet', 'Salamlaşma', '👋', array['salam','sagol','sag ol','necesen','hello','privet','привет','здравствуйте'], null, true, 1),
  ('help', 'Nə bacarıram', '🤖', array['komek','ne bacarirsan','nece','help','помощь','yardim'], null, true, 2),
  ('brief', 'Bu günün xülasəsi', '☀️', array['xulase','bu gun','ne var','yenilik','xeber','sabah','сводка','новости'], null, true, 3),
  ('su', 'Su problemi', '💧', array['su ','suyu','suyum','sular','su yox','su kesil','su gelmir','su axmir','воды','вода'], null, true, 10),
  ('isiq', 'İşıq problemi', '⚡', array['isiq','elektrik','svet','cereyan','свет','электрич'], null, true, 11),
  ('qaz', 'Qaz problemi', '🔥', array['qaz','gaz','газ'], null, true, 12),
  ('lift', 'Lift problemi', '🛗', array['lift','лифт'], null, true, 13),
  ('istilik', 'İstilik problemi', '🌡', array['istilik','kombi','batareya','radiator','soyuqdur','отоплен'], null, true, 14),
  ('internet', 'İnternet problemi', '📶', array['internet','wifi','интернет'], null, true, 15),
  ('usta', 'Usta tap', '🔧', array['usta','santexnik','elektrikci','temir','kran','axir','sizma','tort','bisir','muellim','dayə','daye','temizlik','мастер','ремонт','сантехник'], null, true, 20),
  ('place', 'Yaxınlıqda nə var', '📍', array['aptek','market','kafe','restoran','berber','gozellik','magaza','dukan','harada','yaxin','аптек','магазин','кафе'], null, true, 21),
  ('phone', 'Nömrə tap', '📞', array['nomre','telefon','zeng','idare','номер','телефон'], null, true, 5),
  ('partner', 'Endirimlər', '🎁', array['endirim','bonus','aksiya','flas','partnyor','скидк','бонус'], null, true, 23),
  ('ride', 'Yolüstü', '🚗', array['yolustu','gedirem','aparin','masin','taksi','попутк'], null, true, 24),
  ('listing', 'Elanlar', '🏠', array['ev ','menzil','kiraye','satiram','aliram','elan','квартир','аренд'], null, true, 25),
  ('card', 'Sakin kartı', '🔳', array['kart','qr','карт'], null, true, 26)
on conflict (key) do nothing;

-- ═══ əsas funksiya: sual → cavab, kartlar, düymələr ═══
create or replace function public.ai_ask(p_text text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare
  me profiles; q text := ' ' || public.ai_norm(p_text) || ' '; v_int ai_intents; v_best int := 0; v_sc int; r ai_intents;
  v_reply text; v_cards json := '[]'; v_actions json := '[]'; v_inc incidents; v_n int; v_kb_id int; v_kb_ans text; v_sim real; v_words text;
  v_bname text; v_kind text;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Giriş edin'; end if;
  if not public.ai_on('assistant') then
    return json_build_object('reply', 'MİDA Asistan hazırda söndürülüb.', 'cards', '[]'::json, 'actions', '[]'::json);
  end if;
  select name into v_bname from buildings where id = me.building_id;
  -- 1) bilik bazası (admin cavabları hazır niyyətlərdən üstündür)
  select k.id, k.answer, greatest(similarity(public.ai_norm(k.question), q),
         case when exists (select 1 from unnest(k.keywords) w where position(' ' || public.ai_norm(w) in q) > 0) then 0.6 else 0 end)
    into v_kb_id, v_kb_ans, v_sim
    from ai_kb k where k.enabled order by 3 desc limit 1;
  if v_kb_id is not null and v_sim >= 0.35 then
    update ai_kb set hits = hits + 1 where id = v_kb_id;
    insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), 'kb:' || v_kb_id);
    return json_build_object('reply', v_kb_ans, 'cards', '[]'::json, 'actions', '[]'::json, 'intent', 'kb');
  end if;
  -- 2) niyyəti tap: neçə açar söz uyğun gəlir
  for r in select * from ai_intents where enabled and audience = 'resident' order by sort loop
    select count(*) into v_sc from unnest(r.keywords) k where position(' ' || public.ai_norm(k) in q) > 0;
    if v_sc > v_best then v_best := v_sc; v_int := r; end if;
  end loop;
  -- açar sözləri çıxarılmış "təmiz" axtarış sözü
  v_words := trim(regexp_replace(q, '\m(salam|menim|mene|bize|bizim|lazimdir|lazim|var|yox|harada|haradadir|ne|nece|ver|tap|goster|zehmet|olmasa|bir|bu|da|de|ile|ucun)\M', ' ', 'g'));

  if v_int.key is null then
    -- hər yerdə axtarış (obyekt, nömrə, usta)
    select coalesce(json_agg(x), '[]'::json) into v_cards from (
      (select 'place' as type, p.id::text as id, p.name as title, coalesce(p.discount_text, p.address, '') as sub, '📍' as emoji
         from places p where p.is_active and similarity(public.ai_norm(p.name), v_words) > 0.3 order by similarity(public.ai_norm(p.name), v_words) desc limit 3)
      union all
      (select 'phone', b.id::text, b.name, b.phone, '📞' from phonebook b
         where b.is_active and similarity(public.ai_norm(b.name), v_words) > 0.3 order by similarity(public.ai_norm(b.name), v_words) desc limit 3)
    ) x;
    if json_array_length(v_cards) > 0 then
      insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), 'search');
      return json_build_object('reply', 'Bunları tapdım 👇', 'cards', v_cards, 'actions', '[]'::json, 'intent', 'search');
    end if;
    insert into ai_unanswered(user_id, text) values (me.id, left(p_text, 500));
    insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), 'unknown');
    return json_build_object('reply', 'Bunu hələ bilmirəm 🤔 Sualınızı adminə ötürdüm, cavab gələn kimi bildiriş alacaqsınız. Bu arada aşağıdakılardan birini seçə bilərsiniz.',
      'cards', '[]'::json, 'intent', 'unknown',
      'actions', json_build_array(json_build_object('label', '📞 Telefon kitabçası', 'route', '/phonebook'),
                                  json_build_object('label', '📣 Problem bildir', 'route', '/problems/new'),
                                  json_build_object('label', '💬 Binamdan soruş', 'route', '/bq')));
  end if;

  update ai_intents set hits = hits + 1 where id = v_int.id;
  insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), v_int.key);

  if v_int.key in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet') then
    v_kind := v_int.key;
    select * into v_inc from incidents i where i.kind = v_kind and i.status in ('active', 'pending')
       and ((i.scope = 'building' and i.building_id = me.building_id) or (i.scope = 'area' and i.area_id = me.area_id) or i.scope = 'global')
     order by i.confirm_count desc, i.created_at desc limit 1;
    if v_inc.id is not null then
      v_reply := v_int.emoji || ' ' || coalesce(v_bname, 'Binanız') || ' üçün artıq bildiriş var: ' || v_inc.confirm_count || ' qonşu təsdiqləyib'
                 || case when v_inc.eta is not null then '. Təxmini həll: ' || v_inc.eta else '' end
                 || case when v_inc.admin_message is not null then '. Admin: ' || v_inc.admin_message else '' end || '.';
      v_actions := json_build_array(
        json_build_object('label', '👥 Məndə də', 'rpc', 'confirm_incident', 'args', json_build_object('p_id', v_inc.id), 'ok', 'Səsiniz əlavə olundu ✅'),
        json_build_object('label', 'Ətraflı', 'route', '/problems/' || v_inc.id));
    else
      v_reply := v_int.emoji || ' Hələ heç kim bildirməyib. İlk siz bildirin — qonşular təsdiqlədikcə admin dərhal xəbər tutacaq.';
      v_actions := json_build_array(json_build_object('label', v_int.emoji || ' Problem bildir', 'route', '/problems/new', 'params', json_build_object('kind', v_kind)));
    end if;
    select coalesce(json_agg(json_build_object('type', 'phone', 'id', b.id::text, 'title', b.name, 'sub', b.phone, 'emoji', '📞')), '[]'::json) into v_cards
      from (select * from phonebook b where b.is_active and (public.ai_norm(b.name) like '%' || v_kind || '%'
             or (v_kind = 'su' and public.ai_norm(b.name) ~ 'su |su$|kanal|azersu') or (v_kind = 'isiq' and public.ai_norm(b.name) ~ 'isiq|elektrik|azerisiq')
             or (v_kind = 'qaz' and public.ai_norm(b.name) ~ 'qaz|azeriqaz') or (v_kind = 'lift' and public.ai_norm(b.name) ~ 'lift')) order by sort_order limit 2) b;

  elsif v_int.key = 'greet' then
    select count(*) into v_n from incidents i where i.status = 'active' and i.building_id = me.building_id;
    v_reply := 'Salam, ' || split_part(me.full_name, ' ', 1) || '! 👋 ' ||
      case when v_n > 0 then coalesce(v_bname, 'Binanızda') || ' ' || v_n || ' aktiv problem var.' else coalesce(v_bname || 'də', 'Binanızda') || ' hər şey qaydasındadır ☀️' end
      || ' Nə ilə kömək edim?';
    v_actions := json_build_array(json_build_object('label', '☀️ Bu günün xülasəsi', 'ask', 'xülasə'), json_build_object('label', '🤖 Nə bacarırsan?', 'ask', 'kömək'));

  elsif v_int.key = 'help' then
    v_reply := 'Mən MİDA Asistanam 🤖 Bunları bacarıram:' || chr(10) || '• "su yoxdur" — binanızdakı vəziyyəti deyib təsdiqləyərəm' || chr(10) ||
      '• "kran axır", "tort" — usta taparam' || chr(10) || '• "aptek", "market" — yaxınlıqdakı yerləri göstərərəm' || chr(10) ||
      '• "su idarəsinin nömrəsi" — kitabçadan taparam' || chr(10) || '• "endirim" — bu günün təkliflərini deyərəm' || chr(10) || '• "xülasə" — bu günün qısa icmalı';

  elsif v_int.key = 'brief' then
    v_reply := '☀️ Bu gün:' || chr(10) ||
      '• ' || coalesce(v_bname, 'Binanız') || ': ' || coalesce((select string_agg(distinct k.lbl, ', ') from incidents i
           cross join lateral (select case i.kind when 'su' then '💧 su yoxdur' when 'isiq' then '⚡ işıq yoxdur' when 'qaz' then '🔥 qaz yoxdur' when 'lift' then '🛗 lift işləmir' else 'problem var' end as lbl) k
           where i.status = 'active' and i.building_id = me.building_id), 'hər şey qaydasındadır ✅') || chr(10) ||
      '• ⚡ Flaş təklif: ' || coalesce((select string_agg(p.name || ' — ' || p.flash_text, '; ') from (select * from places where flash_until > now() and is_partner order by flash_until limit 2) p), 'hələ yoxdur') || chr(10) ||
      '• 🚗 Yolüstü: ' || (select count(*) from rides where status = 'open' and depart_at between now() and now() + interval '18 hours') || ' aktiv' || chr(10) ||
      '• 📣 Yeni elanlar: ' || (select count(*) from announcements where created_at > now() - interval '1 day');
    v_actions := json_build_array(json_build_object('label', '⚡ Problemlər', 'route', '/problems'), json_build_object('label', '🎁 Partnyorlar', 'route', '/partners'));

  elsif v_int.key = 'usta' then
    select coalesce(json_agg(x), '[]'::json) into v_cards from (
      select 'pro' as type, p.user_id::text as id, pr.full_name as title,
             coalesce(sc.name, '') || case when p.rating_count > 0 then ' · ⭐ ' || p.rating_avg else '' end as sub,
             case when p.boost_until > now() then '⭐' else '🔧' end as emoji
        from pros p join profiles pr on pr.id = p.user_id
        left join lateral (select c.name from pro_categories pc join service_categories c on c.id = pc.category_id
                            where pc.user_id = p.user_id order by similarity(public.ai_norm(c.name), v_words) desc limit 1) sc on true
       where p.status = 'approved'
         and exists (select 1 from pro_categories pc join service_categories c on c.id = pc.category_id
                      where pc.user_id = p.user_id and (similarity(public.ai_norm(c.name), v_words) > 0.15 or v_words like '%' || left(public.ai_norm(c.name), 4) || '%'))
       order by (p.boost_until > now()) desc nulls last, p.rating_avg desc nulls last limit 3) x;
    v_reply := case when json_array_length(v_cards) > 0 then '🔧 Bu işi görən qonşular:' else '🔧 Hansı xidmət lazımdır? Seçin və ya sorğu göndərin — uyğun mütəxəssislər qiymət təklif edəcək.' end;
    select json_build_array(json_build_object('label', '🛠 Sorğu göndər', 'route', '/services/new'))::jsonb
           || coalesce((select jsonb_agg(jsonb_build_object('label', c.name, 'ask', 'usta ' || c.name)) from (
                select c.name from service_categories c where c.is_active
                  and exists (select 1 from pro_categories pc join pros p on p.user_id = pc.user_id where pc.category_id = c.id and p.status = 'approved')
                order by c.sort_order limit 6) c), '[]'::jsonb)
      into v_actions;

  elsif v_int.key = 'place' then
    select coalesce(json_agg(x), '[]'::json) into v_cards from (
      select 'place' as type, p.id::text as id, p.name as title,
             coalesce(case when p.is_partner and p.discount_percent > 0 then '🎁 sakinlərə ' || trim(to_char(p.discount_percent, 'FM990')) || '%' end, p.hours, p.address, '') as sub,
             coalesce((select case c.icon when 'medical' then '💊' when 'cart' then '🛒' when 'restaurant' then '🍽' when 'flower' then '💐' else '📍' end
                         from place_categories c where c.slug = p.category), '📍') as emoji
        from places p left join place_categories c on c.slug = p.category
       where p.is_active and (similarity(public.ai_norm(c.name), v_words) > 0.2 or similarity(public.ai_norm(p.name), v_words) > 0.25
             or v_words like '%' || left(public.ai_norm(coalesce(c.name, '')), 4) || '%')
       order by p.is_partner desc, similarity(public.ai_norm(p.name), v_words) desc limit 4) x;
    v_reply := case when json_array_length(v_cards) > 0 then '📍 Yaxınlıqda:' else '📍 Nə axtarırsınız? Birini seçin:' end;
    select coalesce((select jsonb_agg(jsonb_build_object('label', c.name, 'ask', 'harada ' || c.name)) from (
              select c.name from place_categories c
               where exists (select 1 from places p where p.category = c.slug and p.is_active)
                 and position(left(public.ai_norm(c.name), 4) in v_words) = 0
               order by c.sort_order limit 6) c), '[]'::jsonb)
           || jsonb_build_array(jsonb_build_object('label', '🗺 Xəritə', 'route', '/(tabs)/map'))
      into v_actions;

  elsif v_int.key = 'phone' then
    select coalesce(json_agg(x), '[]'::json) into v_cards from (
      select 'phone' as type, b.id::text as id, b.name as title, b.phone as sub, '📞' as emoji from phonebook b
       where b.is_active and (similarity(public.ai_norm(b.name), v_words) > 0.15 or public.ai_norm(b.name) like '%' || split_part(trim(v_words), ' ', 1) || '%')
       order by similarity(public.ai_norm(b.name), v_words) desc limit 4) x;
    v_reply := case when json_array_length(v_cards) > 0 then '📞 Kitabçada tapdım:' else '📞 Kitabçada tapa bilmədim. Bütün siyahıya baxın:' end;
    v_actions := json_build_array(json_build_object('label', '📞 Telefon kitabçası', 'route', '/phonebook'));

  elsif v_int.key = 'partner' then
    select coalesce(json_agg(x), '[]'::json) into v_cards from (
      select 'place' as type, p.id::text as id, p.name as title,
             coalesce(case when p.flash_until > now() then '⚡ ' || p.flash_text end, p.discount_text, '') as sub,
             case when p.flash_until > now() then '⚡' else '🎁' end as emoji
        from places p where p.is_active and p.is_partner order by (p.flash_until > now()) desc nulls last, p.discount_percent desc limit 4) x;
    v_reply := '🎁 Sakin kartı ilə bu endirimlər keçərlidir:';
    v_actions := json_build_array(json_build_object('label', '🔳 Sakin kartım', 'route', '/card'), json_build_object('label', 'Hamısı', 'route', '/partners'));

  else
    v_reply := v_int.emoji || ' ' || coalesce(v_int.reply, v_int.title);
    v_actions := case v_int.key
      when 'ride' then json_build_array(json_build_object('label', '🚗 Yolüstü', 'route', '/rides'))
      when 'listing' then json_build_array(json_build_object('label', '🏠 Elanlar', 'route', '/emlak'))
      when 'card' then json_build_array(json_build_object('label', '🔳 Sakin kartı', 'route', '/card'))
      else coalesce(v_int.actions::json, '[]'::json) end;
  end if;
  if v_int.reply is not null and v_int.key in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet', 'usta', 'place', 'phone', 'partner') then
    v_reply := v_reply || chr(10) || v_int.reply;
  end if;
  return json_build_object('reply', v_reply, 'cards', v_cards, 'actions', v_actions, 'intent', v_int.key);
end $$;
grant execute on function public.ai_ask(text), public.ai_norm(text) to authenticated;

-- admin sualı cavablandırır → bilik bazasına düşür, sakinə bildiriş
create or replace function public.ai_answer(p_id bigint, p_answer text, p_to_kb boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare u ai_unanswered;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into u from ai_unanswered where id = p_id;
  update ai_unanswered set status = 'answered', answer = p_answer where id = p_id;
  if p_to_kb then insert into ai_kb(question, answer, created_by) values (u.text, p_answer, auth.uid()); end if;
  if u.user_id is not null then
    perform public.notify_users(array[u.user_id], '🤖 MİDA Asistan cavab verdi', left(u.text, 60) || ' → ' || left(p_answer, 120),
      jsonb_build_object('screen', 'ai', 'cat', 'system'));
  end if;
end $$;
grant execute on function public.ai_answer(bigint, text, boolean) to authenticated;

-- ═══ admin modulları ═══
-- 1) gecə növbətçisi: təcili sözlər, qaz/yanğın — dərhal adminə; 24 saat cavabsız qalanlar — xatırlatma
create or replace function public.ai_night_watch() returns json
language plpgsql security definer set search_path = public as $$
declare v_urgent int := 0; v_stale int := 0; r record;
begin
  if not public.ai_on('night_watch') then return null; end if;
  for r in select i.* from incidents i where i.created_at > now() - interval '40 minutes' and i.status in ('pending', 'active')
             and (i.kind = 'qaz' or public.ai_norm(coalesce(i.title, '') || ' ' || coalesce(i.note, '')) ~ '(yangin|tustu|qaz iyi|partlay|elektrik vurdu|su basir|basib)')
  loop
    insert into ai_flags(kind, ref_id, reason, snippet) values ('incident', r.id, 'urgent', left(coalesce(r.title, r.note, r.kind), 140))
      on conflict do nothing;
    if found then
      v_urgent := v_urgent + 1;
      perform public.notify_admins('🚨 Təcili: ' || coalesce(r.title, r.kind), coalesce(left(r.note, 120), 'MİDA Asistan təcili problem aşkarladı'),
        jsonb_build_object('screen', 'incident', 'id', r.id));
    end if;
  end loop;
  if public.ai_on('stale_reminder') and extract(hour from now() at time zone 'Asia/Baku') = 10 and extract(minute from now()) < 30 then
    select count(*) into v_stale from incidents where status = 'pending' and created_at < now() - interval '24 hours';
    v_stale := v_stale + (select count(*) from listings where status = 'pending' and created_at < now() - interval '24 hours')
                       + (select count(*) from pros where status = 'pending' and created_at < now() - interval '24 hours');
    if v_stale > 0 then
      perform public.notify_admins('⏳ ' || v_stale || ' sorğu 24 saatdan çoxdur gözləyir', 'MİDA Asistan: təsdiqlər bölməsinə baxın',
        jsonb_build_object('screen', 'admin_approvals'));
    end if;
  end if;
  return json_build_object('urgent', v_urgent, 'stale', v_stale);
end $$;

-- 2) moderator: pis söz, spam (eyni mətn 3+ dəfə), şübhəli link
create or replace function public.ai_moderate() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jsonb; v_text text; v_bad text; v_kind text := tg_table_name; v_uid uuid;
begin
  if not public.ai_on('moderator') then return new; end if;
  j := to_jsonb(new);
  v_text := public.ai_norm(coalesce(j->>'title', '') || ' ' || coalesce(j->>'body', '') || ' ' || coalesce(j->>'description', ''));
  v_uid := coalesce(j->>'author_id', j->>'owner_id', j->>'user_id')::uuid;
  select w into v_bad from jsonb_array_elements_text((select value::jsonb -> 'bad_words' from app_settings where key = 'ai')) w
   where position(public.ai_norm(w) in v_text) > 0 limit 1;
  if v_bad is not null then
    insert into ai_flags(kind, ref_id, ref_uuid, reason, snippet) values (v_kind, (j->>'id')::bigint, v_uid, 'bad_word', left(v_text, 140)) on conflict do nothing;
  elsif v_text ~ '(http|www\.|t\.me|bit\.ly)' and v_kind <> 'listings' then
    insert into ai_flags(kind, ref_id, ref_uuid, reason, snippet) values (v_kind, (j->>'id')::bigint, v_uid, 'link', left(v_text, 140)) on conflict do nothing;
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists ai_moderate on posts;
create trigger ai_moderate after insert on posts for each row execute function public.ai_moderate();
drop trigger if exists ai_moderate on post_comments;
create trigger ai_moderate after insert on post_comments for each row execute function public.ai_moderate();
drop trigger if exists ai_moderate on incident_comments;
create trigger ai_moderate after insert on incident_comments for each row execute function public.ai_moderate();
drop trigger if exists ai_moderate on listings;
create trigger ai_moderate after insert on listings for each row execute function public.ai_moderate();

-- 3) həftəlik hesabat (bazar 20:00 Bakı)
create or replace function public.ai_weekly_report() returns json
language plpgsql security definer set search_path = public as $$
declare v json;
begin
  if not public.ai_on('weekly_report') then return null; end if;
  select json_build_object(
    'problems', (select count(*) from incidents where created_at > now() - interval '7 days'),
    'resolved', (select count(*) from incidents where resolved_at > now() - interval '7 days'),
    'users', (select count(*) from profiles where created_at > now() - interval '7 days'),
    'scans', (select count(*) from card_scans where created_at > now() - interval '7 days'),
    'ai', (select count(*) from ai_log where created_at > now() - interval '7 days'),
    'unanswered', (select count(*) from ai_unanswered where status = 'open'),
    'top_building', (select b.name from incidents i join buildings b on b.id = i.building_id where i.created_at > now() - interval '7 days'
                      group by b.name order by count(*) desc limit 1)) into v;
  perform public.notify_admins('📊 Həftəlik hesabat',
    (v->>'problems') || ' problem (' || (v->>'resolved') || ' həll) · ' || (v->>'users') || ' yeni sakin · ' || (v->>'scans') || ' kart oxutma · AI: ' ||
    (v->>'ai') || ' sual, ' || (v->>'unanswered') || ' cavabsız', jsonb_build_object('screen', 'admin_ai'));
  return v;
end $$;

create or replace function public.ai_admin_overview() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'settings', (select value::jsonb from app_settings where key = 'ai'),
    'intents', (select coalesce(json_agg(i order by i.sort), '[]'::json) from ai_intents i),
    'kb', (select coalesce(json_agg(k order by k.id desc), '[]'::json) from ai_kb k),
    'unanswered', (select coalesce(json_agg(json_build_object('id', u.id, 'text', u.text, 'at', u.created_at, 'name', p.full_name) order by u.created_at desc), '[]'::json)
                     from ai_unanswered u left join profiles p on p.id = u.user_id where u.status = 'open'),
    'flags', (select coalesce(json_agg(f order by f.created_at desc), '[]'::json) from (select * from ai_flags where status = 'open' order by created_at desc limit 50) f),
    'stats', json_build_object('today', (select count(*) from ai_log where created_at > now() - interval '1 day'),
                               'week', (select count(*) from ai_log where created_at > now() - interval '7 days'),
                               'top', (select coalesce(json_agg(x), '[]'::json) from (select intent, count(*) n from ai_log where created_at > now() - interval '7 days' group by intent order by n desc limit 5) x)))
  where public.is_admin();
$$;
create or replace function public.ai_set_settings(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  update app_settings set value = ((select value::jsonb from app_settings where key = 'ai') || p)::text where key = 'ai';
end $$;
create or replace function public.ai_flag_resolve(p_id bigint, p_remove boolean) returns void
language plpgsql security definer set search_path = public as $$
declare f ai_flags;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into f from ai_flags where id = p_id;
  if p_remove then
    perform public.sys_on();
    if f.kind = 'posts' then delete from posts where id = f.ref_id;
    elsif f.kind = 'post_comments' then delete from post_comments where id = f.ref_id;
    elsif f.kind = 'incident_comments' then delete from incident_comments where id = f.ref_id;
    elsif f.kind = 'listings' then update listings set status = 'rejected', reject_note = 'Qaydalara uyğun deyil' where id = f.ref_id;
    end if;
  end if;
  update ai_flags set status = case when p_remove then 'removed' else 'ok' end where id = p_id;
end $$;
grant execute on function public.ai_admin_overview(), public.ai_set_settings(jsonb), public.ai_flag_resolve(bigint, boolean) to authenticated;

do $$ begin
  perform cron.unschedule('mida_ai_watch') where exists (select 1 from cron.job where jobname = 'mida_ai_watch');
  perform cron.schedule('mida_ai_watch', '*/15 * * * *', 'select public.ai_night_watch()');
  perform cron.unschedule('mida_ai_weekly') where exists (select 1 from cron.job where jobname = 'mida_ai_weekly');
  perform cron.schedule('mida_ai_weekly', '5 16 * * 0', 'select public.ai_weekly_report()');
exception when others then raise notice 'pg_cron yoxdur: %', sqlerrm;
end $$;
