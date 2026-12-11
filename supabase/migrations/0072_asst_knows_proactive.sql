-- 0072: asistan səni tanıyır (real iş tarixçəsi) və özü xəbər verir (peyvənd, tədbir, binada problem)

-- ═══ 1. Səni tanıyır: kimlə işləmisən, kimə zəng etmisən, haradan sifariş vermisən ═══
create or replace function public.asst_me() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'pros', coalesce((select json_agg(x order by x.at desc) from (
      select distinct on (z.pro) z.pro::text id, coalesce(pf.full_name, 'Usta') name, coalesce(p.title, '') title,
             coalesce((select string_agg(sc.name, ' ') from pro_categories pc join service_categories sc on sc.id = pc.category_id where pc.user_id = z.pro), '') cats,
             z.at, z.how
        from (
          select o.pro_id pro, coalesce(r.updated_at, r.created_at) at, 'hired' how
            from service_requests r join service_offers o on o.id = r.chosen_offer
           where r.customer_id = auth.uid() and r.chosen_offer is not null
          union all
          select c.pro_id, c.created_at, 'called' from pro_calls c where c.caller = auth.uid()
        ) z
        join pros p on p.user_id = z.pro join profiles pf on pf.id = z.pro
       order by z.pro, (z.how = 'hired') desc, z.at desc
      ) x limit 8), '[]'::json),
    'places', coalesce((select json_agg(y order by y.at desc) from (
      select o.place_id::text id, pl.name, max(o.created_at) at from orders o join places pl on pl.id = o.place_id
       where o.customer_id = auth.uid() group by o.place_id, pl.name order by max(o.created_at) desc limit 5) y), '[]'::json));
$$;
grant execute on function public.asst_me() to authenticated;

-- ═══ 2. Asistan özü yazır ═══
create table if not exists asst_inbox (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null,             -- vax | event | incident
  key text not null,              -- təkrar göndərilməsin
  body text not null,
  route text,
  pushed boolean not null default false,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, key)
);
alter table asst_inbox enable row level security;
drop policy if exists asst_inbox_own on asst_inbox;
create policy asst_inbox_own on asst_inbox for select using (user_id = auth.uid());
create index if not exists asst_inbox_user on asst_inbox(user_id, created_at desc);

-- asistan ekranı açılanda: görülməmiş xəbərlər (son 3 gün) — və görüldü
create or replace function public.asst_inbox_take() returns json
language plpgsql security definer set search_path = public as $$
declare v json;
begin
  select coalesce(json_agg(json_build_object('kind', kind, 'body', body, 'route', route) order by created_at), '[]'::json) into v
    from asst_inbox where user_id = auth.uid() and seen_at is null and created_at > now() - interval '3 days';
  update asst_inbox set seen_at = now() where user_id = auth.uid() and seen_at is null;
  return v;
end $$;
grant execute on function public.asst_inbox_take() to authenticated;

-- hər 30 dəqiqədən bir: yalnız real məlumat
create or replace function public.asst_proactive_tick() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0; v_today date := (now() at time zone 'Asia/Baku')::date; v_h int := extract(hour from now() at time zone 'Asia/Baku');
begin
  -- a) ev heyvanının illik peyvəndi: 7 gün qalmış və həmin gün (səhər 10-da) — push ilə
  if v_h = 10 then
    for r in
      select p.owner_id, p.id, p.name, (p.vaccine_at + interval '1 year')::date due, ((p.vaccine_at + interval '1 year')::date - v_today) left_d,
             coalesce(nullif(pr.asst_name, ''), 'MİDA Asistan') aname
        from pets p join profiles pr on pr.id = p.owner_id
       where p.vaccine_at is not null and not coalesce(pr.asst_off, false)
         and ((p.vaccine_at + interval '1 year')::date - v_today) in (7, 0)
    loop
      insert into asst_inbox(user_id, kind, key, body, route, pushed)
      values (r.owner_id, 'vax', 'vax:' || r.id || ':' || r.due || ':' || r.left_d,
              case when r.left_d = 0 then r.name || ' üçün illik peyvənd vaxtı bu gündür.' else r.name || ' üçün illik peyvəndə 7 gün qalıb (' || to_char(r.due, 'DD.MM') || ').' end,
              '/pets/' || r.id, true)
      on conflict (user_id, key) do nothing;
      if found then
        perform public.notify_users(array[r.owner_id], r.aname,
          case when r.left_d = 0 then r.name || ' üçün illik peyvənd vaxtı bu gündür.' else r.name || ' üçün illik peyvəndə 7 gün qalıb.' end,
          jsonb_build_object('screen', 'pet', 'id', r.id, 'cat', 'pets'));
        v_n := v_n + 1;
      end if;
    end loop;
  end if;

  -- b) gedəcəyin tədbir 2 saat içində — yalnız asistanın içində (tədbir xatırlatması onsuz da gəlir)
  insert into asst_inbox(user_id, kind, key, body, route)
  select s.user_id, 'event', 'ev:' || e.id, 'Bu gün ' || to_char(e.starts_at at time zone 'Asia/Baku', 'HH24:MI') || '-də «' || e.title || '» var. Unutma!', '/events/' || e.id
    from event_rsvps s join events e on e.id = s.event_id join profiles pr on pr.id = s.user_id
   where s.status = 'going' and e.status = 'published' and e.starts_at between now() and now() + interval '2 hours'
     and not coalesce(pr.asst_off, false)
  on conflict (user_id, key) do nothing;

  -- c) binanda yeni problem — yalnız asistanın içində (problem bildirişi onsuz da gəlir)
  insert into asst_inbox(user_id, kind, key, body, route)
  select pr.id, 'incident', 'inc:' || i.id,
         'Binanda problem var: ' || coalesce(nullif(trim(i.title), ''), i.kind) || '. Yeniləmə olanda xəbər verəcəm.', '/problems/' || i.id
    from incidents i join profiles pr on pr.building_id = i.building_id
   where i.status = 'active' and i.archived_at is null and i.created_at > now() - interval '40 minutes'
     and not coalesce(pr.asst_off, false)
  on conflict (user_id, key) do nothing;

  delete from asst_inbox where created_at < now() - interval '30 days';
  return v_n;
end $$;
revoke execute on function public.asst_proactive_tick() from public, anon, authenticated;
do $$ begin
  perform cron.schedule('mida_asst_proactive', '*/30 * * * *', 'select public.asst_proactive_tick()');
exception when others then raise notice 'cron.schedule alınmadı: %', sqlerrm;
end $$;

-- ═══ 3. Ana səhifə balonu: peyvənd xəbəri də ═══
create or replace function public.asst_home() returns json
language plpgsql stable security definer set search_path = public as $$
declare me profiles; v_items json; v_status json; v_now timestamp := now() at time zone 'Asia/Baku';
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then return null; end if;
  select json_object_agg(k, coalesce(s, 'ok')) into v_status from (
    select k.k, (select case when bool_or(i.status = 'active' and not coalesce(i.weak, false)) then 'down'
                             when bool_or(i.status = 'active') then 'weak' when count(*) > 0 then 'signal' end
                   from incidents i
                  where i.kind = k.k and i.status in ('active', 'pending') and i.archived_at is null
                    and (i.building_id = me.building_id or (i.scope = 'area' and i.area_id = me.area_id)
                         or (i.scope = 'global' and (i.complex_id is null or i.complex_id = me.complex_id)))) s
      from (values ('su'), ('isiq'), ('qaz'), ('internet')) k(k)) z;
  select coalesce(json_agg(x order by x.pri), '[]'::json) into v_items from (
    -- 1) binada problem
    (select 1 pri, 'alert' mood, '⚠️' e,
            'Binada ' || string_agg(distinct case i.kind when 'su' then 'su' when 'isiq' then 'işıq' when 'qaz' then 'qaz' when 'internet' then 'internet'
                                                          when 'lift' then 'lift' when 'istilik' then 'istilik' else 'problem' end, ', ') || ' problemi var' t,
            '/problems' to_
       from incidents i where i.status = 'active' and i.archived_at is null
        and (i.building_id = me.building_id or (i.scope = 'area' and i.area_id = me.area_id) or (i.scope = 'global' and (i.complex_id is null or i.complex_id = me.complex_id)))
     having count(*) > 0)
    union all
    -- 2) bu günün növbəti xatırlatması
    (select 2, 'happy', coalesce(r.emoji, '⏰'), lpad(r.h::text, 2, '0') || ':' || lpad(r.m::text, 2, '0') || ' — ' || r.title, '/reminders'
       from reminders r
      where r.user_id = me.id and r.on and r.pet_id is null
        and (r.once_on = v_now::date or (r.once_on is null and (r.days is null or cardinality(r.days) = 0 or extract(isodow from v_now)::int = any(r.days))))
        and (r.h * 60 + r.m) > (extract(hour from v_now) * 60 + extract(minute from v_now))
      order by r.h, r.m limit 1)
    union all
    -- 3) bu gün tədbir
    (select 3, 'happy', '🎉', 'Bu gün: ' || e.title, '/events/' || e.id
       from events e where e.status = 'published' and (e.complex_id is null or e.complex_id = me.complex_id)
        and (e.starts_at at time zone 'Asia/Baku')::date = v_now::date and e.starts_at > now() - interval '2 hours'
      order by e.starts_at limit 1)
    union all
    -- 3b) asistanın özü yazdığı vacib xəbər (məs. heyvanın peyvənd vaxtı)
    (select 2, 'alert', '🐾', x.body, coalesce(x.route, '/ai')
       from asst_inbox x where x.user_id = me.id and x.kind = 'vax' and x.created_at > now() - interval '7 days'
      order by x.created_at desc limit 1)
    union all
    -- 4) oxunmamış bildirişlər
    (select 4, 'surprise', '🔔', count(*) || ' oxunmamış bildiriş', '/notifications'
       from notifications n where n.user_id = me.id and n.read_at is null and n.created_at > now() - interval '7 days'
     having count(*) > 0)
    union all
    -- 5) son 24 saatın elanları
    (select 5, 'happy', '📢', count(*) || ' yeni elan', '/elanlar'
       from announcements a where a.created_at > now() - interval '24 hours' and (a.complex_id is null or a.complex_id = me.complex_id)
     having count(*) > 0)
  ) x;
  return json_build_object('status', v_status, 'items', v_items);
end $$;
