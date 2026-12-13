-- 0082: Xidmətlər — usta üçün push düymələri və «İş» kanalı, «Bu gün boşam», cavabsız sorğunun binaya ötürülməsi,
--       WhatsApp ehtiyatı, qiymət şablonları, cavab sürəti, rəy xatırlatması.
-- Yalnız yeni sütunlar / cədvəl / funksiyalar. Mövcud sətirlər dəyişmir (yeni sütunlar boş/false başlayır).

-- ===================== sütunlar =====================
-- push tokeni: bu telefonda Android «İş» kanalı yaradılıbmı (yoxdursa channelId='job' göndərmək bildirişi itirər)
alter table public.push_tokens add column if not exists job_ch boolean not null default false;
-- usta: «Bu gün boşam» (Bakı tarixi; ertəsi gün öz-özünə keçir) və cavabsız sorğuda nömrəmi WhatsApp üçün göstər
alter table public.pros add column if not exists free_on date;
alter table public.pros add column if not exists wa_ok boolean not null default false;
-- sorğu: 24 saat cavabsız qalanda binaya ötürülmə və rəy xatırlatması (təkrar olmasın)
alter table public.service_requests add column if not exists bq_fwd_at timestamptz;
alter table public.service_requests add column if not exists bq_question_id bigint;
alter table public.service_requests add column if not exists review_nudged_at timestamptz;

-- ===================== push: bu telefon «İş» kanalını bilir =====================
create or replace function public.push_token_caps(p_token text, p_job boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  update push_tokens set job_ch = coalesce(p_job, false) where token = p_token and user_id = auth.uid();
end $$;
revoke execute on function public.push_token_caps(text, boolean) from public, anon;
grant execute on function public.push_token_caps(text, boolean) to authenticated;

-- push_notification: data.act='job' olan bildirişə categoryId='job' (düymələr) və kanalı olan Android telefona channelId='job'.
-- Funksiyanın qalanına toxunulmur — yalnız iki kiçik əvəzləmə. Mətn tapılmasa (başqa miqrasiya dəyişibsə), xəbərdarlıq verib keçir.
do $$
declare d text; n text; a text; b text;
begin
  d := pg_get_functiondef('public.push_notification'::regproc);
  if position('''job''' in d) > 0 then return; end if;
  a := $x$'channelId', case when v_silent then 'silent' else 'default' end$x$;
  b := $x$when new.data->>'act' = 'rem' then jsonb_build_object('categoryId', 'rem')$x$;
  if position(a in d) = 0 or position(b in d) = 0 then
    raise warning '0082: push_notification gözlənilən mətndə deyil — iş düymələri/kanalı qoşulmadı';
    return;
  end if;
  n := replace(d, a, $x$'channelId', case when v_silent then 'silent' when new.data->>'act' = 'job' and push_tokens.job_ch then 'job' else 'default' end$x$);
  n := replace(n, b, b || $x$ when new.data->>'act' = 'job' then jsonb_build_object('categoryId', 'job')$x$);
  execute n;
end $$;

-- ===================== sorğu bildirişləri: ustaya gedənlərə act='job' =====================
create or replace function public.request_service(p_category integer, p_title text, p_details text, p_photos text[], p_slot timestamp with time zone, p_duration integer, p_budget numeric, p_budget_text text, p_address text, p_lat double precision, p_lng double precision, p_target uuid)
 returns bigint
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare me profiles; v_id bigint; v_cat text; v_pros uuid[]; t pros;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.status <> 'active' then raise exception 'Giriş edin'; end if;
  if trim(coalesce(p_title, '')) = '' then raise exception 'Nə lazım olduğunu yazın'; end if;
  select name into v_cat from service_categories where id = p_category and is_active;
  if v_cat is null then raise exception 'Xidmət növünü seçin'; end if;
  if p_slot is not null and p_slot < now() - interval '5 minutes' then raise exception 'Keçmiş vaxt seçmək olmaz'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 6 then raise exception 'Ən çoxu 6 şəkil'; end if;

  if p_target is not null then
    if p_target = me.id then raise exception 'Özünüzə sorğu göndərə bilməzsiniz'; end if;
    select * into t from pros where user_id = p_target;
    if t.user_id is null or t.status <> 'approved' then raise exception 'Bu xidmət göstərən hazırda sorğu qəbul etmir'; end if;
    if exists (select 1 from user_blocks where (blocker = p_target and blocked = me.id) or (blocker = me.id and blocked = p_target)) then
      raise exception 'Bu istifadəçi ilə əlaqə mümkün deyil';
    end if;
    if public.pro_avail_of(t.avail, t.pause_until, t.auto_resume) = 'off' then
      raise exception 'Xidmət göstərən hazırda işləmir. Ümumi sorğu göndərin və ya sonra yoxlayın.';
    end if;
    if not exists (select 1 from pro_categories where user_id = p_target and category_id = p_category and is_active) then
      raise exception 'Bu xidmət göstərən seçdiyiniz xidməti hazırda göstərmir';
    end if;
    if p_slot is not null then perform public.check_slot(p_target, p_slot, coalesce(p_duration, t.slot_min)); end if;
  end if;

  insert into service_requests(customer_id, category_id, title, details, photo_url, photos, when_text, budget, budget_azn,
                               area_id, building_id, target_pro, slot_at, duration_min, address, lat, lng)
  values (me.id, p_category, trim(p_title), nullif(trim(p_details), ''), (coalesce(p_photos, '{}'))[1], coalesce(p_photos, '{}'),
          case when p_slot is not null then public.fmt_slot(p_slot) end,
          coalesce(nullif(trim(p_budget_text), ''), case when p_budget is not null then trim(to_char(p_budget, 'FM999990.##')) || ' AZN' end),
          p_budget, me.area_id, me.building_id, p_target, p_slot, p_duration, nullif(trim(p_address), ''), p_lat, p_lng)
  returning id into v_id;

  if p_target is not null then
    perform public.notify_users(array[p_target], 'Sizə fərdi sorğu 📩',
      me.full_name || ': ' || trim(p_title) || coalesce(' · ' || public.fmt_slot(p_slot), ''),
      jsonb_build_object('screen', 'request', 'id', v_id, 'cat', 'service', 'act', 'job'));
    perform public.chat_system(me.id, p_target, '📩 Xidmət sorğusu: ' || trim(p_title), v_id);
  else
    v_pros := array(select distinct p.user_id from pros p join pro_categories pc on pc.user_id = p.user_id
                     where p.status = 'approved' and pc.category_id = any(public.related_cats(p_category)) and pc.is_active
                       and p.user_id <> me.id
                       and public.pro_avail_of(p.avail, p.pause_until, p.auto_resume) <> 'off'
                       and not (public.pro_avail_of(p.avail, p.pause_until, p.auto_resume) = 'paused')
                       and not exists (select 1 from user_blocks b where (b.blocker = p.user_id and b.blocked = me.id) or (b.blocker = me.id and b.blocked = p.user_id)));
    if coalesce(array_length(v_pros, 1), 0) = 0 then
      perform public.notify_users(array(select id from profiles where role in ('admin', 'superadmin')), '🔎 Ustası olmayan sorğu: ' || v_cat,
        trim(p_title) || ' — bu növdə aktiv usta yoxdur', jsonb_build_object('screen', 'request', 'id', v_id));
    end if;
    perform public.notify_users(v_pros, v_cat || ' axtarılır 🔔', trim(p_title) || coalesce(' · ' || public.fmt_slot(p_slot), ''),
                                jsonb_build_object('screen', 'request', 'id', v_id, 'act', 'job'));
  end if;
  return v_id;
end $function$;

create or replace function public.open_to_all(p_request bigint)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare r service_requests; v_cat text; v_pros uuid[];
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or r.customer_id <> auth.uid() then raise exception 'İcazə yoxdur'; end if;
  if r.status <> 'open' then raise exception 'Sorğu artıq açıq deyil'; end if;
  if r.target_pro is null then return; end if;
  perform public.sys_on();
  update service_offers set status = 'withdrawn' where request_id = r.id and pro_id = r.target_pro and status = 'sent';
  update service_requests set target_pro = null, updated_at = now() where id = r.id;
  select name into v_cat from service_categories where id = r.category_id;
  v_pros := array(select distinct p.user_id from pros p join pro_categories pc on pc.user_id = p.user_id
                   where p.status = 'approved' and pc.category_id = any(public.related_cats(r.category_id)) and pc.is_active and p.user_id <> r.customer_id
                     and public.pro_avail_of(p.avail, p.pause_until, p.auto_resume) not in ('off','paused'));
  perform public.notify_users(v_pros, v_cat || ' axtarılır 🔔', r.title, jsonb_build_object('screen', 'request', 'id', r.id, 'act', 'job'));
end $function$;

-- ===================== «Bu gün boşam» / WhatsApp razılığı =====================
create or replace function public.pro_free_today(p_on boolean)
returns date language plpgsql security definer set search_path = public as $$
declare t pros; v_day date := (now() at time zone 'Asia/Baku')::date;
begin
  select * into t from pros where user_id = auth.uid();
  if t.user_id is null or t.status <> 'approved' then raise exception 'Xidmət profiliniz aktiv deyil'; end if;
  -- boşamsa, «İşləmir / Fasilə / Məşğul» rejimi mənasızdır — aktivə keçir
  if p_on and public.pro_avail_of(t.avail, t.pause_until, t.auto_resume) in ('off', 'paused', 'busy') then
    perform public.set_availability('active', null, true);
  end if;
  update pros set free_on = case when p_on then v_day end, updated_at = now() where user_id = auth.uid();
  return case when p_on then v_day end;
end $$;
revoke execute on function public.pro_free_today(boolean) from public, anon;
grant execute on function public.pro_free_today(boolean) to authenticated;

create or replace function public.pro_set_wa_ok(p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update pros set wa_ok = coalesce(p_on, false), updated_at = now() where user_id = auth.uid() and status in ('approved', 'pending');
  if not found then raise exception 'Xidmət profiliniz aktiv deyil'; end if;
end $$;
revoke execute on function public.pro_set_wa_ok(boolean) from public, anon;
grant execute on function public.pro_set_wa_ok(boolean) to authenticated;

-- 30 dəqiqədə təklif gəlməyibsə: nömrəsini paylaşmağa razı olan ustalar (yalnız sorğunun sahibinə)
create or replace function public.request_wa_pros(p_request bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r service_requests;
begin
  select * into r from service_requests where id = p_request;
  if r.id is null or r.customer_id <> auth.uid() then return '[]'::jsonb; end if;
  if r.status <> 'open' or r.created_at > now() - interval '30 minutes' then return '[]'::jsonb; end if;
  if exists (select 1 from service_offers where request_id = r.id and status in ('sent', 'accepted')) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.user_id, 'name', x.full_name, 'phone', x.phone, 'free', x.free) order by x.free desc, x.rating desc)
      from (select distinct on (p.user_id) p.user_id, pr.full_name, pr.phone, coalesce(p.free_on = (now() at time zone 'Asia/Baku')::date, false) as free,
                   coalesce(p.rating_avg, 0) as rating
              from pros p
              join profiles pr on pr.id = p.user_id and pr.status = 'active'
              join pro_categories pc on pc.user_id = p.user_id and pc.is_active and pc.category_id = any(public.related_cats(r.category_id))
             where p.status = 'approved' and p.wa_ok and coalesce(pr.phone, '') <> '' and p.user_id <> r.customer_id
               and public.pro_avail_of(p.avail, p.pause_until, p.auto_resume) not in ('off', 'paused')
               and (r.target_pro is null or p.user_id = r.target_pro)
               and not exists (select 1 from service_offers o where o.request_id = r.id and o.pro_id = p.user_id and o.status = 'declined')
               and not exists (select 1 from user_blocks b where (b.blocker = p.user_id and b.blocked = r.customer_id) or (b.blocker = r.customer_id and b.blocked = p.user_id))
             limit 5) x), '[]'::jsonb);
end $$;
revoke execute on function public.request_wa_pros(bigint) from public, anon;
grant execute on function public.request_wa_pros(bigint) to authenticated;

-- ===================== cavab sürəti =====================
-- son 180 gündə sorğu yarananla ustanın ilk cavabı (təklif və ya imtina) arasındakı median dəqiqə; ən azı 3 cavab
create or replace function public.pro_reply_minutes(p_pros uuid[])
returns table(user_id uuid, minutes int, n int) language sql stable security definer set search_path = public as $$
  select o.pro_id, round(percentile_cont(0.5) within group (order by extract(epoch from (o.created_at - r.created_at)) / 60))::int, count(*)::int
    from service_offers o join service_requests r on r.id = o.request_id
   where o.pro_id = any(p_pros) and o.created_at >= r.created_at and o.created_at > now() - interval '180 days'
   group by o.pro_id
  having count(*) >= 3;
$$;
revoke execute on function public.pro_reply_minutes(uuid[]) from public, anon;
grant execute on function public.pro_reply_minutes(uuid[]) to authenticated;

-- ===================== qiymət şablonları (konfiq) =====================
create table if not exists public.service_price_templates (
  id serial primary key,
  category_id int not null references public.service_categories(id) on delete cascade,
  title text not null,
  price numeric,
  price_from boolean not null default false,
  unit text,
  sort_order int not null default 0
);
create index if not exists spt_cat_idx on public.service_price_templates(category_id, sort_order);
alter table public.service_price_templates enable row level security;
drop policy if exists spt_read on public.service_price_templates;
create policy spt_read on public.service_price_templates for select to authenticated using (true);
drop policy if exists spt_admin on public.service_price_templates;
create policy spt_admin on public.service_price_templates for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.service_price_templates from anon;
grant select on public.service_price_templates to authenticated;
grant insert, update, delete on public.service_price_templates to authenticated;
grant usage, select on sequence public.service_price_templates_id_seq to authenticated;

-- nümunə qiymətlər — yalnız cədvəl boşdursa; ustası olan növlər üçün (admin sonra dəyişə bilər)
insert into public.service_price_templates(category_id, title, price, price_from, unit, sort_order)
select c.id, v.title, v.price, v.pf, v.unit, v.ord
  from (values
    ('Repetitor', 'Fərdi dərs', 20, false, '1 saat', 1), ('Repetitor', 'Qrup dərsi', 12, false, '1 saat', 2), ('Repetitor', 'Aylıq paket (8 dərs)', 140, false, null, 3),
    ('Repetitor: riyaziyyat', 'Riyaziyyat dərsi', 20, false, '1 saat', 1), ('Repetitor: riyaziyyat', 'İmtahana hazırlıq', 25, false, '1 saat', 2), ('Repetitor: riyaziyyat', 'Aylıq paket (8 dərs)', 150, false, null, 3),
    ('Repetitor: ibtidai sinif', 'Dərs hazırlığı', 15, false, '1 saat', 1), ('Repetitor: ibtidai sinif', 'Aylıq paket (12 dərs)', 150, false, null, 2),
    ('Repetitor: xarici dil', 'İngilis dili dərsi', 20, false, '1 saat', 1), ('Repetitor: xarici dil', 'Danışıq praktikası', 15, false, '1 saat', 2),
    ('Abituriyent hazırlığı', 'Fənn üzrə dərs', 25, false, '1 saat', 1), ('Abituriyent hazırlığı', 'Aylıq paket (8 dərs)', 180, false, null, 2),
    ('Proqramlaşdırma dərsləri', 'Proqramlaşdırma dərsi', 25, false, '1 saat', 1),
    ('Rəsm və dizayn dərsləri', 'Rəsm dərsi', 15, false, '1 saat', 1),
    ('Aşpaz və ev yeməkləri', 'Ev yeməyi', 6, true, '1 porsiya', 1), ('Aşpaz və ev yeməkləri', 'Dolma', 25, true, '1 kq', 2), ('Aşpaz və ev yeməkləri', 'Qonaqlıq süfrəsi', 150, true, null, 3),
    ('Kondisioner ustası', 'Kondisioner təmizliyi', 30, true, null, 1), ('Kondisioner ustası', 'Kondisioner quraşdırma', 80, true, null, 2), ('Kondisioner ustası', 'Freon doldurma', 50, true, null, 3),
    ('Kombi və qızdırıcı ustası', 'Kombi servisi (təmizlik)', 40, false, null, 1), ('Kombi və qızdırıcı ustası', 'Kombi təmiri', 30, true, null, 2), ('Kombi və qızdırıcı ustası', 'Radiator quraşdırma', 40, true, null, 3),
    ('Paltaryuyan ustası', 'Baxış və diaqnostika', 10, false, null, 1), ('Paltaryuyan ustası', 'Paltaryuyan təmiri', 30, true, null, 2), ('Paltaryuyan ustası', 'Nasos dəyişmə', 40, true, null, 3),
    ('Məişət texnikası', 'Baxış və diaqnostika', 10, false, null, 1), ('Məişət texnikası', 'Soyuducu təmiri', 40, true, null, 2),
    ('Santexnik', 'Kran dəyişmə', 15, true, null, 1), ('Santexnik', 'Unitaz təmiri', 20, true, null, 2), ('Santexnik', 'Tıxanmanın açılması', 20, true, null, 3),
    ('Manikür və pedikür', 'Manikür', 15, false, null, 1), ('Manikür və pedikür', 'Pedikür', 25, false, null, 2), ('Manikür və pedikür', 'Gel lak', 20, false, null, 3),
    ('Bərbər', 'Saç kəsimi', 10, false, null, 1), ('Bərbər', 'Saqqal düzəltmə', 5, false, null, 2), ('Bərbər', 'Uşaq saç kəsimi', 7, false, null, 3),
    ('Gözəllik', 'Makiyaj', 40, true, null, 1), ('Gözəllik', 'Qaş düzəltmə', 8, false, null, 2),
    ('İçməli su', 'İçməli su (19 litr)', 3, false, 'balon', 1), ('İçməli su', 'Pompa', 5, false, null, 2),
    ('Telefon təmiri', 'Ekran dəyişmə', 40, true, null, 1), ('Telefon təmiri', 'Batareya dəyişmə', 25, true, null, 2), ('Telefon təmiri', 'Diaqnostika', 5, false, null, 3),
    ('Kompüter və noutbuk təmiri', 'Windows yazılması', 20, false, null, 1), ('Kompüter və noutbuk təmiri', 'Noutbuk təmizliyi', 30, false, null, 2), ('Kompüter və noutbuk təmiri', 'Diaqnostika', 10, false, null, 3),
    ('Kompüter və telefon', 'Diaqnostika', 10, false, null, 1), ('Kompüter və telefon', 'Proqram yazılması', 20, false, null, 2),
    ('Fotoqraf və video', 'Fotosessiya', 80, false, '1 saat', 1), ('Fotoqraf və video', 'Toy çəkilişi', 300, true, null, 2),
    ('Tort və şirniyyat', 'Tort', 25, true, '1 kq', 1), ('Tort və şirniyyat', 'Şəkərbura', 20, false, '1 kq', 2),
    ('Tədbir təşkili və dekor', 'Ad günü dekoru', 100, true, null, 1), ('Tədbir təşkili və dekor', 'Şar dekoru', 50, true, null, 2)
  ) as v(cat, title, price, pf, unit, ord)
  join public.service_categories c on c.name = v.cat
 where not exists (select 1 from public.service_price_templates);

-- ===================== cron: cavabsız sorğu → «Binamdan soruş», rəy xatırlatması =====================
create or replace function public.services_tick()
returns json language plpgsql security definer set search_path = public as $$
declare x record; v_q bigint; v_cat text; v_who text; n_fwd int := 0; n_rev int := 0;
begin
  perform public.sys_on();
  -- 1) 24 saatda heç bir təklif gəlməyən ümumi sorğu: binanın «Binamdan soruş» bölməsinə sual kimi düşür, sakinə bildiriş.
  --    Yalnız 24–48 saatlıq sorğular (köhnələr toplu göndərilməsin).
  for x in select r.* from service_requests r
            where r.status = 'open' and r.target_pro is null and r.bq_fwd_at is null
              and r.created_at < now() - interval '24 hours' and r.created_at > now() - interval '48 hours'
              and not exists (select 1 from service_offers o where o.request_id = r.id and o.status in ('sent', 'accepted'))
            order by r.id limit 50
  loop
    begin
      v_q := null;
      select name into v_cat from service_categories where id = x.category_id;
      if x.building_id is not null then
        insert into building_questions(building_id, author_id, question)
        values (x.building_id, x.customer_id, left('🔧 ' || coalesce(v_cat, 'Usta') || ' lazımdır: ' || x.title || '. Tanıdığınız yaxşı usta var?', 200))
        returning id into v_q;
        v_who := coalesce(public.first_name_of(x.customer_id), 'Qonşunuz');
        perform public.notify_users(array(select id from profiles where id <> x.customer_id and status = 'active' and building_id = x.building_id),
          v_who || ' soruşur 🏢', left(coalesce(v_cat, 'Usta') || ' lazımdır: ' || x.title, 200), jsonb_build_object('screen', 'bq', 'id', v_q));
        perform public.notify_users(array[x.customer_id], 'Sorğunuz binaya göndərildi 🏢',
          '24 saatda təklif gəlmədi — «' || x.title || '» qonşularınızdan soruşuldu. Tanıdıqları ustanı yaza bilərlər.',
          jsonb_build_object('screen', 'bq', 'id', v_q));
      else
        perform public.notify_users(array[x.customer_id], 'Hələ təklif gəlməyib',
          '«' || x.title || '» üçün 24 saatda təklif gəlmədi. Telefon kitabçasına baxın və ya sorğunu yenidən yazın.',
          jsonb_build_object('screen', 'request', 'id', x.id));
      end if;
      update service_requests set bq_fwd_at = now(), bq_question_id = v_q where id = x.id;
      n_fwd := n_fwd + 1;
    exception when others then
      -- məs. başlıq telefon nömrəsinə oxşayır — sual yaranmır, amma təkrar cəhd olmasın
      update service_requests set bq_fwd_at = now() where id = x.id;
    end;
  end loop;

  -- 2) iş tamamlanandan 1 gün sonra rəy yazılmayıbsa — sakinə bir dəfə xatırlatma (1–2 gün aralığı)
  for x in select r.id, r.title, r.customer_id from service_requests r
            where r.status = 'done' and r.review_nudged_at is null
              and r.updated_at < now() - interval '1 day' and r.updated_at > now() - interval '2 days'
              and not exists (select 1 from service_reviews v where v.request_id = r.id)
            limit 100
  loop
    perform public.notify_users(array[x.customer_id], 'Xidmət necə idi? ⭐',
      'Bir dəqiqəlik rəy yazın: «' || x.title || '». Qonşularınız düzgün usta seçsin.',
      jsonb_build_object('screen', 'review', 'id', x.id));
    update service_requests set review_nudged_at = now() where id = x.id;
    n_rev := n_rev + 1;
  end loop;
  return json_build_object('forwarded', n_fwd, 'review_nudges', n_rev);
end $$;
revoke execute on function public.services_tick() from public, anon, authenticated;

select cron.schedule('mida_services_tick', '*/15 * * * *', 'select public.services_tick()');

notify pgrst, 'reload schema';
