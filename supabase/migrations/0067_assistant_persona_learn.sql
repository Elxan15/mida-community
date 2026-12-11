-- 0067: Asistanın adı / xarakteri / danışıq tərzi, səhər xülasəsi, xatırlatmalar tərzə görə,
--       ağıllı axtarış (sinonimlər), özü öyrənmə (admin cavabı, 👍/👎, icmadan — admin təsdiqi ilə),
--       adminin «bu imkanı sınayın» göndərişi

-- ═══ 1. ASİSTANIN XARAKTERİ ═══
alter table profiles add column if not exists asst_name text check (asst_name is null or length(asst_name) between 1 and 24);
alter table profiles add column if not exists asst_emoji text check (asst_emoji is null or length(asst_emoji) <= 8);
alter table profiles add column if not exists asst_styles text[] not null default '{}';
alter table profiles add column if not exists asst_morning boolean not null default false;
alter table profiles add column if not exists asst_morning_on date;

create or replace function public.asst_set(p_name text, p_emoji text, p_styles text[], p_morning boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set
    asst_name = nullif(left(trim(coalesce(p_name, '')), 24), ''),
    asst_emoji = nullif(left(trim(coalesce(p_emoji, '')), 8), ''),
    asst_styles = coalesce((select array_agg(distinct s) from unnest(coalesce(p_styles, '{}')) s
                             where s in ('resmi', 'dost', 'qisa', 'yumor', 'esebi', 'relax')), '{}'),
    asst_morning = coalesce(p_morning, false)
  where id = auth.uid();
end $$;
grant execute on function public.asst_set(text, text, text[], boolean) to authenticated;

-- tərzə görə bir cümlə (bir neçə tərz seçilibsə — təsadüfi biri)
create or replace function public.asst_line(p_styles text[], p_kind text) returns text
language plpgsql volatile as $$
declare st text[] := coalesce(nullif(p_styles, '{}'), array['dost']); k text; r int := floor(random() * 3)::int + 1;
begin
  k := st[1 + floor(random() * array_length(st, 1))::int];
  if p_kind = 'morning' then
    return case k
      when 'resmi' then 'Sabahınız xeyir.'
      when 'qisa' then 'Səhər xülasəsi:'
      when 'yumor' then (array['Sabahın xeyir! Çay hazırdır, mən də 😄', 'Oyan, oyan! Günəş səndən tez durdu ☀️😄', 'Sabahın xeyir! Bu gün ən gözəl gündür — hələ ki 😉'])[r]
      when 'esebi' then (array['Hə, oyandın? Nəhayət 😤 Bax gör nə var:', 'Sabahın xeyir... durdun da 😤 Buyur:', 'Yenə səhər oldu 😤 Tez oxu:'])[r]
      when 'relax' then 'Sabahın xeyir 🌿 Tələsmə, yavaş-yavaş başlayaq.'
      else 'Sabahın xeyir, dostum! ☀️' end;
  else
    return case k
      when 'resmi' then 'Xatırlatma:'
      when 'qisa' then 'Vaxtdır:'
      when 'yumor' then (array['Ding-dong! Yaddaş xidməti 😄', 'Mən olmasam unudardın ha 😄', 'Zəng-zəng! Vaxt çatdı 😄'])[r]
      when 'esebi' then (array['Yenə unutmusan? 😤', 'Neçə dəfə deyim 😤', 'Bax, axırıncı dəfə deyirəm 😤'])[r]
      when 'relax' then 'Sakitcə xatırladıram 🌿'
      else 'Unutma ha! 😊' end;
  end if;
end $$;

-- xatırlatma mətni — seçilmiş asistanın dili ilə
create or replace function public.asst_remind_body(p_user uuid, p_hm text) returns text
language sql volatile security definer set search_path = public as $$
  select public.asst_line(p.asst_styles, 'remind') || ' ' || p_hm || ' · ' ||
         coalesce((select name from pets where id = p.buddy_pet_id), p.asst_name, 'MİDA Asistan')
    from profiles p where p.id = p_user;
$$;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.reminders_tick()'::regprocedure) into d;
  if position('asst_remind_body' in d) > 0 then return; end if;
  n := replace(d, '''Xatırlatma · '' || lpad(r.h::text, 2, ''0'') || '':'' || lpad(r.m::text, 2, ''0'')',
                  'coalesce(public.asst_remind_body(r.user_id, lpad(r.h::text, 2, ''0'') || '':'' || lpad(r.m::text, 2, ''0'')), ''Xatırlatma'')');
  if n = d then raise exception 'reminders_tick: yer tapılmadı'; end if;
  execute n;
end $$;

-- səhər xülasəsi: saat 8-də (Bakı), istəyənlərə — seçilmiş asistanın adı və tərzi ilə
create or replace function public.asst_morning_tick() returns int
language plpgsql security definer set search_path = public as $$
declare v_now timestamp := now() at time zone 'Asia/Baku'; r record; v_down text; v_ev int; v_n int := 0;
begin
  if extract(hour from v_now) <> 8 then return 0; end if;
  for r in select p.id, p.full_name, p.building_id, p.area_id, p.complex_id, p.asst_name, p.asst_styles, pet.name petname
             from profiles p left join pets pet on pet.id = p.buddy_pet_id
            where p.status = 'active' and p.asst_morning and (p.asst_morning_on is null or p.asst_morning_on < v_now::date)
            limit 3000 loop
    select string_agg(distinct lower(k.label), ', ') into v_down
      from incidents i cross join lateral (select case i.kind when 'su' then 'su' when 'isiq' then 'işıq' when 'qaz' then 'qaz' when 'lift' then 'lift'
                                                 when 'istilik' then 'istilik' when 'internet' then 'internet' else 'problem' end label) k
     where i.status = 'active' and (i.building_id = r.building_id or (i.scope = 'area' and i.area_id = r.area_id));
    select count(*) into v_ev from events e
     where e.status in ('approved', 'active', 'published') and (e.complex_id is null or e.complex_id = r.complex_id)
       and (e.starts_at at time zone 'Asia/Baku')::date = v_now::date;
    perform public.notify_users(array[r.id],
      '☀️ ' || coalesce(r.petname, r.asst_name, 'MİDA Asistan'),
      public.asst_line(r.asst_styles, 'morning') || ' ' || split_part(coalesce(r.full_name, ''), ' ', 1) || '! ' ||
        case when v_down is null then 'Binanda hər şey qaydasındadır ✅' else '⚠️ Binanda yoxdur: ' || v_down end ||
        case when v_ev > 0 then ' · Bu gün ' || v_ev || ' tədbir var 🎉' else '' end,
      jsonb_build_object('screen', 'ai', 'cat', 'system'));
    update profiles set asst_morning_on = v_now::date where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function public.asst_morning_tick() from public, anon, authenticated;
do $$ begin
  perform cron.schedule('mida_asst_morning', '5 * * * *', 'select public.asst_morning_tick()');
exception when others then raise notice 'cron.schedule alınmadı: %', sqlerrm;
end $$;

-- ═══ 2. AĞILLI AXTARIŞ: sinonimlər + kitabça / usta / obyekt bir yerdə ═══
create table if not exists ai_synonyms (
  id serial primary key,
  word text not null,
  means text not null,
  created_at timestamptz not null default now(),
  unique (word, means)
);
alter table ai_synonyms enable row level security;
drop policy if exists ai_syn_read on ai_synonyms;
create policy ai_syn_read on ai_synonyms for select using (true);
drop policy if exists ai_syn_admin on ai_synonyms;
create policy ai_syn_admin on ai_synonyms for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on ai_synonyms to authenticated;
grant usage, select on sequence ai_synonyms_id_seq to authenticated;

insert into ai_synonyms(word, means) values
 ('tibb bacısı', 'medsestra iynə ukol tibb'), ('iynə', 'tibb bacısı medsestra ukol'), ('ukol', 'tibb bacısı iynə'), ('medsestra', 'tibb bacısı iynə'),
 ('həkim', 'doktor klinika poliklinika'), ('doktor', 'həkim klinika'), ('aptek', 'aptek dərman eczane'), ('dərman', 'aptek'),
 ('santexnik', 'santexnika kran boru su'), ('kran', 'santexnik santexnika'), ('boru', 'santexnik'), ('elektrik', 'elektrik işıq rozetka'),
 ('işıq', 'elektrik'), ('rozetka', 'elektrik'), ('kombi', 'kombi istilik'), ('kondisioner', 'kondisioner kondisioner'),
 ('paltaryuyan', 'paltaryuyan'), ('soyuducu', 'soyuducu'), ('təmizlik', 'təmizlik xadimə'),
 ('xadimə', 'təmizlik'), ('müəllim', 'repetitor dərs'), ('repetitor', 'müəllim dərs'), ('dərs', 'müəllim repetitor'),
 ('dayə', 'uşaq baxıcısı dayə'), ('uşaq baxıcısı', 'dayə'), ('çilingər', 'qapı açar çilingər'), ('qapı açmaq', 'çilingər'),
 ('bərbər', 'bərbər saç gözəllik'), ('saç', 'bərbər gözəllik'), ('manikür', 'gözəllik manikür'), ('fotoqraf', 'foto çəkiliş fotoqraf'),
 ('masaj', 'masajist masaj'), ('masajist', 'masaj'), ('veterinar', 'baytar heyvan həkimi veterinar'), ('baytar', 'veterinar'),
 ('karqomat', 'kargomat karqo poçt'), ('kargomat', 'karqomat karqo poçt'), ('poçt', 'poçt karqo kargomat'),
 ('market', 'market ərzaq'), ('çörək', 'çörək market'), ('taksi', 'taksi yolüstü'), ('evakuator', 'evakuator'),
 ('lift', 'lift'), ('qaz', 'qaz azəriqaz'), ('su', 'su azərsu'), ('internet', 'internet provayder')
on conflict do nothing;
-- ümumi sözlər səhv nəticə gətirirdi
delete from ai_synonyms a where a.means ~ '(çatdırılma|məişət texnika| dükan| salon| maşın)'
  and exists (select 1 from ai_synonyms b where b.id <> a.id and b.word = a.word);
update ai_synonyms set means = trim(replace(replace(replace(replace(replace(means, ' çatdırılma', ''), ' məişət texnika', ''), ' dükan', ''), ' salon', ''), ' maşın', ''))
 where means ~ '(çatdırılma|məişət texnika| dükan| salon| maşın)';

create or replace function public.ai_smart_search(p_text text) returns json
language plpgsql stable security definer set search_path = public as $$
declare q text := ' ' || public.ai_norm(p_text) || ' '; qs text; t1 text[]; t2 text[]; v json;
  stop text[] := array['salam', 'menim', 'mene', 'bize', 'bizim', 'lazimdir', 'lazim', 'var', 'yox', 'harada', 'haradadir', 'harda',
                       'nece', 'tap', 'goster', 'zehmet', 'olmasa', 'bir', 'ucun', 'ile', 'kim', 'hansi', 'isteyirem', 'edin', 'olan', 'nomre', 'nomresi', 'kimde'];
begin
  -- sakinin öz sözləri (2 xal) + sinonimlər (1 xal)
  select array_agg(distinct left(t, greatest(4, length(t) - 2))) into t1
    from unnest(regexp_split_to_array(trim(q), '\s+')) t where length(t) >= 3 and not (t = any(stop));
  select string_agg(distinct public.ai_norm(s.means), ' ') into qs from ai_synonyms s where position(' ' || public.ai_norm(s.word) in q) > 0;
  select array_agg(distinct left(t, greatest(4, length(t) - 2))) into t2
    from unnest(regexp_split_to_array(trim(coalesce(qs, '')), '\s+')) t where length(t) >= 3 and not (t = any(stop));
  t2 := array(select x from unnest(coalesce(t2, '{}')) x where not (x = any(coalesce(t1, '{}'))));
  if t1 is null and coalesce(array_length(t2, 1), 0) = 0 then return '[]'::json; end if;
  t1 := coalesce(t1, '{}');
  select coalesce(json_agg(json_build_object('type', z.type, 'id', z.id, 'title', z.title, 'sub', z.sub, 'emoji', z.emoji) order by z.sc desc, z.pri), '[]'::json) into v
  from (
    select * from (
      select type, id, title, sub, emoji, pri,
             (select count(*) from unnest(t1) k where hay ~ ('\m' || k))::int * 2 + (select count(*) from unnest(t2) k where hay ~ ('\m' || k))::int sc
      from (
        select 'phone'::text type, b.id::text id, b.name title, b.phone sub, '📞'::text emoji, 1 pri,
               public.ai_norm(b.name || ' ' || coalesce(b.description, '') || ' ' || coalesce(c.name, '') || ' ' || coalesce(sc.name, '')) hay
          from phonebook b left join phonebook_categories c on c.id = b.category_id left join service_categories sc on sc.id = b.service_category_id
         where b.is_active
        union all
        select 'pro', p.user_id::text, coalesce(nullif(p.title, ''), pf.full_name), pf.full_name, '🛠', 2,
               public.ai_norm(coalesce(p.title, '') || ' ' || coalesce(p.bio, '') || ' ' ||
                 coalesce((select string_agg(s.name, ' ') from pro_categories pc join service_categories s on s.id = pc.category_id where pc.user_id = p.user_id), ''))
          from pros p join profiles pf on pf.id = p.user_id where p.status = 'approved'
        union all
        select 'place', x.id::text, x.name, coalesce(x.discount_text, x.address, x.category, ''), '📍', 3,
               public.ai_norm(x.name || ' ' || coalesce(x.category, '') || ' ' || coalesce(x.description, ''))
          from places x where x.is_active
      ) h
    ) a where a.sc > 0 order by a.sc desc, a.pri limit 6
  ) z;
  return v;
end $$;
grant execute on function public.ai_smart_search(text) to authenticated;

-- ai_ask: köhnə «yalnız ad üzrə» axtarış → ağıllı axtarış
do $$
declare d text; a int; b int; s text; e text;
begin
  select pg_get_functiondef('public.ai_ask(text)'::regprocedure) into d;
  if position('ai_smart_search' in d) > 0 then return; end if;
  s := '    select coalesce(json_agg(x), ''[]''::json) into v_cards from (' || chr(10) || '      (select ''place'' as type, p.id::text as id';
  e := '    if json_array_length(v_cards) > 0 then' || chr(10) || '      insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), ''search'');';
  a := position(s in d);
  if a = 0 then raise exception 'ai_ask: axtarış bloku tapılmadı'; end if;
  b := position(e in substr(d, a));
  if b = 0 then raise exception 'ai_ask: axtarış sonu tapılmadı'; end if;
  execute left(d, a - 1) || '    v_cards := public.ai_smart_search(p_text);' || chr(10) || substr(d, a + b - 1);
end $$;

-- ═══ 3. ÖZÜ ÖYRƏNMƏ ═══
-- bilik bazası cavabına kart bağlamaq (kitabça nömrəsi, usta, obyekt)
alter table ai_kb add column if not exists card jsonb;
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.ai_ask(text)'::regprocedure) into d;
  if position('k2.card' in d) > 0 then return; end if;
  n := replace(d, 'return json_build_object(''reply'', v_kb_ans, ''cards'', ''[]''::json, ''actions'', ''[]''::json, ''intent'', ''kb'');',
    'return json_build_object(''reply'', v_kb_ans, ''cards'', coalesce((select json_build_array(k2.card) from ai_kb k2 where k2.id = v_kb_id and k2.card is not null), ''[]''::json), ''actions'', ''[]''::json, ''intent'', ''kb'', ''kb_id'', v_kb_id);');
  if n = d then raise exception 'ai_ask: kb cavabı tapılmadı'; end if;
  execute n;
end $$;

-- admin cavabı + istəyə görə kart
create or replace function public.ai_answer2(p_id bigint, p_answer text, p_card jsonb default null, p_keywords text[] default '{}') returns void
language plpgsql security definer set search_path = public as $$
declare u ai_unanswered;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if length(trim(coalesce(p_answer, ''))) < 1 then raise exception 'Cavab yazın'; end if;
  select * into u from ai_unanswered where id = p_id;
  if u.id is null then raise exception 'Tapılmadı'; end if;
  update ai_unanswered set status = 'answered', answer = p_answer where id = p_id;
  insert into ai_kb(question, answer, keywords, card, created_by)
  values (u.text, trim(p_answer), coalesce(p_keywords, '{}'), case when p_card ? 'type' and p_card ? 'id' then p_card end, auth.uid());
  -- eyni sualı verən başqa sakinlər də cavabı alsın
  update ai_unanswered set status = 'answered', answer = p_answer
   where coalesce(status, 'new') <> 'answered' and id <> p_id and similarity(public.ai_norm(text), public.ai_norm(u.text)) > 0.6;
  if u.user_id is not null then
    perform public.notify_users(array[u.user_id], '🤖 Asistan cavab verdi', left(u.text, 60) || ' → ' || left(p_answer, 120),
      jsonb_build_object('screen', 'ai', 'cat', 'system'));
  end if;
end $$;
grant execute on function public.ai_answer2(bigint, text, jsonb, text[]) to authenticated;

-- yeni cavabsız sual → admin dərhal bilsin (eyni sual 1 saatda bir dəfə)
create or replace function public.ai_unanswered_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from ai_unanswered x where x.id <> new.id and x.created_at > now() - interval '1 hour'
                  and public.ai_norm(x.text) = public.ai_norm(new.text)) then
    perform public.notify_admins('🤖 Asistan cavab tapmadı', left(new.text, 120), jsonb_build_object('screen', 'admin_ai'));
  end if;
  return new;
end $$;
drop trigger if exists ai_unanswered_notify on ai_unanswered;
create trigger ai_unanswered_notify after insert on ai_unanswered for each row execute function public.ai_unanswered_notify();

-- 👍 / 👎: pis cavab → sual adminə düşür
create table if not exists ai_feedback (
  id bigserial primary key,
  user_id uuid references profiles(id) on delete set null,
  question text, reply text, good boolean not null, kb_id int,
  created_at timestamptz not null default now()
);
alter table ai_feedback enable row level security;
drop policy if exists ai_fb_admin on ai_feedback;
create policy ai_fb_admin on ai_feedback for select using (public.is_admin());
create or replace function public.ai_feedback_add(p_question text, p_reply text, p_good boolean, p_kb int default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  insert into ai_feedback(user_id, question, reply, good, kb_id) values (auth.uid(), left(p_question, 500), left(p_reply, 800), coalesce(p_good, true), p_kb);
  if not coalesce(p_good, true) and length(trim(coalesce(p_question, ''))) > 1 then
    insert into ai_unanswered(user_id, text) values (auth.uid(), left('👎 ' || trim(p_question), 500));
  end if;
  if p_kb is not null and p_good then update ai_kb set hits = hits + 1 where id = p_kb; end if;
end $$;
grant execute on function public.ai_feedback_add(text, text, boolean, int) to authenticated;

-- icmadan öyrənmə: sual-cavab yazışması → adminə «yeni bilgi» təklifi (təsdiqsiz heç nə öyrənmir)
create table if not exists ai_learn (
  id bigserial primary key,
  question text, answer text not null,
  source text not null default 'hall',
  msg_id bigint, taught_by uuid references profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'ok', 'no')),
  created_at timestamptz not null default now()
);
create index if not exists ai_learn_status on ai_learn(status, created_at desc);
alter table ai_learn enable row level security;
drop policy if exists ai_learn_admin on ai_learn;
create policy ai_learn_admin on ai_learn for all using (public.is_admin()) with check (public.is_admin());
grant select, update, delete on ai_learn to authenticated;

create or replace function public.ai_learn_from_hall() returns trigger
language plpgsql security definer set search_path = public as $$
declare q hall_messages;
begin
  if new.reply_to is null or new.kind <> 'text' or length(coalesce(new.body, '')) not between 3 and 400 then return new; end if;
  select * into q from hall_messages where id = new.reply_to;
  if q.id is null or q.sender_id = new.sender_id or coalesce(q.body, '') !~ '\?' or length(q.body) > 300 then return new; end if;
  -- telefon nömrəsi / şəxsi məlumat olan cavablar götürülmür
  if new.body ~ '\d{6,}' then return new; end if;
  if (select count(*) from ai_learn where msg_id is not null and created_at > now() - interval '1 hour') >= 30 then return new; end if;
  insert into ai_learn(question, answer, source, msg_id, taught_by) values (trim(q.body), trim(new.body), 'hall', new.id, null);
  return new;
end $$;
drop trigger if exists ai_learn_from_hall on hall_messages;
create trigger ai_learn_from_hall after insert on hall_messages for each row execute function public.ai_learn_from_hall();

-- sakin özü: icmada mesaja uzun bas → «💡 Asistana öyrət»
create or replace function public.ai_teach(p_msg bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m hall_messages; q hall_messages;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  select * into m from hall_messages where id = p_msg and deleted_at is null and hidden_at is null;
  if m.id is null or length(coalesce(m.body, '')) < 3 then raise exception 'Bu mesajdan öyrənmək olmur'; end if;
  if exists (select 1 from ai_learn where msg_id = m.id and taught_by = auth.uid()) then return; end if;
  if m.reply_to is not null then select * into q from hall_messages where id = m.reply_to; end if;
  insert into ai_learn(question, answer, source, msg_id, taught_by) values (nullif(trim(coalesce(q.body, '')), ''), trim(m.body), 'teach', m.id, auth.uid());
  perform public.notify_admins('💡 Asistana yeni bilgi təklif edildi', left(m.body, 120), jsonb_build_object('screen', 'admin_ai'));
end $$;
grant execute on function public.ai_teach(bigint) to authenticated;

create or replace function public.ai_learn_decide(p_id bigint, p_ok boolean, p_question text default null, p_answer text default null) returns void
language plpgsql security definer set search_path = public as $$
declare l ai_learn;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select * into l from ai_learn where id = p_id;
  if l.id is null then raise exception 'Tapılmadı'; end if;
  update ai_learn set status = case when p_ok then 'ok' else 'no' end where id = p_id;
  if p_ok then
    if length(trim(coalesce(p_question, l.question, ''))) < 2 then raise exception 'Sualı yazın'; end if;
    insert into ai_kb(question, answer, created_by) values (trim(coalesce(nullif(p_question, ''), l.question)), trim(coalesce(nullif(p_answer, ''), l.answer)), auth.uid());
    if l.taught_by is not null then
      perform public.notify_users(array[l.taught_by], '💡 Asistan sizdən öyrəndi!', 'Təşəkkürlər — bilginiz qonşulara kömək edəcək',
        jsonb_build_object('screen', 'ai', 'cat', 'system'));
    end if;
  end if;
end $$;
grant execute on function public.ai_learn_decide(bigint, boolean, text, text) to authenticated;

-- ən çox soruşulanlar — hazır suallar bu sıraya düzülür
create or replace function public.ai_popular() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(intent order by n desc), '[]'::json) from (
    select intent, count(*) n from ai_log where created_at > now() - interval '14 days' and intent is not null group by 1 order by 2 desc limit 12) x;
$$;
grant execute on function public.ai_popular() to authenticated;

-- ═══ 4. «BU İMKANI SINAYIN» — admin seçilmiş istifadəçilərə və ya hamıya göndərir ═══
create or replace function public.admin_feature_push(p_feature text, p_mode text default 'missing', p_users uuid[] default null,
  p_title text default null, p_body text default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_users uuid[]; v_route text; v_title text; v_body text;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select r, t, b into v_route, v_title, v_body from (values
    ('pet', '/pets/new', '🐾 Ev heyvanınızı tanış edin', 'Heyvanınızı əlavə edin — asistanınız olsun, itəndə bütün kompleks bilsin'),
    ('assistant', '/ai', '🤖 Öz asistanınızı seçin', 'Adını, xarakterini seçin — Leyla, Akif və ya heyvanınız. Səhər xülasəsi də göndərsin'),
    ('tour', '/tour', '🎮 2 dəqiqəlik tanışlıq', 'Tətbiqin bütün imkanlarını oynayaraq öyrənin'),
    ('reminders', '/reminders', '⏰ Xatırlatma qurun', 'Dərman, ödəniş, zibil — vaxtında xatırladaq'),
    ('card', '/card', '💳 Sakin kartınız', 'Partnyor dükanlarda QR göstərin — endirim və bonus'),
    ('notif', '/notif-settings', '🔔 Bildirişlərinizi qurun', 'Hansı mövzu gəlsin, hansı səssiz olsun — özünüz seçin'),
    ('prices', '/services/prices', '💰 Qiymət cədvəlinizi əlavə edin', 'Müştəri qiyməti dərhal görsün və birbaşa sifariş versin'),
    ('faq', '/services/faq', '✨ Ağıllı avto-cavabı qurun', 'Müştəri sual verəndə cavab dərhal sizin adınızdan getsin'),
    ('rides', '/rides', '🚗 Yolüstü', 'Şəhərə gedən qonşu ilə yol pulunu bölün'),
    ('phonebook', '/phonebook', '📞 Telefon kitabçası', 'Lazımi nömrələr bir yerdə — asistandan da soruşa bilərsiniz')
  ) f(k, r, t, b) where f.k = p_feature;
  if v_route is null then raise exception 'Naməlum imkan'; end if;
  if p_mode = 'users' then
    v_users := coalesce(p_users, '{}');
  elsif p_mode = 'all' then
    v_users := case when p_feature in ('prices', 'faq') then array(select user_id from pros where status = 'approved')
                    else array(select id from profiles where status = 'active' and not coalesce(staff_only, false)) end;
  else -- 'missing': hələ istifadə etməyənlər
    v_users := case p_feature
      when 'pet' then array(select p.id from profiles p where p.status = 'active' and not coalesce(p.staff_only, false) and not exists (select 1 from pets x where x.owner_id = p.id))
      when 'assistant' then array(select p.id from profiles p where p.status = 'active' and not coalesce(p.staff_only, false) and p.asst_name is null and p.buddy_pet_id is null)
      when 'tour' then array(select p.id from profiles p where p.status = 'active' and not coalesce(p.staff_only, false) and p.tour_done_at is null)
      when 'reminders' then array(select p.id from profiles p where p.status = 'active' and not coalesce(p.staff_only, false) and not exists (select 1 from reminders r where r.user_id = p.id))
      when 'prices' then array(select x.user_id from pros x where x.status = 'approved' and not exists (select 1 from pro_prices y where y.user_id = x.user_id))
      when 'faq' then array(select x.user_id from pros x where x.status = 'approved' and not exists (select 1 from pro_faq y where y.user_id = x.user_id))
      else array(select id from profiles where status = 'active' and not coalesce(staff_only, false)) end;
  end if;
  if coalesce(array_length(v_users, 1), 0) = 0 then return 0; end if;
  return public.notify_users(v_users, coalesce(nullif(trim(p_title), ''), v_title), coalesce(nullif(trim(p_body), ''), v_body),
    jsonb_build_object('screen', 'go', 'route', v_route, 'cat', 'system'));
end $$;
grant execute on function public.admin_feature_push(text, text, uuid[], text, text) to authenticated;

-- admin üçün: neçə nəfər hələ istifadə etmir
create or replace function public.admin_feature_stats() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'pet', (select count(*) from profiles p where p.status = 'active' and not coalesce(p.staff_only, false) and not exists (select 1 from pets x where x.owner_id = p.id)),
    'assistant', (select count(*) from profiles p where p.status = 'active' and not coalesce(p.staff_only, false) and p.asst_name is null and p.buddy_pet_id is null),
    'tour', (select count(*) from profiles p where p.status = 'active' and not coalesce(p.staff_only, false) and p.tour_done_at is null),
    'reminders', (select count(*) from profiles p where p.status = 'active' and not coalesce(p.staff_only, false) and not exists (select 1 from reminders r where r.user_id = p.id)),
    'prices', (select count(*) from pros x where x.status = 'approved' and not exists (select 1 from pro_prices y where y.user_id = x.user_id)),
    'faq', (select count(*) from pros x where x.status = 'approved' and not exists (select 1 from pro_faq y where y.user_id = x.user_id)),
    'all', (select count(*) from profiles where status = 'active' and not coalesce(staff_only, false)))
  where public.is_admin();
$$;
grant execute on function public.admin_feature_stats() to authenticated;
