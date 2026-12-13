-- 0085: köməkçi — sinonimlər mövzu tanımada, bildirişdəki adlar, personaj adı ehtiyatı
--  • heç nə tapılmayanda (axtarış da boşdursa) admin sinonimləri ilə mövzu axtarılır:
--    "boru axır" → usta, "dərman" → aptek. Kommunal (su, işıq…) mövzular sinonimlə seçilmir,
--    çünki onlar kəsinti xəbəridir ("rozetka" → işıq kəsintisi olmasın).
--  • «Öz asistanınızı seçin» bildirişində köhnə adlar (Leyla, Akif) real personajlarla əvəzlənir
--  • personaj seçilib, ad boşdursa — bildirişlərdə «MİDA Asistan» yox, personajın adı yazılır
--  Heç nə silinmir.

-- sinonimlə mövzu seçimi (yalnız ehtiyat)
create or replace function public.ai_pick_syn(q text) returns json
language plpgsql stable security definer set search_path = public as $$
declare x text; r ai_intents; k text; nk text; s int; best int := 0; best_id int;
        weak text[] := array['bu gun', 'ne var', 'sabah', 'yenilik', 'xeber', 'harada', 'yaxin'];
begin
  select ' ' || string_agg(distinct public.ai_norm(y.means), ' ') || ' ' into x
    from ai_synonyms y
   where length(public.ai_norm(y.word)) >= 3 and position(' ' || public.ai_norm(y.word) || ' ' in q) > 0;
  if x is null then return json_build_object('id', null, 'score', 0); end if;
  for r in select * from ai_intents
            where enabled and audience = 'resident'
              and key not in ('su', 'isiq', 'qaz', 'lift', 'istilik', 'internet', 'greet', 'help', 'brief')
            order by sort loop
    s := 0;
    foreach k in array coalesce(r.keywords, array[]::text[]) loop
      nk := trim(public.ai_norm(k));
      if nk = '' or nk = any(weak) then continue; end if;
      if position(' ' || nk || ' ' in x) > 0 then s := s + 1; end if;
    end loop;
    if s > best then best := s; best_id := r.id; end if;
  end loop;
  return json_build_object('id', best_id, 'score', best);
end $$;
revoke execute on function public.ai_pick_syn(text) from public, anon;
grant execute on function public.ai_pick_syn(text) to authenticated;

-- ai_ask: axtarış boşdursa, cavabsız saymadan əvvəl sinonimlə mövzu yoxla
do $mig$
declare d text := pg_get_functiondef('public.ai_ask(text,text)'::regprocedure); n text;
begin
  if position('ai_pick_syn' in d) > 0 then return; end if;
  n := replace(d,
$a$    insert into ai_unanswered(user_id, text) values (me.id, left(p_text, 500));
    insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), 'unknown');$a$,
$b$    -- sinonimlə mövzu (məs. "boru" → usta)
    v_pick := public.ai_pick_syn(q);
    if coalesce((v_pick ->> 'score')::int, 0) > 0 then
      select * into v_int from ai_intents where id = (v_pick ->> 'id')::int;
      v_words := trim(v_words || ' ' || coalesce((select string_agg(distinct public.ai_norm(y.means), ' ') from ai_synonyms y
                   where length(public.ai_norm(y.word)) >= 3 and position(' ' || public.ai_norm(y.word) || ' ' in q) > 0), ''));
    end if;
  end if;
  if v_int.key is null then
    insert into ai_unanswered(user_id, text) values (me.id, left(p_text, 500));
    insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), 'unknown');$b$);
  if n = d then raise exception '0085: ai_ask gözlənilən mətndə deyil'; end if;
  execute n;
end $mig$;

-- «Öz asistanınızı seçin» bildirişi: real personajların adları
do $mig$
declare d text := pg_get_functiondef('public.admin_feature_push(text,text,uuid[],text,text)'::regprocedure); n text;
begin
  if position('Akif' in d) = 0 then return; end if;
  n := replace(d, 'Adını, xarakterini seçin — Leyla, Akif və ya heyvanınız. Səhər xülasəsi də göndərsin',
                  'Əflatun baba, Leyla nənə, Elxan və ya öz heyvanınız — birini seçin. Səhər xülasəsi də göndərsin');
  if n = d then raise exception '0085: admin_feature_push mətni tapılmadı'; end if;
  execute n;
end $mig$;

-- personaj var, ad yoxdursa — personajın adı (bildirişlər «MİDA Asistan» yazmasın)
create or replace function public.asst_name_fill() returns trigger
language plpgsql set search_path = public as $$
begin
  if nullif(trim(coalesce(new.asst_name, '')), '') is null and new.asst_char is not null then
    new.asst_name := case new.asst_char when 'eflatun' then 'Əflatun baba' when 'leyla_nene' then 'Leyla nənə' when 'elxan' then 'Elxan' end;
  end if;
  return new;
end $$;
drop trigger if exists asst_name_fill_trg on profiles;
create trigger asst_name_fill_trg before insert or update of asst_char, asst_name on profiles
  for each row execute function public.asst_name_fill();

-- ═══ Cavabsız suallardan öyrənmək (admin) ═══
-- eyni yazılmış suallar bir yerdə, sayı ilə; ən yaxın mövzu təklifi
create or replace function public.ai_unanswered_groups(p_days int default 7) returns json
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return coalesce((select json_agg(json_build_object('text', g.text, 'n', g.n, 'last_at', g.last_at, 'ids', g.ids,
           'sug', (select json_build_object('id', i.id, 'title', i.title, 'emoji', i.emoji)
                     from ai_intents i
                    where i.id = coalesce(nullif((public.ai_pick(public.ai_q(g.text)) ->> 'id'), '')::int,
                                          nullif((public.ai_pick_syn(public.ai_q(g.text)) ->> 'id'), '')::int)
                      and i.key not in ('greet', 'help')))
         order by g.n desc, g.last_at desc) from (
    select min(u.text) as text, count(*)::int as n, max(u.created_at) as last_at,
           array_agg(u.id order by u.created_at desc) as ids
      from ai_unanswered u
     where coalesce(u.status, 'open') = 'open' and u.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 90)))
     group by public.ai_norm(u.text)
     order by count(*) desc, max(u.created_at) desc
     limit 100) g), '[]'::json);
end $$;
revoke execute on function public.ai_unanswered_groups(int) from public, anon;
grant execute on function public.ai_unanswered_groups(int) to authenticated;

-- sualı mövzuya bağla: açar söz mövzuya əlavə olunur, növbəti dəfə köməkçi özü tanıyır
create or replace function public.ai_attach(p_ids bigint[], p_intent int, p_keyword text) returns json
language plpgsql security definer set search_path = public as $$
declare v_int ai_intents; v_kw text := lower(trim(coalesce(p_keyword, ''))); v_nk text; v_users uuid[]; v_text text;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into v_int from ai_intents where id = p_intent;
  if v_int.id is null then raise exception 'Mövzu tapılmadı'; end if;
  v_nk := trim(public.ai_norm(v_kw));
  if length(v_nk) < 3 then raise exception 'Açar söz ən azı 3 hərf olsun'; end if;
  if v_nk = any(array['salam', 'harada', 'hardadir', 'nece', 'necedir', 'niye', 'lazim', 'lazimdir', 'var', 'yox', 'bu gun', 'sabah',
                      'ne var', 'menim', 'mene', 'bizim', 'zehmet', 'olmasa', 'ucun', 'xahis', 'edirem', 'olar', 'kimdir']) then
    raise exception 'Bu söz çox ümumidir, başqa suallar da bu mövzuya düşər. Daha dəqiq söz yazın';
  end if;
  if exists (select 1 from ai_intents i where i.enabled and i.audience = v_int.audience and i.id <> v_int.id
               and v_nk = any(array(select trim(public.ai_norm(k)) from unnest(i.keywords) k))) then
    raise exception 'Bu söz artıq başqa mövzudadır';
  end if;
  if not (v_nk = any(array(select trim(public.ai_norm(k)) from unnest(v_int.keywords) k))) then
    update ai_intents set keywords = keywords || v_kw where id = v_int.id;
  end if;
  select array_agg(distinct user_id) filter (where user_id is not null), min(text) into v_users, v_text
    from ai_unanswered where id = any(coalesce(p_ids, '{}')) and coalesce(status, 'open') = 'open';
  update ai_unanswered set status = 'answered', answer = '→ ' || v_int.title
   where id = any(coalesce(p_ids, '{}')) and coalesce(status, 'open') = 'open';
  if coalesce(array_length(v_users, 1), 0) > 0 then
    perform public.notify_users(v_users, '🤖 Asistan öyrəndi', '«' || left(v_text, 60) || '» — indi yenidən soruşun, cavab verəcəm',
      jsonb_build_object('screen', 'ai', 'cat', 'system'));
  end if;
  return json_build_object('intent', v_int.key, 'keyword', v_kw, 'users', coalesce(array_length(v_users, 1), 0));
end $$;
revoke execute on function public.ai_attach(bigint[], int, text) from public, anon;
grant execute on function public.ai_attach(bigint[], int, text) to authenticated;
