-- v1.8: MİDA Asistan — iki dil, admin nömrə seçimi, reytinqə görə; əmlak bölməsi aç/bağla, əmlakçı paketləri, bildiriş limiti
alter table ai_intents add column if not exists phonebook_ids int[] not null default '{}';
create or replace function public.ai_l(p_ru boolean, p_az text, p_rutext text) returns text language sql immutable as $$
  select case when p_ru then p_rutext else p_az end;
$$;
create or replace function public.ai_status() returns json language sql stable security definer set search_path = public as $$
  select json_build_object('assistant', public.ai_on('assistant'));
$$;
grant execute on function public.ai_l(boolean, text, text), public.ai_status() to authenticated;

create or replace function public.ai_ask(p_text text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare
  me profiles; q text := ' ' || public.ai_norm(p_text) || ' '; v_int ai_intents; v_best int := 0; v_sc int; r ai_intents;
  v_reply text; v_cards json := '[]'; v_actions json := '[]'; v_inc incidents; v_n int; v_kb_id int; v_kb_ans text; v_sim real; v_words text;
  v_bname text; v_kind text; v_ru boolean;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Giriş edin'; end if;
  v_ru := coalesce(me.lang, 'az') = 'ru';
  if not public.ai_on('assistant') then
    return json_build_object('reply', public.ai_l(v_ru, 'MİDA Asistan hazırda söndürülüb.', 'MİDA Ассистент сейчас отключён.'), 'cards', '[]'::json, 'actions', '[]'::json);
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
         from places p where p.is_active and similarity(public.ai_norm(p.name), v_words) > 0.35 order by similarity(public.ai_norm(p.name), v_words) desc limit 3)
      union all
      (select 'phone', b.id::text, b.name, b.phone, '📞' from phonebook b
         where b.is_active and similarity(public.ai_norm(b.name), v_words) > 0.35 order by similarity(public.ai_norm(b.name), v_words) desc limit 3)
    ) x;
    if json_array_length(v_cards) > 0 then
      insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), 'search');
      return json_build_object('reply', public.ai_l(v_ru, 'Bunları tapdım 👇', 'Вот что нашёл 👇'), 'cards', v_cards, 'actions', '[]'::json, 'intent', 'search');
    end if;
    insert into ai_unanswered(user_id, text) values (me.id, left(p_text, 500));
    insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), 'unknown');
    return json_build_object('reply', public.ai_l(v_ru, 'Bunu hələ bilmirəm 🤔 Sualınızı adminə ötürdüm, cavab gələn kimi bildiriş alacaqsınız.', 'Пока не знаю ответа 🤔 Передал вопрос админу — придёт уведомление, когда ответят.'),
      'cards', '[]'::json, 'intent', 'unknown',
      'actions', json_build_array(json_build_object('label', public.ai_l(v_ru, '📞 Telefon kitabçası', '📞 Справочник'), 'route', '/phonebook'),
                                  json_build_object('label', public.ai_l(v_ru, '📣 Problem bildir', '📣 Сообщить о проблеме'), 'route', '/problems/new'),
                                  json_build_object('label', public.ai_l(v_ru, '💬 Binamdan soruş', '💬 Спросить соседей'), 'route', '/bq')));
  end if;

  update ai_intents set hits = hits + 1 where id = v_int.id;
  insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), v_int.key);

  if v_int.key in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet') then
    v_kind := v_int.key;
    select * into v_inc from incidents i where i.kind = v_kind and i.status in ('active', 'pending')
       and ((i.scope = 'building' and i.building_id = me.building_id) or (i.scope = 'area' and i.area_id = me.area_id) or i.scope = 'global')
     order by i.confirm_count desc, i.created_at desc limit 1;
    if v_inc.id is not null then
      v_reply := v_int.emoji || ' ' || public.ai_l(v_ru, coalesce(v_bname, 'Binanız') || ' üçün artıq bildiriş var: ' || v_inc.confirm_count || ' qonşu təsdiqləyib', coalesce(v_bname, 'Ваше здание') || ': уже сообщили, подтвердили ' || v_inc.confirm_count || ' соседей')
                 || case when v_inc.eta is not null then public.ai_l(v_ru, '. Təxmini həll: ', '. Примерно решат: ') || v_inc.eta else '' end
                 || case when v_inc.admin_message is not null then '. Admin: ' || v_inc.admin_message else '' end || '.';
      v_actions := json_build_array(
        json_build_object('label', public.ai_l(v_ru, '👥 Məndə də', '👥 У меня тоже'), 'rpc', 'confirm_incident', 'args', json_build_object('p_id', v_inc.id), 'ok', public.ai_l(v_ru, 'Səsiniz əlavə olundu ✅', 'Ваш голос учтён ✅')),
        json_build_object('label', public.ai_l(v_ru, 'Ətraflı', 'Подробнее'), 'route', '/problems/' || v_inc.id));
    else
      v_reply := v_int.emoji || public.ai_l(v_ru, ' Hələ heç kim bildirməyib. İlk siz bildirin — qonşular təsdiqlədikcə admin dərhal xəbər tutacaq.', ' Пока никто не сообщал. Сообщите первым — когда соседи подтвердят, админ сразу узнает.');
      v_actions := json_build_array(json_build_object('label', v_int.emoji || public.ai_l(v_ru, ' Problem bildir', ' Сообщить'), 'route', '/problems/new', 'params', json_build_object('kind', v_kind)));
    end if;
    -- yalnız admin seçdiyi rəsmi nömrələr; seçilməyibsə — yalnız rəsmi qurumların adı ilə dəqiq uyğunluq
    select coalesce(json_agg(json_build_object('type', 'phone', 'id', b.id::text, 'title', b.name, 'sub', b.phone, 'emoji', '📞')), '[]'::json) into v_cards
      from (select * from phonebook b where b.is_active and (
              case when coalesce(array_length(v_int.phonebook_ids, 1), 0) > 0 then b.id = any(v_int.phonebook_ids)
              else (v_kind = 'su' and public.ai_norm(b.name) ~ '(azersu|su kanal|kanalizasiya|su idare)')
                or (v_kind = 'isiq' and public.ai_norm(b.name) ~ '(azerisiq|isiq idare|elektrik sebeke)')
                or (v_kind = 'qaz' and public.ai_norm(b.name) ~ '(azeriqaz|qaz idare|qaz qeza)')
                or (v_kind = 'lift' and public.ai_norm(b.name) ~ '(lift qeza|lift xidmet)') end)
            order by sort_order limit 2) b;

  elsif v_int.key = 'greet' then
    select count(*) into v_n from incidents i where i.status = 'active' and i.building_id = me.building_id;
    v_reply := public.ai_l(v_ru, 'Salam, ', 'Привет, ') || split_part(me.full_name, ' ', 1) || '! 👋 ' ||
      case when v_n > 0 then public.ai_l(v_ru, coalesce(v_bname, 'Binanızda') || ' ' || v_n || ' aktiv problem var.', coalesce(v_bname, 'В вашем здании') || ': активных проблем — ' || v_n || '.') else public.ai_l(v_ru, coalesce(v_bname || 'də', 'Binanızda') || ' hər şey qaydasındadır ☀️', coalesce(v_bname, 'В вашем здании') || ': всё в порядке ☀️') end
      || public.ai_l(v_ru, ' Nə ilə kömək edim?', ' Чем помочь?');
    v_actions := json_build_array(json_build_object('label', public.ai_l(v_ru, '☀️ Bu günün xülasəsi', '☀️ Сводка дня'), 'ask', 'xülasə'), json_build_object('label', public.ai_l(v_ru, '🤖 Nə bacarırsan?', '🤖 Что умеешь?'), 'ask', 'kömək'));

  elsif v_int.key = 'help' then
    v_reply := public.ai_l(v_ru,
      'Mən MİDA Asistanam 🤖 Bunları bacarıram:' || chr(10) || '• "su yoxdur" — binanızdakı vəziyyəti deyib təsdiqləyərəm' || chr(10) ||
      '• "kran axır", "tort" — usta taparam' || chr(10) || '• "aptek", "market" — ən yaxşı reytinqli yerləri göstərərəm' || chr(10) ||
      '• "su idarəsinin nömrəsi" — kitabçadan taparam' || chr(10) || '• "endirim" — bu günün təkliflərini deyərəm' || chr(10) || '• "xülasə" — bu günün qısa icmalı',
      'Я MİDA Ассистент 🤖 Умею:' || chr(10) || '• «нет воды» — покажу ситуацию в здании и подтвержу' || chr(10) ||
      '• «течёт кран» — найду мастера' || chr(10) || '• «аптека», «магазин» — покажу места с лучшим рейтингом' || chr(10) ||
      '• «номер водоканала» — найду в справочнике' || chr(10) || '• «скидка» — скажу акции дня' || chr(10) || '• «сводка» — коротко о дне');

  elsif v_int.key = 'brief' then
    v_reply := public.ai_l(v_ru, '☀️ Bu gün:', '☀️ Сегодня:') || chr(10) ||
      '• ' || coalesce(v_bname, 'Binanız') || ': ' || coalesce((select string_agg(distinct k.lbl, ', ') from incidents i
           cross join lateral (select case i.kind when 'su' then '💧 su yoxdur' when 'isiq' then '⚡ işıq yoxdur' when 'qaz' then '🔥 qaz yoxdur' when 'lift' then '🛗 lift işləmir' else 'problem var' end as lbl) k
           where i.status = 'active' and i.building_id = me.building_id), public.ai_l(v_ru, 'hər şey qaydasındadır ✅', 'всё в порядке ✅')) || chr(10) ||
      public.ai_l(v_ru, '• ⚡ Flaş təklif: ', '• ⚡ Флеш-акции: ') || coalesce((select string_agg(p.name || ' — ' || p.flash_text, '; ') from (select * from places where flash_until > now() and is_partner order by flash_until limit 2) p), public.ai_l(v_ru, 'hələ yoxdur', 'пока нет')) || chr(10) ||
      public.ai_l(v_ru, '• 🚗 Yolüstü: ', '• 🚗 Попутки: ') || (select count(*) from rides where status = 'open' and depart_at between now() and now() + interval '18 hours') || public.ai_l(v_ru, ' aktiv', ' активных') || chr(10) ||
      public.ai_l(v_ru, '• 📣 Yeni elanlar: ', '• 📣 Новые объявления: ') || (select count(*) from announcements where created_at > now() - interval '1 day');
    v_actions := json_build_array(json_build_object('label', public.ai_l(v_ru, '⚡ Problemlər', '⚡ Проблемы'), 'route', '/problems'), json_build_object('label', public.ai_l(v_ru, '🎁 Partnyorlar', '🎁 Партнёры'), 'route', '/partners'));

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
    v_reply := case when json_array_length(v_cards) > 0 then public.ai_l(v_ru, '🔧 Bu işi görən qonşular:', '🔧 Соседи, которые это делают:') else public.ai_l(v_ru, '🔧 Hansı xidmət lazımdır? Seçin və ya sorğu göndərin — uyğun mütəxəssislər qiymət təklif edəcək.', '🔧 Какая услуга нужна? Выберите или отправьте заявку — специалисты предложат цену.') end;
    select json_build_array(json_build_object('label', public.ai_l(v_ru, '🛠 Sorğu göndər', '🛠 Отправить заявку'), 'route', '/services/new'))::jsonb
           || coalesce((select jsonb_agg(jsonb_build_object('label', c.name, 'ask', 'usta ' || c.name)) from (
                select c.name from service_categories c where c.is_active
                  and exists (select 1 from pro_categories pc join pros p on p.user_id = pc.user_id where pc.category_id = c.id and p.status = 'approved')
                order by c.sort_order limit 6) c), '[]'::jsonb)
      into v_actions;

  elsif v_int.key = 'place' then
    select coalesce(json_agg(x), '[]'::json) into v_cards from (
      select 'place' as type, p.id::text as id, p.name as title,
             concat_ws(' · ', case when p.rating_count > 0 then '⭐ ' || trim(to_char(p.rating_avg, 'FM0.0')) end, case when p.is_partner and p.discount_percent > 0 then '🎁 ' || trim(to_char(p.discount_percent, 'FM990')) || '%' end, coalesce(p.hours, p.address)) as sub,
             coalesce((select case c.icon when 'medical' then '💊' when 'cart' then '🛒' when 'restaurant' then '🍽' when 'flower' then '💐' else '📍' end
                         from place_categories c where c.slug = p.category), '📍') as emoji
        from places p left join place_categories c on c.slug = p.category
       where p.is_active and (similarity(public.ai_norm(c.name), v_words) > 0.2 or similarity(public.ai_norm(p.name), v_words) > 0.25
             or v_words like '%' || left(public.ai_norm(coalesce(c.name, '')), 4) || '%')
       order by p.rating_avg desc nulls last, p.is_partner desc, similarity(public.ai_norm(p.name), v_words) desc limit 4) x;
    v_reply := case when json_array_length(v_cards) > 0 then public.ai_l(v_ru, '📍 Ən yaxşı reytinqlilər:', '📍 С лучшим рейтингом:') else public.ai_l(v_ru, '📍 Nə axtarırsınız? Birini seçin:', '📍 Что ищете? Выберите:') end;
    select coalesce((select jsonb_agg(jsonb_build_object('label', c.name, 'ask', 'harada ' || c.name)) from (
              select c.name from place_categories c
               where exists (select 1 from places p where p.category = c.slug and p.is_active)
                 and position(left(public.ai_norm(c.name), 4) in v_words) = 0
               order by c.sort_order limit 6) c), '[]'::jsonb)
           || jsonb_build_array(jsonb_build_object('label', public.ai_l(v_ru, '🗺 Xəritə', '🗺 Карта'), 'route', '/(tabs)/map'))
      into v_actions;

  elsif v_int.key = 'phone' then
    select coalesce(json_agg(x), '[]'::json) into v_cards from (
      select 'phone' as type, b.id::text as id, b.name as title, b.phone as sub, '📞' as emoji from phonebook b
       where b.is_active and length(trim(v_words)) >= 3 and (similarity(public.ai_norm(b.name), v_words) > 0.3
             or (length(split_part(trim(v_words), ' ', 1)) >= 4 and public.ai_norm(b.name) ~ ('\m' || split_part(trim(v_words), ' ', 1))))
       order by similarity(public.ai_norm(b.name), v_words) desc limit 4) x;
    v_reply := case when json_array_length(v_cards) > 0 then public.ai_l(v_ru, '📞 Kitabçada tapdım:', '📞 Нашёл в справочнике:') else public.ai_l(v_ru, '📞 Kitabçada tapa bilmədim. Bütün siyahıya baxın:', '📞 Не нашёл в справочнике. Посмотрите весь список:') end;
    v_actions := json_build_array(json_build_object('label', public.ai_l(v_ru, '📞 Telefon kitabçası', '📞 Справочник'), 'route', '/phonebook'));

  elsif v_int.key = 'partner' then
    select coalesce(json_agg(x), '[]'::json) into v_cards from (
      select 'place' as type, p.id::text as id, p.name as title,
             coalesce(case when p.flash_until > now() then '⚡ ' || p.flash_text end, p.discount_text, '') as sub,
             case when p.flash_until > now() then '⚡' else '🎁' end as emoji
        from places p where p.is_active and p.is_partner order by (p.flash_until > now()) desc nulls last, p.discount_percent desc limit 4) x;
    v_reply := public.ai_l(v_ru, '🎁 Sakin kartı ilə bu endirimlər keçərlidir:', '🎁 По карте жителя действуют скидки:');
    v_actions := json_build_array(json_build_object('label', public.ai_l(v_ru, '🔳 Sakin kartım', '🔳 Моя карта'), 'route', '/card'), json_build_object('label', public.ai_l(v_ru, 'Hamısı', 'Все'), 'route', '/partners'));

  else
    v_reply := v_int.emoji || ' ' || coalesce(v_int.reply, v_int.title);
    v_actions := case v_int.key
      when 'ride' then json_build_array(json_build_object('label', public.ai_l(v_ru, '🚗 Yolüstü', '🚗 Попутки'), 'route', '/rides'))
      when 'listing' then json_build_array(json_build_object('label', public.ai_l(v_ru, '🏠 Elanlar', '🏠 Объявления'), 'route', '/emlak'))
      when 'card' then json_build_array(json_build_object('label', public.ai_l(v_ru, '🔳 Sakin kartı', '🔳 Карта жителя'), 'route', '/card'))
      else coalesce(v_int.actions::json, '[]'::json) end;
  end if;
  if v_int.reply is not null and v_int.key in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet', 'usta', 'place', 'phone', 'partner') then
    v_reply := v_reply || chr(10) || v_int.reply;
  end if;
  return json_build_object('reply', v_reply, 'cards', v_cards, 'actions', v_actions, 'intent', v_int.key);
end $$;

-- ═══ ƏMLAK: bölməni aç/bağla, əmlakçı paketləri, VIP, yenidən aç ═══
update app_settings set value = (jsonb_build_object(
    'enabled', true, 'auto_enabled', true,
    'packages', jsonb_build_object(
      'start',   jsonb_build_object('name', 'Başlanğıc', 'emoji', '🌱', 'max', 3,  'vip', 0, 'days', 30),
      'pro',     jsonb_build_object('name', 'Peşəkar',   'emoji', '🚀', 'max', 10, 'vip', 2, 'days', 45),
      'premium', jsonb_build_object('name', 'Premium',   'emoji', '👑', 'max', 25, 'vip', 5, 'days', 60)))
  || value::jsonb)::text
 where key = 'estate';

alter table estate_agents add column if not exists package text not null default 'start';
alter table estate_agents add column if not exists vip_quota int not null default 0;

create or replace function public.estate_pkg(p text) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(public.estate_cfg() -> 'packages' -> coalesce(p, 'start'), '{"max":3,"vip":0,"days":30}'::jsonb);
$$;
create or replace function public.estate_on(p_kind text) returns boolean language sql stable security definer set search_path = public as $$
  select case when p_kind = 'estate' then coalesce((public.estate_cfg() ->> 'enabled')::boolean, true)
              else coalesce((public.estate_cfg() ->> 'auto_enabled')::boolean, true) end;
$$;

-- bağlı bölmənin elanlarını sakinlər görmür
drop policy if exists listings_read on listings;
create policy listings_read on listings for select using (
  public.is_admin() or owner_id = auth.uid()
  or (status = 'active' and (expires_at is null or expires_at > now()) and public.estate_on(kind)));

create or replace function public.estate_settings() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'enabled', public.estate_on('estate'),
    'auto_enabled', public.estate_on('auto'),
    'resident_post', coalesce((public.estate_cfg() ->> 'resident_post')::boolean, false),
    'agents', coalesce((public.estate_cfg() ->> 'agents')::boolean, false),
    'packages', public.estate_cfg() -> 'packages',
    'me', (select json_build_object('status', a.status, 'package', a.package, 'max', a.max_active, 'vip', a.vip_quota, 'company', a.company,
                                    'used', (select count(*) from listings l where l.owner_id = a.user_id and l.kind = 'estate' and l.status in ('active', 'pending')),
                                    'vip_used', (select count(*) from listings l where l.owner_id = a.user_id and l.status = 'active' and l.featured_until > now()))
             from estate_agents a where a.user_id = auth.uid()));
$$;

create or replace function public.listing_estate_rule() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg jsonb := public.estate_cfg(); a estate_agents; v_used int;
begin
  if public.is_admin() or public.is_sys() then return new; end if;
  if tg_op = 'UPDATE' and old.kind = new.kind then return new; end if;
  if not public.estate_on(new.kind) then
    raise exception '%', case when new.kind = 'estate' then 'Əmlak bölməsi hazırda bağlıdır' else 'Avto elanları hazırda bağlıdır' end;
  end if;
  if new.kind <> 'estate' then return new; end if;
  select * into a from estate_agents where user_id = auth.uid();
  if coalesce((cfg ->> 'agents')::boolean, false) and a.status = 'active' then
    select count(*) into v_used from listings where owner_id = auth.uid() and kind = 'estate' and status in ('active', 'pending') and id is distinct from new.id;
    if v_used >= a.max_active then
      raise exception 'Paketinizin limiti dolub (% aktiv elan). Köhnə elanı bağlayın və ya paketi yüksəldin.', a.max_active;
    end if;
    new.by_agent := true;
    new.status := 'active';
    new.approved_at := now();
    new.expires_at := now() + make_interval(days => coalesce((public.estate_pkg(a.package) ->> 'days')::int, 30));
    return new;
  end if;
  if coalesce((cfg ->> 'resident_post')::boolean, false) then return new; end if;
  raise exception 'Əmlak elanlarını hazırda yalnız admin yerləşdirir';
end $$;

-- yeni elan bildirişi: bölmə açıqdırsa, hər sakinə gündə ən çox 3 dəfə (bezdirməmək üçün)
create or replace function public.listing_announce() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t text; v_head text; v_body text;
begin
  if new.status <> 'active' then return null; end if;
  if tg_op = 'UPDATE' and old.status not in ('pending') then return null; end if;
  if not public.estate_on(new.kind) then return null; end if;
  v_head := case
    when new.kind = 'estate' and new.deal = 'sale' then '🏠 Yeni mənzil satışda'
    when new.kind = 'estate' and new.deal in ('rent', 'daily') then '🔑 Yeni kirayə elanı'
    when new.kind = 'estate' and new.deal = 'buy' then '🔎 Ev axtaran var'
    when new.kind = 'auto' then '🚗 Yeni avtomobil elanı'
    else '🧩 Yeni avto aksesuar elanı' end;
  v_t := coalesce(nullif(new.title, ''), concat_ws(' ', case when new.rooms is not null then new.rooms || ' otaqlı' end, new.property_type, new.brand, new.model));
  v_body := concat_ws(' · ', nullif(v_t, ''), case when new.price is not null then trim(to_char(new.price, 'FM999G999G990')) || ' ' || coalesce(new.currency, 'AZN') end);
  perform public.notify_users(
    array(select p.id from profiles p where p.status = 'active' and p.id is distinct from new.owner_id
            and (select count(*) from notifications n where n.user_id = p.id and n.data ->> 'cat' = 'estate' and n.created_at > now() - interval '1 day') < 3),
    v_head, coalesce(nullif(v_body, ''), 'Elanlar bölməsinə baxın'),
    jsonb_build_object('screen', 'listing', 'id', new.id, 'cat', 'estate'));
  return null;
exception when others then return null;
end $$;

-- əmlakçı: elanı VIP et (paket kvotası daxilində, 7 gün)
create or replace function public.agent_feature(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a estate_agents; l listings; v_used int;
begin
  select * into l from listings where id = p_id;
  if l.owner_id is distinct from auth.uid() then raise exception 'İcazə yoxdur'; end if;
  select * into a from estate_agents where user_id = auth.uid() and status = 'active';
  if a.user_id is null then raise exception 'Yalnız əmlakçı partnyorlar üçündür'; end if;
  perform public.sys_on();
  if p_on then
    select count(*) into v_used from listings where owner_id = auth.uid() and status = 'active' and featured_until > now() and id <> p_id;
    if v_used >= a.vip_quota then raise exception 'VIP limitiniz dolub (%)', a.vip_quota; end if;
    update listings set featured_until = now() + interval '7 days' where id = p_id;
  else
    update listings set featured_until = null where id = p_id;
  end if;
end $$;

-- bağlanmış elanı yenidən aç
create or replace function public.listing_reopen(p_id bigint) returns text
language plpgsql security definer set search_path = public as $$
declare l listings; a estate_agents; v_used int; v_status text;
begin
  select * into l from listings where id = p_id;
  if l.id is null then raise exception 'Elan tapılmadı'; end if;
  if l.owner_id is distinct from auth.uid() and not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if not public.is_admin() and not public.estate_on(l.kind) then raise exception 'Bu bölmə hazırda bağlıdır'; end if;
  select * into a from estate_agents where user_id = l.owner_id and status = 'active';
  if public.is_admin() then
    v_status := 'active';
  elsif l.kind = 'estate' and a.user_id is not null and coalesce((public.estate_cfg() ->> 'agents')::boolean, false) then
    select count(*) into v_used from listings where owner_id = l.owner_id and kind = 'estate' and status in ('active', 'pending') and id <> p_id;
    if v_used >= a.max_active then raise exception 'Paketinizin limiti dolub (% aktiv elan)', a.max_active; end if;
    v_status := 'active';
  elsif l.kind = 'estate' and not coalesce((public.estate_cfg() ->> 'resident_post')::boolean, false) then
    raise exception 'Əmlak elanlarını hazırda yalnız admin yerləşdirir';
  else
    v_status := 'pending';
  end if;
  perform public.sys_on();
  update listings set status = v_status, closed_reason = null, closed_at = null,
    expires_at = now() + make_interval(days => coalesce((public.estate_pkg(a.package) ->> 'days')::int, 30))
   where id = p_id;
  return v_status;
end $$;

-- admin: paket təyin et (limit və VIP paketdən gəlir)
create or replace function public.admin_agent_package(p_user uuid, p_package text) returns void
language plpgsql security definer set search_path = public as $$
declare pk jsonb := public.estate_pkg(p_package);
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if public.estate_cfg() -> 'packages' -> p_package is null then raise exception 'Paket tapılmadı'; end if;
  update estate_agents set package = p_package, max_active = (pk ->> 'max')::int, vip_quota = (pk ->> 'vip')::int where user_id = p_user;
  perform public.notify_users(array[p_user], (pk ->> 'emoji') || ' Paketiniz: ' || (pk ->> 'name'),
    (pk ->> 'max') || ' aktiv elan · ' || (pk ->> 'vip') || ' VIP · ' || (pk ->> 'days') || ' gün', jsonb_build_object('screen', 'listings', 'cat', 'system'));
  perform public.log_admin('estate_agent_package', p_user::text, jsonb_build_object('package', p_package));
end $$;

create or replace function public.admin_estate() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'cfg', public.estate_cfg(),
    'agents', (select coalesce(json_agg(json_build_object('user_id', a.user_id, 'status', a.status, 'max', a.max_active, 'vip', a.vip_quota, 'package', a.package,
                 'company', a.company, 'note', a.note, 'name', p.full_name, 'phone', p.phone, 'at', a.created_at,
                 'used', (select count(*) from listings l where l.owner_id = a.user_id and l.kind = 'estate' and l.status in ('active', 'pending')))
               order by (a.status = 'pending') desc, a.created_at desc), '[]'::json)
               from estate_agents a join profiles p on p.id = a.user_id))
  where public.is_admin();
$$;
grant execute on function public.estate_pkg(text), public.estate_on(text), public.agent_feature(bigint, boolean), public.listing_reopen(bigint),
  public.admin_agent_package(uuid, text) to authenticated;

create or replace function public.admin_agent(p_user uuid, p_action text, p_limit int default null, p_phone text default null, p_company text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid := p_user;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if v_user is null and p_phone is not null then
    select id into v_user from profiles where right(regexp_replace(phone, '\D', '', 'g'), 9) = right(regexp_replace(p_phone, '\D', '', 'g'), 9) limit 1;
    if v_user is null then raise exception 'Bu nömrə ilə istifadəçi tapılmadı'; end if;
  end if;
  if p_action = 'approve' then
    insert into estate_agents(user_id, status, package, max_active, vip_quota, company, approved_at)
      values (v_user, 'active', 'start', coalesce(p_limit, (public.estate_pkg('start') ->> 'max')::int, 3), coalesce((public.estate_pkg('start') ->> 'vip')::int, 0),
              nullif(trim(coalesce(p_company, '')), ''), now())
    on conflict (user_id) do update set status = 'active', approved_at = now(),
      max_active = coalesce(p_limit, (public.estate_pkg(estate_agents.package) ->> 'max')::int, estate_agents.max_active),
      vip_quota = coalesce((public.estate_pkg(estate_agents.package) ->> 'vip')::int, estate_agents.vip_quota),
      company = coalesce(nullif(trim(coalesce(p_company, '')), ''), estate_agents.company);
    perform public.notify_users(array[v_user], '🏢 Siz əmlakçı partnyorsunuz', 'Artıq əmlak elanı yerləşdirə bilərsiniz. Limit: ' ||
      (select max_active from estate_agents where user_id = v_user) || ' aktiv elan.', jsonb_build_object('screen', 'listings', 'cat', 'system'));
  elsif p_action = 'limit' then
    update estate_agents set max_active = greatest(0, coalesce(p_limit, max_active)) where user_id = v_user;
  elsif p_action = 'off' then
    update estate_agents set status = 'off' where user_id = v_user;
  elsif p_action = 'reject' then
    update estate_agents set status = 'rejected' where user_id = v_user;
    perform public.notify_users(array[v_user], 'Əmlakçı müraciəti', 'Müraciətiniz hazırda qəbul olunmadı.', jsonb_build_object('screen', 'listings', 'cat', 'system'));
  else raise exception 'Naməlum əməliyyat'; end if;
  perform public.log_admin('estate_agent_' || p_action, v_user::text, jsonb_build_object('limit', p_limit));
end $$;
