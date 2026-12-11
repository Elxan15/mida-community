-- 0069: asistan — yeni xasiyyətlər, daha məntiqli axtarış (hərf səhvinə dözümlü); admin — problemlərin idarəsi (kim, necə göndərib)

-- ═══ 1. Yeni xasiyyətlər ═══
create or replace function public.asst_set(p_name text, p_emoji text, p_styles text[], p_morning boolean, p_char text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set
    asst_name = nullif(left(trim(coalesce(p_name, '')), 24), ''),
    asst_emoji = nullif(left(trim(coalesce(p_emoji, '')), 8), ''),
    asst_char = case when p_char in ('eflatun', 'leyla_nene', 'elxan') then p_char else asst_char end,
    asst_styles = coalesce((select array_agg(distinct s) from unnest(coalesce(p_styles, '{}')) s
                             where s in ('resmi', 'dost', 'qisa', 'yumor', 'esebi', 'relax', 'qaygikes', 'mudrik', 'motiv', 'sirin', 'enerji', 'sarkastik')), '{}'),
    asst_morning = coalesce(p_morning, false)
  where id = auth.uid();
end $$;

-- ═══ 2. Ağıllı axtarış: daha çox «boş söz», zəif uyğunluqlar atılır, hərf səhvində oxşar sözlə tapır ═══
create or replace function public.ai_smart_search(p_text text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare q text := ' ' || public.ai_norm(p_text) || ' '; qs text; t1 text[]; t2 text[]; v json; top int;
  stop text[] := array['salam', 'menim', 'mene', 'bize', 'bizim', 'lazimdir', 'lazim', 'var', 'yox', 'harada', 'haradadir', 'harda', 'hara',
                       'nece', 'tap', 'goster', 'zehmet', 'olmasa', 'bir', 'ucun', 'ile', 'kim', 'hansi', 'isteyirem', 'istiyirem', 'isdeyirem',
                       'isdeyrem', 'isteyrem', 'edin', 'olan', 'nomre', 'nomresi', 'kimde', 'yazmaq', 'yazim', 'yaz', 'yazin', 'demek', 'deyin',
                       'zeng', 'etmek', 'edim', 'olsun', 'men', 'sen', 'biz', 'siz', 'onu', 'bunu', 'ne', 'nedir', 'kimdir', 'lutfen', 'xahis',
                       'edirem', 'olar', 'mumkun', 'mumkundur', 'bilersiz', 'bilerem', 'bilmirem', 'telefon', 'elaqe', 'saxlamaq', 'admin', 'admine'];
begin
  select array_agg(distinct left(t, greatest(4, length(t) - 2))) into t1
    from unnest(regexp_split_to_array(trim(q), '\s+')) t where length(t) >= 3 and not (t = any(stop));
  select string_agg(distinct public.ai_norm(s.means), ' ') into qs from ai_synonyms s where position(' ' || public.ai_norm(s.word) in q) > 0;
  select array_agg(distinct left(t, greatest(4, length(t) - 2))) into t2
    from unnest(regexp_split_to_array(trim(coalesce(qs, '')), '\s+')) t where length(t) >= 3 and not (t = any(stop));
  t2 := array(select x from unnest(coalesce(t2, '{}')) x where not (x = any(coalesce(t1, '{}'))));
  if t1 is null and coalesce(array_length(t2, 1), 0) = 0 then return '[]'::json; end if;
  t1 := coalesce(t1, '{}');

  create temp table if not exists _ai_hits (type text, id text, title text, sub text, emoji text, pri int, sc int, nm text) on commit drop;
  truncate _ai_hits;
  insert into _ai_hits
  select type, id, title, sub, emoji, pri,
         -- addakı / kateqoriyadakı uyğunluq təsvirdəkindən dəyərlidir
         (select count(*) from unnest(t1) k where nm ~ ('\m' || k))::int * 3
       + (select count(*) from unnest(t1) k where hay ~ ('\m' || k) and nm !~ ('\m' || k))::int * 2
       + (select count(*) from unnest(t2) k where hay ~ ('\m' || k))::int, nm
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
    update _ai_hits set sc = 1 where exists (
      select 1 from unnest(t1) k, regexp_split_to_table(nm, '\s+') w
       where length(k) >= 4 and length(w) >= 4 and similarity(k, w) >= 0.45);
    select max(sc) into top from _ai_hits;
  end if;
  if coalesce(top, 0) = 0 then return '[]'::json; end if;

  -- yalnız ən güclü uyğunluqlara yaxın olanlar — təsadüfi adlar çıxmasın
  select coalesce(json_agg(json_build_object('type', z.type, 'id', z.id, 'title', z.title, 'sub', z.sub, 'emoji', z.emoji) order by z.sc desc, z.pri), '[]'::json) into v
  from (select * from _ai_hits where sc >= greatest(1, ceil(top * 0.6)) order by sc desc, pri limit 5) z;
  return v;
end $$;
grant execute on function public.ai_smart_search(text) to authenticated;

-- ═══ 3. Admin: problemlərin idarəsi ═══
create or replace function public.admin_incidents(p_filter text default 'pending', p_q text default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json; c json;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select json_build_object(
    'pending', count(*) filter (where status = 'pending'),
    'active', count(*) filter (where status = 'active'),
    'resolved', count(*) filter (where status = 'resolved' and coalesce(resolved_at, created_at) > now() - interval '30 days'),
    'rejected', count(*) filter (where status = 'rejected' and created_at > now() - interval '30 days')) into c
    from incidents where archived_at is null;
  select coalesce(json_agg(x order by x.ord, x.at desc), '[]'::json) into v from (
    select i.id, i.kind, i.scope, i.title, i.note, i.photo_url, i.status, i.weak, i.created_at, coalesce(i.last_report_at, i.created_at) at,
           i.confirm_count, i.restored_count, i.comments_count, i.admin_message, i.eta,
           case i.status when 'pending' then 0 when 'active' then 1 else 2 end ord,
           coalesce(b.name, (select a.name from areas a where a.id = i.area_id), 'Bütün kompleks') place,
           json_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'avatar', p.avatar_url, 'apartment', p.apartment,
                             'building', (select bb.name from buildings bb where bb.id = p.building_id)) creator,
           (select count(*) from incident_reports r where r.incident_id = i.id) reports
      from incidents i
      left join profiles p on p.id = i.created_by
      left join buildings b on b.id = i.building_id
     where i.archived_at is null
       and (p_filter = 'all'
            or (p_filter = 'pending' and i.status = 'pending')
            or (p_filter = 'active' and i.status = 'active')
            or (p_filter = 'resolved' and i.status = 'resolved' and coalesce(i.resolved_at, i.created_at) > now() - interval '30 days')
            or (p_filter = 'rejected' and i.status = 'rejected' and i.created_at > now() - interval '30 days'))
       and (p_q is null or length(trim(p_q)) < 2
            or public.ai_norm(coalesce(i.title, '') || ' ' || coalesce(i.note, '') || ' ' || coalesce(p.full_name, '') || ' ' || coalesce(p.phone, '') || ' ' || coalesce(b.name, ''))
               like '%' || public.ai_norm(p_q) || '%')
     order by 1 desc limit 150
  ) x;
  return json_build_object('counts', c, 'items', v);
end $$;
grant execute on function public.admin_incidents(text, text) to authenticated;

-- bir problemin bütün iştirakçıları: kim bildirib, kim təsdiqləyib, kim «gəldi» deyib
create or replace function public.admin_incident_people(p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return (select json_build_object(
    'creator', (select json_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'avatar', p.avatar_url, 'apartment', p.apartment,
                       'building', (select bb.name from buildings bb where bb.id = p.building_id))
                  from incidents i join profiles p on p.id = i.created_by where i.id = p_id),
    'people', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'apartment', p.apartment,
                                'building', (select bb.name from buildings bb where bb.id = p.building_id), 'type', r.type, 'at', r.created_at) order by r.created_at)
                          from incident_reports r join profiles p on p.id = r.user_id where r.incident_id = p_id), '[]'::json)));
end $$;
grant execute on function public.admin_incident_people(bigint) to authenticated;

-- ═══ 4. «elektrik lazımdır», «kombi ustası» → işıq/istilik kəsintisi yox, usta axtarışı ═══
do $$
declare d text; n text; anchor text := '  if v_int.key is null then' || chr(10) || '    -- hər yerdə axtarış';
begin
  select pg_get_functiondef('public.ai_ask(text)'::regprocedure) into d;
  if position('servis niyyəti' in d) > 0 then return; end if;
  if position(anchor in d) = 0 then raise exception 'ai_ask: lövbər tapılmadı'; end if;
  n := replace(d, anchor,
'  -- servis niyyəti: kommunal söz var, amma kəsinti yox, usta/nömrə axtarılır
  if v_int.key in (''su'', ''isiq'', ''qaz'', ''lift'', ''istilik'', ''internet'')
     and q ~ '' (usta\w*|elektrikci\w*|santexnik\w*|lazim\w*|cagir\w*|temir\w*|duzelt\w*|qurasdir\w*|nomre\w*|telefon\w*|kimdir|kim) ''
     and q !~ '' (yox\w*|kesil\w*|gelmir|getdi|islemir|zeif\w*|var|varmi|nevaxt|ne vaxt) '' then
    v_cards := public.ai_smart_search(p_text);
    if json_array_length(v_cards) > 0 then
      insert into ai_log(user_id, text, intent) values (me.id, left(p_text, 300), ''search'');
      return json_build_object(''reply'', public.ai_l(v_ru, ''Bunları tapdım:'', ''Вот что нашёл:''), ''cards'', v_cards, ''actions'', ''[]''::json, ''intent'', ''search'');
    end if;
    select * into v_int from ai_intents where key = ''usta'' and enabled and audience = ''resident'' limit 1;
  end if;
' || anchor);
  execute n;
end $$;
