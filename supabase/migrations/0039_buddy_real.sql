-- 0039: heyvan asistanı — real qayğıya təşviq, gündəlik rejim, xatırlatmanın təkrarı;
--       öz heyvanını / sorğunu / cavabını bəyənmək olmaz

-- ═════════ 1. Növə görə real cədvəl (dow: həftənin günü 0=bazar, null=hər gün; alt: 2 gündən bir) ═════════
drop function if exists public.buddy_schedule(text);
create or replace function public.buddy_schedule(p_species text) returns table(kind text, h int, dow int, alt boolean)
language sql immutable as $$
  select x.k, x.h, x.d, x.a from (values
    ('dog', 'food', 8, null::int, false), ('dog', 'walk', 9, null, false), ('dog', 'water', 13, null, false), ('dog', 'play', 17, null, false), ('dog', 'food', 19, null, false), ('dog', 'walk', 21, null, false),
    ('cat', 'food', 8, null, false), ('cat', 'water', 12, null, false), ('cat', 'litter', 16, null, false), ('cat', 'food', 19, null, false), ('cat', 'play', 21, null, false),
    ('bird', 'food', 8, null, false), ('bird', 'water', 11, null, false), ('bird', 'talk', 15, null, false), ('bird', 'cage', 18, 6, false),
    ('fish', 'food', 9, null, false), ('fish', 'food', 19, null, false), ('fish', 'tank', 12, 6, false),
    ('rabbit', 'food', 8, null, false), ('rabbit', 'water', 12, null, false), ('rabbit', 'play', 17, null, false), ('rabbit', 'food', 19, null, false),
    ('hamster', 'water', 10, null, false), ('hamster', 'cage', 16, 0, false), ('hamster', 'food', 20, null, false),
    ('turtle', 'food', 10, null, true), ('turtle', 'sun', 13, null, false), ('turtle', 'tank', 18, 0, false),
    ('other', 'food', 9, null, false), ('other', 'water', 13, null, false), ('other', 'food', 19, null, false)
  ) as x(s, k, h, d, a)
  where x.s = case when coalesce(p_species, 'other') in ('dog', 'cat', 'bird', 'fish', 'rabbit', 'hamster', 'turtle') then p_species else 'other' end;
$$;

-- ═════════ 2. Heyvanın «səsi» — real həyatdakı ehtiyac, nə etməli ═════════
create or replace function public.buddy_line(p_species text, p_kind text, p_name text) returns text
language plpgsql volatile as $$
declare a text[]; s text := coalesce(p_species, 'other');
begin
  a := case p_kind
    when 'food' then case s
      when 'dog' then array['Hav! Qarnım acıb 🍖 Gəl, kasama yeməyimi tök — səni qapıda gözləyirəm.', 'Yemək vaxtıdır! 🥺 Kasama bax, boşdur. Bir ovuc yem, bir az da sevgi 🐶', 'Hav-hav! Səhərdən səni gözləyirəm — yeməyimi verərsən? 🍗']
      when 'cat' then array['Miyav… acmışam 🐟 Kasamı doldurarsan?', 'Mrrr… yemək vaxtı keçir, mən də səbirsizləşirəm 😼 Gəl yemimi ver.', 'Miyav! Ayağına sürtünürəm — bilirsən niyə 😽 Yemək!']
      when 'bird' then array['Cik-cik! Dən qabım boşalıb 🌾 Təzə dən tökərsən?', 'Cik! Bir dilim alma, bir az dən — günüm gözəl keçər 🍎']
      when 'fish' then array['Blup-blup… yuxarı üzürəm — yem vaxtıdır 🐠 Bir çimdik kifayətdir!', 'Akvariumun yanına gəl, yemimi ver 🫧 Çox yox — 2-3 dəqiqəyə yeyəcəyim qədər.']
      when 'rabbit' then array['Təzə ot və bir az yaşıllıq verərsən? 🌿 Qulaqlarım gözləyir!', 'Burnum oynayır — yemək vaxtıdır 🐰 Otum qurtarıb.']
      when 'hamster' then array['Axşam oldu, oyandım! 🐹 Yemimi ver, gecə qaçışına hazırlaşım.', 'Yanaqlarım boşdur 🌰 Bir az dən, bir parça tərəvəz?']
      when 'turtle' then array['Bu gün yemək günümdür 🥬 Bir az yaşıllıq verərsən?', 'Yavaş-yavaş gəlirəm… acmışam 🐢 Yemimi ver.']
      else array['Acmışam 🍽 Yeməyimi verərsən?'] end
    when 'water' then case s
      when 'cat' then array['Suyum köhnəlib 💧 Təzə su tökərsən? Pişiklər təzə suyu sevir.', 'Miyav… kasamdakı su təzə deyil 💧']
      when 'dog' then array['Hav! Su kasam boşdur 💧 Doldurarsan?', 'Çox qaçdım, susadım 💦 Təzə su lazımdır!']
      when 'hamster' then array['Su butulkamı yoxla 💧 boşalıbsa doldur, zəhmət olmasa.']
      else array['Təzə su vaxtıdır 💧', 'Susamışam 💦 Suyumu təzələyərsən?'] end
    when 'walk' then case s
      when 'dog' then array['Qapının yanında oturmuşam… gəzməyə çıxaq? 🦮 Mənə 20-30 dəqiqə bəsdir!', 'Hav-hav! Qayışımı götür, həyətdə bir dövrə vuraq 🌳', 'Gəzinti vaxtıdır! 🐾 Həm mənə, həm sənə yaxşıdır.']
      else array['Bir az gəzək? 🐾'] end
    when 'play' then case s
      when 'cat' then array['Darıxıram 🧶 10 dəqiqə mənimlə oynayarsan? Saplı oyuncaq olar!', 'Gecə qaçış saatımdır 😼 Gəl oynayaq, yoxsa pərdəni ovlayacam!']
      when 'dog' then array['Topu at, gətirim! 🎾 Bir az vaxt ayır mənə.', 'Bütün gün səni gözlədim 🐶 İndi oynayaq?']
      when 'rabbit' then array['Məni bir az qəfəsdən çıxar 🐰 Tullanmaq, qaçmaq istəyirəm!']
      else array['Mənimlə bir az vaxt keçir 🎈'] end
    when 'litter' then array['Lotokumu təmizləsən, çox minnətdar olaram 🙏 Pişiklər çirkli tualetə getməyi sevmir.', 'Miyav… tualetim təmiz olmayanda əsəbiləşirəm 😾 Bir baxarsan?']
    when 'cage' then case s
      when 'hamster' then array['Evimi təmizləmək vaxtıdır 🧹 Yatağımın hamısını atma — bir az qoy, iyimi tanıyım.']
      else array['Qəfəsimi təmizləsən, daha gözəl oxuyaram ✨', 'Həftəlik təmizlik vaxtıdır 🧹'] end
    when 'tank' then case s
      when 'turtle' then array['Akvariumumun suyunu dəyişmək vaxtıdır 🐢 Tısbağa suyu tez çirklənir.']
      else array['Həftəlik qayğı: suyun bir hissəsini (təxminən 20%) dəyiş 🫧', 'Akvariumun suyuna bax — bulanıqdır? 🐠'] end
    when 'talk' then array['Cik-cik! Mənimlə danış 🦜 Quşlar söhbəti sevir — tək qalanda darıxırıq.', 'Bu gün mahnı oxumaq həvəsindəyəm 🎶 Yanıma gəl!']
    when 'sun' then array['Bir az günəş (ya UV lampası) altında isinmək istəyirəm ☀️ Qabığım üçün vacibdir.']
    when 'again' then case s
      when 'dog' then array['Hav… hələ də gözləyirəm 🥺 Unutmamısan ki?']
      when 'cat' then array['Miyav! İkinci dəfə deyirəm 😾']
      else array['Hələ də gözləyirəm 🥺'] end
    when 'vaccine' then array['Peyvəndimin vaxtı yaxınlaşır 💉 Baytara yazılaq?', 'Son peyvəndimdən təxminən bir il keçib — baytar vaxtıdır 🏥']
    when 'birthday' then array['🎂 Bu gün mənim ad günümdür! Mənə bir az əlavə sevgi və gəzinti 🎁']
    when 'thanks' then case s
      when 'dog' then array['Hav-hav! Sən ən yaxşı sahibsən 🐶❤️', 'Quyruğumu yelləyirəm — təşəkkürlər! 🐾']
      when 'cat' then array['Mrrr… mırıldayıram, deməli razıyam 😽', 'Miyav. Yaxşı, bu dəfə səni bağışladım 😼❤️']
      when 'bird' then array['Cik-cik-cik! Sənin üçün mahnı oxuyuram 🎶']
      when 'fish' then array['Blup! Sevincdən fırlanıram 🐠']
      else array['Təşəkkürlər! ❤️'] end
    when 'tip' then case s
      when 'dog' then array['💡 Şokolad, üzüm, kişmiş, soğan və sarımsaq itlər üçün zəhərlidir.', '💡 Yetkin it adətən gündə 2 dəfə yeyir. Sümük (xüsusən bişmiş) verməyin — qırılıb zədələyə bilər.', '💡 İtin gündə ən azı 1-2 dəfə gəzintiyə ehtiyacı var — həm sağlamlıq, həm sakitlik üçün.']
      when 'cat' then array['💡 Çox pişik laktozanı həzm etmir — süd verməmək daha yaxşıdır.', '💡 Zanbaq (lilia) gülü pişiklər üçün çox təhlükəlidir, evdə saxlamayın.', '💡 Pişiklər tez-tez az-az içir — suyu yeməkdən aralı qoysanız, daha çox içər.']
      when 'bird' then array['💡 Avokado və şokolad quşlar üçün zəhərlidir.', '💡 Teflon qab çox qızanda çıxan buxar quşlar üçün təhlükəlidir — mətbəxdən uzaq saxlayın.']
      when 'fish' then array['💡 Ən çox balıq artıq yemdən ölür — artıq yem suyu çirkləndirir.', '💡 Suyu dəyişəndə kran suyunu bir gün saxlayın və ya kondisioner istifadə edin.']
      when 'rabbit' then array['💡 Dovşanın yeməyinin əsası ot/saman olmalıdır; kök arabir verilən «şirniyyatdır».', '💡 Dovşanlar gündə bir neçə saat qəfəsdən kənarda hərəkət etməlidir.']
      when 'hamster' then array['💡 Hamster gecə heyvanıdır — gündüz yatarkən oyatmayın.', '💡 Sitrus meyvələri və şokolad hamsterlər üçün uyğun deyil.']
      when 'turtle' then array['💡 Yetkin tısbağa adətən 2-3 gündə bir yeyir — hər gün yedirtmək lazım deyil.', '💡 Tısbağaya UV işıq lazımdır — onsuz qabığı yumşalır.']
      else array['💡 Təzə su hər gün — ən sadə, ən vacib qayğıdır.'] end
    else array['Salam! 🐾'] end;
  return a[1 + floor(random() * array_length(a, 1))::int];
end $$;

-- ═════════ 3. Bu günün rejimi (asistan ekranında) ═════════
create or replace function public.buddy_today(p_pet bigint) returns json
language sql stable security definer set search_path = public as $$
  with b as (select (now() at time zone 'Asia/Baku') t), pt as (select * from pets where id = p_pet)
  select coalesce(json_agg(json_build_object('kind', s.kind, 'h', s.h,
           'done', exists (select 1 from pet_care c where c.pet_id = p_pet and c.kind = s.kind
                            and c.at >= ((date_trunc('day', b.t) + make_interval(hours => greatest(s.h - 3, 0))) at time zone 'Asia/Baku'))) order by s.h), '[]'::json)
  from pt, b, public.buddy_schedule(pt.species) s
  where (s.dow is null or s.dow = extract(dow from b.t)::int)
    and (not s.alt or extract(doy from b.t)::int % 2 = 0);
$$;

create or replace function public.buddy_state() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'pet', case when pt.id is not null then json_build_object('id', pt.id, 'name', pt.name, 'species', pt.species, 'photo', pt.photos[1], 'vaccine_at', pt.vaccine_at, 'born', pt.born) end,
    'push', me.buddy_push,
    'today', case when pt.id is not null then public.buddy_today(pt.id) else '[]'::json end,
    'care', coalesce((select json_object_agg(kind, at) from (select kind, max(at) at from pet_care where pet_id = pt.id and at > now() - interval '2 days' group by kind) c), '{}'::json),
    'msgs', coalesce((select json_agg(json_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'at', m.created_at) order by m.created_at)
                        from (select * from pet_buddy_msgs where user_id = me.id and (pet_id is null or pet_id = pt.id) order by created_at desc limit 15) m), '[]'::json),
    'mine', coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'species', x.species, 'photo', x.photos[1]) order by x.created_at)
                        from pets x where x.owner_id = me.id and not x.hidden), '[]'::json))
  from profiles me left join pets pt on pt.id = me.buddy_pet_id and pt.owner_id = me.id
  where me.id = auth.uid();
$$;

-- ana səhifə üçün yüngül: heyvan + son mesaj
create or replace function public.buddy_brief() returns json
language sql stable security definer set search_path = public as $$
  select case when pt.id is null then null else json_build_object(
    'id', pt.id, 'name', pt.name, 'species', pt.species, 'photo', pt.photos[1],
    'last', (select body from pet_buddy_msgs m where m.user_id = me.id and m.pet_id = pt.id and m.kind not in ('thanks') order by created_at desc limit 1),
    'left', (select count(*) from json_array_elements(public.buddy_today(pt.id)) e
              where not (e->>'done')::boolean and (e->>'h')::int <= extract(hour from now() at time zone 'Asia/Baku'))) end
  from profiles me left join pets pt on pt.id = me.buddy_pet_id and pt.owner_id = me.id
  where me.id = auth.uid();
$$;
grant execute on function public.buddy_today(bigint) to authenticated;
grant execute on function public.buddy_state() to authenticated;
grant execute on function public.buddy_brief() to authenticated;

-- qayğı qeydi: «real həyatda etdim» → heyvan təşəkkür edir, bəzən faydalı məsləhət əlavə edir
create or replace function public.buddy_care(p_kind text) returns json
language plpgsql security definer set search_path = public as $$
declare pt pets; v_line text;
begin
  select p.* into pt from pets p join profiles me on me.buddy_pet_id = p.id and me.id = auth.uid() where p.owner_id = auth.uid();
  if pt.id is null then raise exception 'Asistan heyvan seçilməyib'; end if;
  if p_kind not in ('food', 'water', 'walk', 'play', 'litter', 'cage', 'tank', 'talk', 'sun', 'pet') then raise exception 'Yanlış əməliyyat'; end if;
  if exists (select 1 from pet_care where pet_id = pt.id and kind = p_kind and at > now() - interval '10 minutes') then
    return json_build_object('reply', case pt.species when 'cat' then 'Miyav… bayaq etdin axı 😹' when 'dog' then 'Hav! Bayaq etdin, amma yenə sevinirəm 🐶' else 'Bayaq etdin, təşəkkürlər 🐾' end,
                             'today', public.buddy_today(pt.id));
  end if;
  insert into pet_care(pet_id, kind) values (pt.id, p_kind);
  v_line := public.buddy_line(pt.species, 'thanks', pt.name);
  if random() < 0.45 then v_line := v_line || E'\n\n' || public.buddy_line(pt.species, 'tip', pt.name); end if;
  insert into pet_buddy_msgs(user_id, pet_id, kind, body) values (auth.uid(), pt.id, 'thanks', v_line);
  return json_build_object('reply', v_line, 'today', public.buddy_today(pt.id));
end $$;
grant execute on function public.buddy_care(text) to authenticated;

-- hər 30 dəq: vaxtı çatan qayğını heyvanın dili ilə xatırlat; 2 saat sonra edilməyibsə bir dəfə təkrar (gündə ən çoxu 4 push)
create or replace function public.buddy_tick() returns int
language plpgsql security definer set search_path = public as $$
declare r record; s record; v_now timestamp := now() at time zone 'Asia/Baku'; v_h int := extract(hour from v_now); v_day date := v_now::date;
        v_slot text; v_body text; n int := 0; v_push int; v_title text;
begin
  for r in select me.id uid, me.buddy_push, pt.* from profiles me join pets pt on pt.id = me.buddy_pet_id and pt.owner_id = me.id
            where me.status = 'active' and not pt.hidden loop
    select count(*) into v_push from pet_buddy_msgs where user_id = r.uid and slot is not null and created_at > now() - interval '20 hours' and kind <> 'hello';
    v_title := (case r.species when 'dog' then '🐶 ' when 'cat' then '🐱 ' when 'bird' then '🦜 ' when 'fish' then '🐠 ' when 'rabbit' then '🐰 ' when 'hamster' then '🐹 ' when 'turtle' then '🐢 ' else '🐾 ' end) || r.name;
    for s in select * from public.buddy_schedule(r.species) x
              where (x.dow is null or x.dow = extract(dow from v_now)::int) and (not x.alt or extract(doy from v_now)::int % 2 = 0) loop
      -- vaxtı çatıb
      if s.h = v_h then
        v_slot := v_day || ':' || s.kind || ':' || s.h;
        continue when exists (select 1 from pet_care c where c.pet_id = r.id and c.kind = s.kind and c.at > now() - interval '3 hours');
        v_body := public.buddy_line(r.species, s.kind, r.name);
        insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, s.kind, v_body, v_slot) on conflict (user_id, slot) do nothing;
        if found then
          n := n + 1;
          if r.buddy_push and v_push < 4 then
            v_push := v_push + 1;
            perform public.notify_users(array[r.uid], v_title, v_body, jsonb_build_object('screen', 'ai', 'cat', 'pets', 'image', r.photos[1]));
          end if;
        end if;
      -- 2 saat keçib, yemək/su/gəzinti hələ qeyd edilməyib → bir dəfə təkrar
      elsif s.h + 2 = v_h and s.kind in ('food', 'water', 'walk') then
        continue when not exists (select 1 from pet_buddy_msgs m where m.user_id = r.uid and m.slot = v_day || ':' || s.kind || ':' || s.h);
        continue when exists (select 1 from pet_care c where c.pet_id = r.id and c.kind = s.kind and c.at > now() - interval '3 hours');
        v_body := public.buddy_line(r.species, 'again', r.name) || ' ' || public.buddy_line(r.species, s.kind, r.name);
        insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, s.kind, v_body, v_day || ':again:' || s.kind || ':' || s.h) on conflict (user_id, slot) do nothing;
        if found and r.buddy_push and v_push < 4 then
          v_push := v_push + 1;
          perform public.notify_users(array[r.uid], v_title, v_body, jsonb_build_object('screen', 'ai', 'cat', 'pets', 'image', r.photos[1]));
        end if;
      end if;
    end loop;
    -- peyvənd (həftədə bir) və ad günü — səhər 11:00; gündəlik faydalı məsləhət — 12:00 (push-suz)
    if v_h = 11 then
      if r.vaccine_at is not null and r.vaccine_at < now() - interval '11 months' then
        v_slot := 'vac:' || to_char(v_day, 'IYYY-IW');
        insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, 'vaccine', public.buddy_line(r.species, 'vaccine', r.name), v_slot) on conflict do nothing;
        if found and r.buddy_push then perform public.notify_users(array[r.uid], '💉 ' || r.name, 'Peyvəndimin vaxtıdır — baytara yazılaq?', jsonb_build_object('screen', 'ai', 'cat', 'pets')); end if;
      end if;
      if r.born is not null and to_char(r.born, 'MM-DD') = to_char(v_day, 'MM-DD') and r.born < v_day then
        v_slot := 'bday:' || v_day;
        insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, 'birthday', public.buddy_line(r.species, 'birthday', r.name), v_slot) on conflict do nothing;
        if found then perform public.notify_users(array[r.uid], '🎂 ' || r.name || ' bu gün ad günüdür!', 'Təbrik etməyi unutma 🎁', jsonb_build_object('screen', 'ai', 'cat', 'pets')); end if;
      end if;
    end if;
    if v_h = 12 and extract(dow from v_now)::int in (2, 5) then
      insert into pet_buddy_msgs(user_id, pet_id, kind, body, slot) values (r.uid, r.id, 'tip', public.buddy_line(r.species, 'tip', r.name), 'tip:' || v_day) on conflict do nothing;
    end if;
  end loop;
  delete from pet_buddy_msgs where created_at < now() - interval '60 days';
  return n;
end $$;
revoke execute on function public.buddy_tick() from public, anon, authenticated;

-- ═════════ 4. Öz heyvanını / sorğunu / cavabını bəyənmək olmaz ═════════
delete from pet_likes l using pets p where p.id = l.pet_id and p.owner_id = l.user_id;
delete from poll_likes l using polls p where p.id = l.poll_id and p.created_by = l.user_id;
delete from pet_answer_likes l using pet_answers a where a.id = l.answer_id and a.user_id = l.user_id;
delete from reactions r using posts p where r.target = 'post' and p.id = r.target_id and p.author_id = r.user_id;
delete from post_likes l using posts p where p.id = l.post_id and p.author_id = l.user_id;
do $$ begin perform public.sys_on(); update posts p set likes_count = (select count(*) from post_likes l where l.post_id = p.id) where likes_count > 0; end $$;

create or replace function public.pet_like(p_id bigint, p_on boolean) returns int
language plpgsql security definer set search_path = public as $$
declare o uuid; n int;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  select owner_id into o from pets where id = p_id;
  if o = auth.uid() then raise exception 'Öz heyvanınızı bəyənə bilməzsiniz'; end if;
  if p_on then
    insert into pet_likes(pet_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 and (select count(*) from pet_likes where pet_id = p_id) in (1, 10, 25, 50, 100) then
      perform public.notify_users(array[o], '❤️ ' || (select name from pets where id = p_id) || ' qonşulara xoş gəlir',
        (select count(*) from pet_likes where pet_id = p_id) || ' qonşu bəyəndi', jsonb_build_object('screen', 'pet', 'id', p_id));
    end if;
  else
    delete from pet_likes where pet_id = p_id and user_id = auth.uid();
  end if;
  return (select count(*) from pet_likes where pet_id = p_id);
end $$;
grant execute on function public.pet_like(bigint, boolean) to authenticated;

create or replace function public.poll_like(p_poll bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if exists (select 1 from polls where id = p_poll and created_by = auth.uid()) then raise exception 'Öz sorğunuzu bəyənə bilməzsiniz'; end if;
  if p_on then insert into poll_likes(poll_id, user_id) values (p_poll, auth.uid()) on conflict do nothing;
  else delete from poll_likes where poll_id = p_poll and user_id = auth.uid(); end if;
end $$;
grant execute on function public.poll_like(bigint, boolean) to authenticated;

create or replace function public.pet_answer_like(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  if exists (select 1 from pet_answers where id = p_id and user_id = auth.uid()) then raise exception 'Öz cavabınızı bəyənə bilməzsiniz'; end if;
  if p_on then insert into pet_answer_likes(answer_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  else delete from pet_answer_likes where answer_id = p_id and user_id = auth.uid(); end if;
end $$;
grant execute on function public.pet_answer_like(bigint, boolean) to authenticated;

-- sorğu sahibi üçün 'mine' (öz sorğusunu bəyənə bilməsin)
create or replace function public.poll_social(p_poll bigint, p_full boolean default false) returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return null; end if;
  insert into poll_views(poll_id, user_id) values (p_poll, auth.uid()) on conflict do nothing;
  return json_build_object(
    'views', (select count(*) from poll_views where poll_id = p_poll),
    'likes', (select count(*) from poll_likes where poll_id = p_poll),
    'mine', exists (select 1 from polls where id = p_poll and created_by = auth.uid()),
    'liked', exists (select 1 from poll_likes where poll_id = p_poll and user_id = auth.uid()),
    'comments_count', (select count(*) from poll_comments where poll_id = p_poll),
    'comments', case when p_full then coalesce((select json_agg(json_build_object('id', c.id, 'body', c.body, 'at', c.created_at,
                    'user', public.pet_owner_json(c.user_id), 'mine', c.user_id = auth.uid()) order by c.created_at)
                    from poll_comments c where c.poll_id = p_poll), '[]'::json) end);
end $$;
grant execute on function public.poll_social(bigint, boolean) to authenticated;
