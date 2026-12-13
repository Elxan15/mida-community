-- 0079: köməkçi sualı daha yaxşı başa düşsün
--  • hərf təkrarı ("salaaam"), qısaltmalar ("slm", "hardadır") düzəlir
--  • kommunal sözlər (su, işıq, qaz…) "bu gün", "nə var" kimi ümumi sözlərdən üstündür
--  • 5+ hərfli sözdə bir hərf səhvi bağışlanır ("internt")
--  • əvvəlki sual nəzərə alınır ("su yoxdur" → "bəs sabah?")
--  • başa düşməyəndə 3 ehtimal təklif edir
--  • yeni mövzular: problem bildirmək, paylaşım, sifariş

create extension if not exists fuzzystrmatch with schema extensions;

create or replace function public.ai_q(p text) returns text
language plpgsql immutable set search_path = public as $$
declare t text; w text; o text := ''; m jsonb := '{
  "slm":"salam","slam":"salam","salm":"salam","sallam":"salam","selam":"salam","salamlar":"salam",
  "ncsn":"necesen","necsn":"necesen","nesesen":"necesen","nesen":"necesen","necesn":"necesen","nasilsin":"necesen",
  "tsk":"tesekkur","tsekkur":"tesekkur","tesekur":"tesekkur","saol":"sagol",
  "harda":"harada","hardadi":"harada","hardadir":"harada","haradadi":"harada","haradadir":"harada","hardasi":"harada",
  "bugun":"bu gun","nevaxt":"ne vaxt","isig":"isiq","gaz":"qaz","problemi":"problem","problem":"problem",
  "ishiq":"isiq","sual":"sual","wifi":"internet","vay":"vay"
}'::jsonb;
begin
  t := public.ai_norm(p);
  t := regexp_replace(t, '([a-zа-яё])\1{2,}', '\1', 'g');   -- "salaaam" → "salam"
  foreach w in array regexp_split_to_array(t, '\s+') loop
    o := o || ' ' || coalesce(m ->> w, w);
  end loop;
  return ' ' || trim(o) || ' ';
end $$;

-- niyyət seçimi: ağırlıqlı açar sözlər + prioritet
create or replace function public.ai_pick(q text) returns json
language plpgsql stable security definer set search_path = public, extensions as $$
declare r ai_intents; s int; best int := 0; best_rank int := 9; best_id int; nk text; k text; rk int;
        weak text[] := array['bu gun', 'ne var', 'sabah', 'yenilik', 'xeber', 'harada', 'yaxin'];
        words text[] := regexp_split_to_array(trim(q), '\s+');
begin
  for r in select * from ai_intents where enabled and audience = 'resident' order by sort loop
    s := 0;
    foreach k in array coalesce(r.keywords, array[]::text[]) loop
      nk := public.ai_norm(k);
      if nk = '' then continue; end if;
      if position(' ' || nk in q) > 0 then
        s := s + case when nk = any(weak) then 1 else 2 end;
      elsif length(nk) >= 5 and position(' ' in nk) = 0
            and exists (select 1 from unnest(words) w where length(w) >= 5 and levenshtein(w, nk) <= 1) then
        s := s + 2;   -- bir hərf səhvi: söz yenə də dəqiqdir
      end if;
    end loop;
    rk := case when r.key in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet') then 1
               when r.key in ('usta', 'place', 'phone', 'report') then 2 else 3 end;
    if s > best or (s = best and s > 0 and rk < best_rank) then
      best := s; best_rank := rk; best_id := r.id;
    end if;
  end loop;
  return json_build_object('id', best_id, 'score', best);
end $$;

-- başa düşməyəndə: ən yaxın 3 mövzu
create or replace function public.ai_suggest(q text, p_ru boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', x.emoji || ' ' || x.title, 'ask', x.ask)), '[]'::jsonb) from (
    select i.emoji, i.title, public.ai_norm(i.keywords[1]) as ask,
           (select max(similarity(trim(q), public.ai_norm(k))) from unnest(i.keywords) k) sc
      from ai_intents i
     where i.enabled and i.audience = 'resident' and i.key not in ('greet', 'help')
     order by sc desc nulls last, i.sort limit 3) x;
$$;

-- yeni mövzular
insert into ai_intents(key, title, emoji, keywords, reply, actions, audience, enabled, builtin, sort)
select v.key, v.title, v.emoji, v.kw, v.reply, v.actions, 'resident', true, true, v.sort
  from (values
    ('report', 'Problem bildir', '📣', array['problem', 'sikayet', 'bildir', 'qeyd', 'xarab', 'islemir', 'qirilib', 'проблем', 'жалоб'],
      'Problemi bildirin — qonşular təsdiqlədikcə admin dərhal xəbər tutur.',
      '[{"label":"📣 Problem bildir","route":"/problems/new"},{"label":"⚡ Problemlər","route":"/problems"}]'::jsonb, 6),
    ('post', 'Paylaşım', '📝', array['paylas', 'yazi yaz', 'post', 'icmaya yaz', 'elan ver', 'пост'],
      'İcmada qonşularla paylaşın: sual, təklif, itən əşya.',
      '[{"label":"📝 Paylaşım yaz","route":"/community/new"}]'::jsonb, 27),
    ('order', 'Sifariş', '🛵', array['sifaris', 'catdirilma', 'yemek', 'getir', 'заказ', 'доставк'],
      'Partnyorlardan onlayn sifariş verin — 🛵 nişanı olanlar evə çatdırır.',
      '[{"label":"🛵 Partnyorlar","route":"/partners"},{"label":"📦 Sifarişlərim","route":"/orders"}]'::jsonb, 22)
  ) v(key, title, emoji, kw, reply, actions, sort)
 where not exists (select 1 from ai_intents i where i.key = v.key);

-- "necə" hər sualda var — "kömək" mövzusunu oğurlamasın
update ai_intents set keywords = array_remove(keywords, 'nece') where key = 'help';

-- ai_ask: yeni seçim + əvvəlki sual (p_prev). Köhnə tətbiqlər p_prev olmadan çağırır — işləyir.
do $mig$
declare d text := pg_get_functiondef('public.ai_ask(text)'::regprocedure); o text;
begin
  o := d;
  d := replace(d, 'public.ai_ask(p_text text)', 'public.ai_ask(p_text text, p_prev text DEFAULT NULL::text)');
  d := replace(d, $x$q text := ' ' || public.ai_norm(p_text) || ' ';$x$, $x$q text := public.ai_q(p_text); v_pick json; v_sug jsonb;$x$);
  d := regexp_replace(d, $x$for r in select \* from ai_intents where enabled and audience = 'resident' order by sort loop.*?end loop;$x$, $x$v_pick := public.ai_pick(q);
  v_best := coalesce((v_pick ->> 'score')::int, 0);
  -- qısa davam sualı ("bəs sabah?") — əvvəlki sualın mövzusu ilə
  if v_best <= 1 and nullif(trim(p_prev), '') is not null and array_length(regexp_split_to_array(trim(q), '\s+'), 1) <= 3 then
    v_pick := public.ai_pick(public.ai_q(p_prev) || trim(q) || ' ');
    v_best := coalesce((v_pick ->> 'score')::int, 0);
  end if;
  if v_best > 0 then select * into v_int from ai_intents where id = (v_pick ->> 'id')::int; end if;
  -- yalnız "harada" kimi ümumi söz → əvvəlcə adla axtar ("karqomat hardadır")
  if v_int.key = 'place' and v_best <= 1 then
    v_cards := public.ai_smart_search(p_text);
    if json_array_length(v_cards) > 0 then
      insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), 'search');
      return json_build_object('reply', public.ai_l(v_ru, 'Bunları tapdım 👇', 'Вот что нашёл 👇'), 'cards', v_cards, 'actions', '[]'::json, 'intent', 'search');
    end if;
    -- tapılmadı: admin öyrətsin deyə cavabsızlara düşür
    insert into ai_unanswered(user_id, text) values (me.id, left(p_text, 500));
    v_cards := '[]';
  end if;$x$);
  d := regexp_replace(d, $x$'cards', '\[\]'::json, 'intent', 'unknown',.*?'/bq'\)\)\);$x$, $x$'cards', '[]'::json, 'intent', 'unknown',
      'actions', (public.ai_suggest(q, v_ru) || jsonb_build_array(jsonb_build_object('label', public.ai_l(v_ru, '💬 Binamdan soruş', '💬 Спросить соседей'), 'route', '/bq')))::json);$x$);
  if d = o or position('ai_pick' in d) = 0 or position('ai_suggest' in d) = 0 or position('p_prev text' in d) = 0 then
    raise exception 'ai_ask dəyişdirilə bilmədi';
  end if;
  drop function public.ai_ask(text);
  execute d;
end $mig$;
grant execute on function public.ai_ask(text, text) to authenticated;
