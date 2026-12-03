-- v1.8: Əmlak elanlarına nəzarət — admin açıb-bağlayır; əmlakçı partnyorlar (limitli); satıldı/kirayə verildi; yeni elan bildirişi
insert into app_settings(key, value) values ('estate', '{"resident_post":false,"agents":false,"default_limit":5,"agent_days":30}')
  on conflict (key) do nothing;

alter table listings add column if not exists closed_reason text;
alter table listings add column if not exists closed_at timestamptz;
alter table listings add column if not exists by_agent boolean not null default false;

create table if not exists estate_agents (
  user_id uuid primary key references profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'off', 'rejected')),
  max_active int not null default 5 check (max_active between 0 and 500),
  company text,
  note text,
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
alter table estate_agents enable row level security;
drop policy if exists estate_agents_read on estate_agents;
create policy estate_agents_read on estate_agents for select using (user_id = auth.uid() or public.is_admin());
grant select on estate_agents to authenticated;

create or replace function public.estate_cfg() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value::jsonb from app_settings where key = 'estate'), '{}'::jsonb);
$$;

-- tətbiq üçün: kim əmlak elanı verə bilər, mənim əmlakçı vəziyyətim
create or replace function public.estate_settings() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'resident_post', coalesce((public.estate_cfg() ->> 'resident_post')::boolean, false),
    'agents', coalesce((public.estate_cfg() ->> 'agents')::boolean, false),
    'default_limit', coalesce((public.estate_cfg() ->> 'default_limit')::int, 5),
    'me', (select json_build_object('status', a.status, 'max', a.max_active, 'company', a.company,
                                    'used', (select count(*) from listings l where l.owner_id = a.user_id and l.kind = 'estate' and l.status in ('active', 'pending')))
             from estate_agents a where a.user_id = auth.uid()));
$$;
grant execute on function public.estate_settings() to authenticated;

-- əmlak elanı qaydası (listing_guard-dan SONRA işləyir: adı "listing_zz_")
create or replace function public.listing_estate_rule() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg jsonb := public.estate_cfg(); a estate_agents; v_used int;
begin
  if public.is_admin() or public.is_sys() or new.kind <> 'estate' then return new; end if;
  if tg_op = 'UPDATE' and old.kind = 'estate' then return new; end if; -- öz köhnə elanını redaktə edə bilər
  select * into a from estate_agents where user_id = auth.uid();
  if coalesce((cfg ->> 'agents')::boolean, false) and a.status = 'active' then
    select count(*) into v_used from listings where owner_id = auth.uid() and kind = 'estate' and status in ('active', 'pending')
       and id is distinct from new.id;
    if v_used >= a.max_active then
      raise exception 'Əmlakçı limitiniz dolub (% elan). Köhnə elanı bağlayın və ya adminə yazın.', a.max_active;
    end if;
    new.by_agent := true;
    new.status := 'active'; -- partnyor əmlakçının elanı dərhal görünür
    new.approved_at := now();
    new.expires_at := now() + make_interval(days => coalesce((cfg ->> 'agent_days')::int, 30));
    return new;
  end if;
  if coalesce((cfg ->> 'resident_post')::boolean, false) then return new; end if;
  raise exception 'Əmlak elanlarını hazırda yalnız admin yerləşdirir';
end $$;
drop trigger if exists listing_zz_estate on listings;
create trigger listing_zz_estate before insert or update of kind on listings for each row execute function public.listing_estate_rule();

-- yeni elan aktiv olanda hamıya bildiriş ("Əmlak və avto" kateqoriyası — profildə söndürmək olar)
create or replace function public.listing_announce() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t text; v_head text; v_body text;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return null; end if;
  if tg_op = 'UPDATE' and old.status not in ('pending') then return null; end if;
  v_head := case
    when new.kind = 'estate' and new.deal = 'sale' then '🏠 Yeni mənzil satışda'
    when new.kind = 'estate' and new.deal in ('rent', 'daily') then '🔑 Yeni kirayə elanı'
    when new.kind = 'estate' and new.deal = 'buy' then '🔎 Ev axtaran var'
    when new.kind = 'auto' then '🚗 Yeni avtomobil elanı'
    else '🧩 Yeni avto aksesuar elanı' end;
  v_t := coalesce(nullif(new.title, ''), concat_ws(' ', case when new.rooms is not null then new.rooms || ' otaqlı' end, new.property_type, new.brand, new.model));
  v_body := concat_ws(' · ', nullif(v_t, ''), case when new.price is not null then trim(to_char(new.price, 'FM999G999G990')) || ' ' || coalesce(new.currency, 'AZN') end);
  perform public.notify_users(
    array(select id from profiles where status = 'active' and id is distinct from new.owner_id),
    v_head, coalesce(nullif(v_body, ''), 'Elanlar bölməsinə baxın'),
    jsonb_build_object('screen', 'listing', 'id', new.id, 'cat', 'estate'));
  return null;
exception when others then raise warning 'listing_announce: %', sqlerrm; return null;
end $$;
drop trigger if exists listing_announce on listings;
create trigger listing_announce after insert or update of status on listings for each row execute function public.listing_announce();

-- sahib və ya admin: satıldı / kirayə verildi / aktual deyil → siyahıdan çıxır
create or replace function public.listing_close(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare l listings;
begin
  select * into l from listings where id = p_id;
  if l.id is null then raise exception 'Elan tapılmadı'; end if;
  if l.owner_id is distinct from auth.uid() and not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  if p_reason not in ('sold', 'rented', 'other') then raise exception 'Səbəb yanlışdır'; end if;
  perform public.sys_on();
  update listings set status = 'closed', closed_reason = p_reason, closed_at = now() where id = p_id;
end $$;
grant execute on function public.listing_close(bigint, text) to authenticated;

-- əmlakçı olmaq istəyi
create or replace function public.agent_apply(p_company text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((public.estate_cfg() ->> 'agents')::boolean, false) then raise exception 'Bu bölmə hazırda bağlıdır'; end if;
  insert into estate_agents(user_id, status, company, note, max_active)
    values (auth.uid(), 'pending', nullif(trim(p_company), ''), nullif(trim(coalesce(p_note, '')), ''), coalesce((public.estate_cfg() ->> 'default_limit')::int, 5))
  on conflict (user_id) do update set status = case when estate_agents.status = 'active' then 'active' else 'pending' end,
    company = excluded.company, note = excluded.note;
  perform public.notify_admins('🏢 Yeni əmlakçı müraciəti', coalesce(nullif(trim(p_company), ''), 'Sakin'), jsonb_build_object('screen', 'admin_estate'));
end $$;
grant execute on function public.agent_apply(text, text) to authenticated;

-- admin: parametrlər və əmlakçılar
create or replace function public.admin_estate() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'cfg', public.estate_cfg(),
    'agents', (select coalesce(json_agg(json_build_object('user_id', a.user_id, 'status', a.status, 'max', a.max_active, 'company', a.company, 'note', a.note,
                 'name', p.full_name, 'phone', p.phone, 'at', a.created_at,
                 'used', (select count(*) from listings l where l.owner_id = a.user_id and l.kind = 'estate' and l.status in ('active', 'pending')))
               order by (a.status = 'pending') desc, a.created_at desc), '[]'::json)
               from estate_agents a join profiles p on p.id = a.user_id))
  where public.is_admin();
$$;
create or replace function public.admin_estate_set(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  insert into app_settings(key, value) values ('estate', (public.estate_cfg() || p)::text)
    on conflict (key) do update set value = excluded.value;
  perform public.log_admin('estate_settings', null, p);
end $$;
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
    insert into estate_agents(user_id, status, max_active, company, approved_at)
      values (v_user, 'active', coalesce(p_limit, (public.estate_cfg() ->> 'default_limit')::int, 5), nullif(trim(coalesce(p_company, '')), ''), now())
    on conflict (user_id) do update set status = 'active', approved_at = now(),
      max_active = coalesce(p_limit, estate_agents.max_active), company = coalesce(nullif(trim(coalesce(p_company, '')), ''), estate_agents.company);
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
grant execute on function public.admin_estate(), public.admin_estate_set(jsonb), public.admin_agent(uuid, text, int, text, text) to authenticated;
