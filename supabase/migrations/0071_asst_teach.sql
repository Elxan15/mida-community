-- 0071: asistan — sərt axtarış (nömrə yalnız ad/kateqoriya uyğun gələndə), hazır söz bazası, sakinlərdən öyrənmə, admin söhbət cavabları

-- ═══ 1. Axtarış ═══
create or replace function public.ai_smart_search(p_text text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare q text := ' ' || public.ai_norm(p_text) || ' '; qs text; t1 text[]; t2 text[]; v json; top int;
  stop text[] := array['salam', 'menim', 'mene', 'bize', 'bizim', 'lazimdir', 'lazim', 'var', 'yox', 'harada', 'haradadir', 'harda', 'hara',
                       'nece', 'tap', 'goster', 'zehmet', 'olmasa', 'bir', 'ucun', 'ile', 'kim', 'hansi', 'isteyirem', 'istiyirem', 'isdeyirem',
                       'isdeyrem', 'isteyrem', 'edin', 'olan', 'nomre', 'nomresi', 'kimde', 'yazmaq', 'yazim', 'yaz', 'yazin', 'demek', 'deyin',
                       'zeng', 'etmek', 'edim', 'olsun', 'men', 'sen', 'biz', 'siz', 'onu', 'bunu', 'ne', 'nedir', 'kimdir', 'lutfen', 'xahis',
                       'edirem', 'olar', 'mumkun', 'mumkundur', 'bilersiz', 'bilerem', 'bilmirem', 'telefon', 'elaqe', 'saxlamaq', 'admin', 'admine',
                       'ede', 'edek', 'edim', 'edir', 'edirik', 'edirsen', 'edersen', 'edin', 'bilerik', 'bilersen', 'biler', 'bilmek', 'bacarir', 'bacarirsan',
                       'nece', 'necesen', 'neynirsen', 'nedi', 'nedir', 'niye', 'neye', 'bize', 'size', 'sene', 'mene', 'ona', 'onlar', 'bu', 'ki', 'da', 'de', 've', 'ya',
                       'yaxsi', 'ela', 'salam', 'sagol', 'tesekkur', 'gel', 'get', 'ver', 'al', 'bax', 'goster', 'tap', 'istiyirem', 'lazim', 'basqa', 'hamisi', 'hansi', 'cox', 'az'];
begin
  select array_agg(distinct left(t, greatest(4, length(t) - 2))) into t1
    from unnest(regexp_split_to_array(trim(q), '\s+')) t where length(t) >= 3 and not (t = any(stop));
  select string_agg(distinct public.ai_norm(s.means), ' ') into qs from ai_synonyms s where position(' ' || public.ai_norm(s.word) in q) > 0;
  select array_agg(distinct left(t, greatest(4, length(t) - 2))) into t2
    from unnest(regexp_split_to_array(trim(coalesce(qs, '')), '\s+')) t where length(t) >= 3 and not (t = any(stop));
  -- «kombi ustası»: «usta» ümumi sözdür — başqa söz varsa, axtarışı o aparsın
  if coalesce(array_length(t1, 1), 0) > 1 and exists (select 1 from unnest(t1) x where x not like 'usta%') then
    t1 := array(select x from unnest(t1) x where x not like 'usta%');
  end if;
  t2 := array(select x from unnest(coalesce(t2, '{}')) x where not (x = any(coalesce(t1, '{}'))));
  if t1 is null and coalesce(array_length(t2, 1), 0) = 0 then return '[]'::json; end if;
  t1 := coalesce(t1, '{}');

  create temp table if not exists _ai_hits (type text, id text, title text, sub text, emoji text, pri int, sc int, nm text, m1 int) on commit drop;
  truncate _ai_hits;
  insert into _ai_hits
  select type, id, title, sub, emoji, pri,
         -- addakı / kateqoriyadakı uyğunluq təsvirdəkindən dəyərlidir
         (select count(*) from unnest(t1) k where nm ~ ('\m' || k))::int * 3
       + (select count(*) from unnest(t1) k where hay ~ ('\m' || k) and nm !~ ('\m' || k))::int * 2
       + (select count(*) from unnest(t2) k where hay ~ ('\m' || k))::int, nm,
         (select count(*) from unnest(t1) k where nm ~ ('\m' || k))::int
       + (select count(*) from unnest(t2) k where nm ~ ('\m' || k))::int
  from (
    select 'phone'::text type, b.id::text id, b.name title, b.phone sub, '📞'::text emoji, 1 pri,
           public.ai_norm(b.name || ' ' || coalesce(c.name, '') || ' ' || coalesce(sc.name, '')) nm,
           public.ai_norm(b.name || ' ' || coalesce(b.description, '') || ' ' || coalesce(c.name, '') || ' ' || coalesce(sc.name, '')) hay
      from phonebook b left join phonebook_categories c on c.id = b.category_id left join service_categories sc on sc.id = b.service_category_id
     where b.is_active
    union all
    select 'pro', p.user_id::text, coalesce(nullif(p.title, ''), pf.full_name), pf.full_name, '🛠', 2,
           public.ai_norm(coalesce(p.title, '') || ' ' || coalesce((select string_agg(s.name, ' ') from pro_categories pc join service_categories s on s.id = pc.category_id where pc.user_id = p.user_id), '')),
           public.ai_norm(coalesce(p.title, '') || ' ' || coalesce(p.bio, '') || ' ' ||
             coalesce((select string_agg(s.name, ' ') from pro_categories pc join service_categories s on s.id = pc.category_id where pc.user_id = p.user_id), ''))
      from pros p join profiles pf on pf.id = p.user_id where p.status = 'approved'
    union all
    select 'place', x.id::text, x.name, coalesce(x.discount_text, x.address, x.category, ''), '📍', 3,
           public.ai_norm(x.name || ' ' || coalesce(x.category, '')),
           public.ai_norm(x.name || ' ' || coalesce(x.category, '') || ' ' || coalesce(x.description, ''))
      from places x where x.is_active
  ) h;

  select max(sc) into top from _ai_hits;
  -- heç nə tapılmadı → hərf səhvi ola bilər: ad/kateqoriya sözlərinə oxşarlıq (pg_trgm)
  if coalesce(top, 0) = 0 then
    update _ai_hits set sc = 1, m1 = 1 where coalesce(array_length(t1, 1), 0) = 1 and exists (
      select 1 from unnest(t1) k, regexp_split_to_table(nm, '\s+') w
       where length(k) >= 4 and length(w) >= 4 and similarity(k, w) >= 0.45);
    select max(sc) into top from _ai_hits;
  end if;
  if coalesce(top, 0) = 0 then return '[]'::json; end if;

  -- yalnız ən güclü uyğunluqlara yaxın olanlar — təsadüfi adlar çıxmasın
  select coalesce(json_agg(json_build_object('type', z.type, 'id', z.id, 'title', z.title, 'sub', z.sub, 'emoji', z.emoji) order by z.sc desc, z.pri), '[]'::json) into v
  from (select * from _ai_hits where sc >= greatest(1, ceil(top * 0.6))
          -- çox sözlü sualda sözlərin ən azı yarısı uyğun gəlməlidir (yoxsa «necəsən, nə edirsən» kimi söhbətə nömrə çıxır)
          -- ad və ya kateqoriya uyğun gəlməlidir: yalnız təsvirdəki təsadüfi söz («edə bilər») nəticə vermir
          and m1 >= 1
        order by sc desc, pri limit 5) z;
  return v;
end $$;
grant execute on function public.ai_smart_search(text) to authenticated;

-- ═══ 2. Hazır söz bazası: ustalar, yerlər, xidmətlər + tez-tez səhv yazılışlar ═══
insert into ai_synonyms(word, means)
select w, m from (values
  ('işıqçı', 'elektrik'), ('elektrikçi', 'elektrik'), ('elektirik', 'elektrik'), ('elektrk', 'elektrik'), ('elekrik', 'elektrik'), ('tok', 'elektrik işıq'),
  ('provod', 'elektrik'), ('lampa', 'elektrik'), ('çılçıraq', 'elektrik'), ('avtomat', 'elektrik'), ('sayğac', 'elektrik sayğac'),
  ('santexnika', 'santexnik'), ('santeknik', 'santexnik'), ('santexnk', 'santexnik'), ('su ustası', 'santexnik'), ('unitaz', 'santexnik'), ('rakovina', 'santexnik'),
  ('vanna', 'santexnik'), ('dus', 'santexnik'), ('duş', 'santexnik'), ('kanalizasiya', 'santexnik'), ('tıxanıb', 'santexnik'), ('su axır', 'santexnik'), ('smesitel', 'santexnik kran'),
  ('kombı', 'kombi'), ('kombiy', 'kombi'), ('kotel', 'kombi'), ('qazan', 'kombi'), ('radiator', 'kombi istilik'), ('batareya', 'kombi istilik'), ('isitmə', 'kombi istilik'),
  ('kondisoner', 'kondisioner'), ('kandisioner', 'kondisioner'), ('kondi', 'kondisioner'), ('kondinsioner', 'kondisioner'), ('split', 'kondisioner'),
  ('xadime', 'təmizlik'), ('uborka', 'təmizlik'), ('təmizləmə', 'təmizlik'), ('xalça yuma', 'təmizlik xalça'), ('kimyəvi təmizləmə', 'təmizlik'),
  ('tibb bacisi', 'tibb bacısı'), ('medsestra', 'tibb bacısı'), ('sistem', 'tibb bacısı'), ('kapelnitsa', 'tibb bacısı'), ('damcı', 'tibb bacısı'),
  ('apteka', 'aptek'), ('aptekə', 'aptek'), ('eczane', 'aptek'), ('dərmanxana', 'aptek'), ('derman', 'aptek'),
  ('magazin', 'market'), ('maqazin', 'market'), ('dükan', 'market'), ('dukan', 'market'), ('ərzaq', 'market'), ('supermarket', 'market'),
  ('kafe', 'kafe restoran'), ('restoran', 'restoran kafe'), ('yemək', 'kafe restoran'), ('pizza', 'kafe restoran pizza'), ('şaurma', 'kafe şaurma'), ('dönər', 'kafe şaurma'),
  ('kuryer', 'çatdırılma kuryer'), ('dastavka', 'çatdırılma'), ('çatdırma', 'çatdırılma'),
  ('mebel', 'mebel usta'), ('mebelçi', 'mebel usta'), ('dülgər', 'mebel usta'), ('qapı', 'qapı usta'), ('pəncərə', 'pəncərə usta'), ('alüminium', 'pəncərə'),
  ('rəngsaz', 'təmir rəng'), ('malyar', 'təmir rəng'), ('təmirçi', 'təmir usta'), ('remont', 'təmir'), ('kafel', 'təmir kafel'), ('laminat', 'təmir'),
  ('soyuducu ustası', 'soyuducu'), ('xaladilnik', 'soyuducu'), ('paltaryuyan ustası', 'paltaryuyan'), ('stiralka', 'paltaryuyan'), ('televizor', 'texnika təmir'),
  ('wifi', 'internet'), ('vayfay', 'internet'), ('inet', 'internet'), ('modem', 'internet'), ('router', 'internet'),
  ('saçqırxan', 'bərbər'), ('parikmaxer', 'bərbər'), ('salon', 'gözəllik salon'), ('kosmetoloq', 'gözəllik'), ('pedikür', 'gözəllik manikür'),
  ('repititor', 'repetitor'), ('müəllimə', 'müəllim'), ('ingilis dili', 'müəllim dərs'), ('riyaziyyat', 'müəllim dərs'),
  ('it həkimi', 'veterinar'), ('pişik həkimi', 'veterinar'), ('vet', 'veterinar'),
  ('taksi çağır', 'taksi'), ('bolt', 'taksi'), ('uber', 'taksi'), ('maşın', 'taksi yolüstü'),
  ('poçt', 'poçt'), ('azerpoct', 'poçt'), ('posilka', 'poçt karqo'), ('bağlama', 'poçt karqo'),
  ('açar', 'çilingər'), ('zamok', 'çilingər'), ('qıfıl', 'çilingər'),
  ('dayə', 'uşaq baxıcısı'), ('nyanya', 'uşaq baxıcısı'), ('baxıcı', 'uşaq baxıcısı'),
  ('həkim çağır', 'həkim'), ('vrach', 'həkim'), ('pediatr', 'həkim uşaq'), ('stomatoloq', 'həkim diş'), ('diş', 'həkim diş')
) v(w, m)
where not exists (select 1 from ai_synonyms s where lower(s.word) = lower(v.w));

-- ═══ 3. Sakinlərdən öyrənmə: «söz → seçim» (telefon gündə bir dəfə göndərir) ═══
create table if not exists ai_word_votes (
  user_id uuid not null references profiles(id) on delete cascade,
  word text not null,
  means text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, word, means)
);
alter table ai_word_votes enable row level security;
create table if not exists ai_word_decided (word text primary key, means text, ok boolean, decided_at timestamptz default now());
alter table ai_word_decided enable row level security;

create or replace function public.ai_learn_push(p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare x jsonb;
begin
  if auth.uid() is null or jsonb_typeof(p_items) <> 'array' then return; end if;
  for x in select * from jsonb_array_elements(p_items) limit 30 loop
    if length(coalesce(x->>'w', '')) between 2 and 60 and length(coalesce(x->>'m', '')) between 2 and 60 and (x->>'w') !~ '\d{6,}' then
      insert into ai_word_votes(user_id, word, means) values (auth.uid(), lower(trim(x->>'w')), lower(trim(x->>'m'))) on conflict do nothing;
    end if;
  end loop;
end $$;
grant execute on function public.ai_learn_push(jsonb) to authenticated;

-- admin: sakinlərin təklifləri (neçə nəfər eyni şeyi seçib)
create or replace function public.ai_word_suggestions() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return coalesce((select json_agg(x order by x.n desc, x.last desc) from (
    select v.word, v.means, count(*) n, max(v.created_at) last
      from ai_word_votes v
     where not exists (select 1 from ai_word_decided d where d.word = v.word)
       and not exists (select 1 from ai_synonyms s where public.ai_norm(s.word) = public.ai_norm(v.word))
     group by v.word, v.means limit 100) x), '[]'::json);
end $$;
grant execute on function public.ai_word_suggestions() to authenticated;

create or replace function public.ai_word_decide(p_word text, p_means text, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if p_ok then
    insert into ai_synonyms(word, means) select trim(p_word), trim(p_means)
     where not exists (select 1 from ai_synonyms s where public.ai_norm(s.word) = public.ai_norm(p_word));
  end if;
  insert into ai_word_decided(word, means, ok) values (lower(trim(p_word)), p_means, p_ok)
  on conflict (word) do update set means = excluded.means, ok = excluded.ok, decided_at = now();
end $$;
grant execute on function public.ai_word_decide(text, text, boolean) to authenticated;

-- ═══ 4. Admin öyrədir: söhbət cavabları (telefonlar gündə bir dəfə yükləyir) ═══
create table if not exists ai_talk (
  id bigserial primary key,
  phrases text[] not null,           -- sual variantları: «necəsən», «nə var nə yox»
  replies text[] not null,           -- cavab variantları (təkrar olmasın deyə bir neçə)
  choices text[] not null default '{}', -- sonra göstərilən düymələr (lib/choices açarları)
  mood text not null default 'happy',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table ai_talk enable row level security;
drop policy if exists ai_talk_read on ai_talk;
create policy ai_talk_read on ai_talk for select using (true);

create or replace function public.ai_talk_pack() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('v', coalesce((select extract(epoch from max(updated_at))::bigint from ai_talk), 0),
    'items', coalesce((select json_agg(json_build_object('id', id, 'p', phrases, 'r', replies, 'c', choices, 'mood', mood)) from ai_talk where active), '[]'::json));
$$;
grant execute on function public.ai_talk_pack() to authenticated;

create or replace function public.ai_talk_save(p_id bigint, p_phrases text[], p_replies text[], p_choices text[], p_mood text, p_active boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if coalesce(array_length(p_phrases, 1), 0) = 0 or coalesce(array_length(p_replies, 1), 0) = 0 then raise exception 'Sual və cavab yazın'; end if;
  if p_id is null then
    insert into ai_talk(phrases, replies, choices, mood, active) values (p_phrases, p_replies, coalesce(p_choices, '{}'), coalesce(p_mood, 'happy'), coalesce(p_active, true)) returning id into v;
  else
    update ai_talk set phrases = p_phrases, replies = p_replies, choices = coalesce(p_choices, '{}'), mood = coalesce(p_mood, 'happy'), active = coalesce(p_active, true), updated_at = now() where id = p_id;
    v := p_id;
  end if;
  return v;
end $$;
grant execute on function public.ai_talk_save(bigint, text[], text[], text[], text, boolean) to authenticated;

create or replace function public.ai_talk_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  delete from ai_talk where id = p_id;
end $$;
grant execute on function public.ai_talk_delete(bigint) to authenticated;
