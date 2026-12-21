-- Yeni icma modulları — vahid mühərrik (mod_items). Hər modul admin paneldən açılıb-bağlanır, əvvəlcə «yalnız admin».
--   appeal      İdarəçiliyə müraciət — yalnız müəllif və admin görür; status: new → in_progress → answered → closed
--   passport    Mənzilin texniki pasportu — yalnız sahibi görür (kombi, kondisioner, filtr; növbəti servis tarixi)
--   group_buy   Kollektiv alış — hamı görür, qoşulanlar sayılır; partnyor/admin endirim yaza bilər
--   lost_found  İtmiş və tapılmış əşyalar — hamı görür (data.kind = lost | found)
--   skills      Qonşuluq bacarıqları — «kömək edə bilərəm»: hamı görür
--   parcel      Bağlama — admin/idarəçilik sakin üçün yaradır, yalnız o sakin və admin görür; waiting → handed
--   guest       Qonaq dəvəti — müddətli giriş kodu; yalnız dəvət edən və admin (mühafizə) görür, kodla yoxlanır
--   booking     Ümumi sahələrin rezervi — vaxtlar hamıya görünür (adsız), üst-üstə düşmə yoxlanır; admin təsdiqləyir
-- Yeni köçən sakin bələdçisi və binanın aylıq hesabatı ayrıca funksiyalardır (aşağıda).

CREATE OR REPLACE FUNCTION public.module_keys()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select array['orders', 'delivery', 'voice', 'services', 'rides', 'community', 'ask', 'polls', 'discounts', 'bonus', 'assistant', 'map', 'phonebook', 'ann', 'events', 'pets', 'borrow', 'initiatives',
               'appeal', 'passport', 'group_buy', 'lost_found', 'skills', 'parcel', 'guest', 'booking', 'newcomer', 'month_report']::text[];
$function$;

update app_settings set value = (
  coalesce(nullif(trim(value), ''), '{}')::jsonb
  || (select coalesce(jsonb_object_agg(k, 'admin'), '{}'::jsonb) from unnest(array['appeal','passport','group_buy','lost_found','skills','parcel','guest','booking','newcomer','month_report']) k
       where not (coalesce(nullif(trim(value), ''), '{}')::jsonb ? k))
)::text where key = 'modules';

create table if not exists public.mod_items (
  id bigserial primary key,
  module text not null check (module in ('appeal','passport','group_buy','lost_found','skills','parcel','guest','booking')),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  target_id uuid references public.profiles(id) on delete cascade,   -- bağlama: kimin üçün
  title text not null check (length(trim(title)) between 2 and 140),
  body text check (length(body) <= 3000),
  photo_url text,
  data jsonb not null default '{}'::jsonb,
  status text not null default 'new',
  admin_note text,
  code text,                                                          -- qonaq kodu
  starts_at timestamptz, ends_at timestamptz,
  joined int not null default 0,
  area_id int, building_id int, complex_id int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mod_items_mod_idx on public.mod_items (module, created_at desc);
create index if not exists mod_items_author_idx on public.mod_items (author_id);
create index if not exists mod_items_target_idx on public.mod_items (target_id);
create unique index if not exists mod_items_code_idx on public.mod_items (code) where code is not null;

create table if not exists public.mod_joins (
  item_id bigint not null references public.mod_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  qty int not null default 1 check (qty between 1 and 100),
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);

-- kim görə bilər
create or replace function public.mod_visible(m public.mod_items) returns boolean
language sql stable security definer set search_path = public as $$
  select public.module_on(m.module) and (
    public.is_admin() or m.author_id = auth.uid() or m.target_id = auth.uid()
    or (m.module in ('group_buy', 'lost_found', 'skills') and m.status not in ('hidden', 'rejected'))
  );
$$;

alter table public.mod_items enable row level security;
alter table public.mod_joins enable row level security;
drop policy if exists mod_read on public.mod_items;
create policy mod_read on public.mod_items for select to authenticated using (public.mod_visible(mod_items));
drop policy if exists mod_ins on public.mod_items;
create policy mod_ins on public.mod_items for insert to authenticated with check (
  public.module_on(module) and author_id = auth.uid() and public.resident_ok(auth.uid())
  and (module <> 'parcel' or public.is_admin()));
drop policy if exists mod_upd on public.mod_items;
create policy mod_upd on public.mod_items for update to authenticated
  using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());
drop policy if exists mod_del on public.mod_items;
create policy mod_del on public.mod_items for delete to authenticated using (author_id = auth.uid() or public.is_admin());
drop policy if exists modj_read on public.mod_joins;
create policy modj_read on public.mod_joins for select to authenticated using (user_id = auth.uid() or public.is_admin()
  or exists (select 1 from mod_items i where i.id = item_id and i.author_id = auth.uid()));
grant select, insert, update, delete on public.mod_items to authenticated;
grant usage on sequence public.mod_items_id_seq to authenticated;
grant select on public.mod_joins to authenticated;

-- ilkin dəyərlər və qorunan sahələr
create or replace function public.mod_guard() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare p profiles;
begin
  if tg_op = 'INSERT' then
    select * into p from profiles where id = new.author_id;
    new.area_id := p.area_id; new.building_id := p.building_id; new.complex_id := p.complex_id;
    new.joined := 0; new.admin_note := null;
    new.status := case new.module
      when 'appeal' then 'new' when 'passport' then 'active' when 'group_buy' then 'open' when 'lost_found' then 'open'
      when 'skills' then 'active' when 'parcel' then 'waiting' when 'guest' then 'active'
      when 'booking' then case when public.is_admin() then 'approved' else 'requested' end end;
    if new.module = 'guest' then
      if new.starts_at is null then new.starts_at := now(); end if;
      if new.ends_at is null or new.ends_at > new.starts_at + interval '7 days' then new.ends_at := new.starts_at + interval '1 day'; end if;
      new.code := lpad((floor(random() * 1000000))::int::text, 6, '0');
      while exists (select 1 from mod_items where code = new.code) loop
        new.code := lpad((floor(random() * 1000000))::int::text, 6, '0');
      end loop;
    else
      new.code := null;
    end if;
    if new.module = 'booking' then
      if new.starts_at is null or new.ends_at is null or new.ends_at <= new.starts_at then raise exception 'Başlama və bitmə vaxtını seçin'; end if;
      if new.ends_at - new.starts_at > interval '12 hours' then raise exception 'Bir rezerv ən çox 12 saat ola bilər'; end if;
      if exists (select 1 from mod_items b where b.module = 'booking' and b.status in ('requested', 'approved')
                   and coalesce(b.data ->> 'space', '') = coalesce(new.data ->> 'space', '')
                   and tstzrange(b.starts_at, b.ends_at) && tstzrange(new.starts_at, new.ends_at)) then
        raise exception 'Bu vaxt artıq tutulub';
      end if;
    end if;
  elsif not public.is_admin() and not public.is_sys() then
    -- sakin: status, admin qeydi, kod, hədəf, say dəyişə bilməz (öz bağlamasını «götürdüm» istisna deyil — onu admin edir)
    new.module := old.module; new.author_id := old.author_id; new.target_id := old.target_id; new.code := old.code;
    new.admin_note := old.admin_note; new.joined := old.joined;
    new.area_id := old.area_id; new.building_id := old.building_id; new.complex_id := old.complex_id;
    -- müəllif öz elanını bağlaya / gizlədə bilər
    if new.status is distinct from old.status and not (
         (old.module in ('group_buy', 'lost_found') and new.status in ('closed', 'hidden', 'open'))
      or (old.module = 'skills' and new.status in ('active', 'hidden'))
      or (old.module = 'appeal' and new.status = 'closed')
      or (old.module = 'guest' and new.status = 'cancelled')
      or (old.module = 'booking' and new.status = 'cancelled')) then
      new.status := old.status;
    end if;
    if old.module = 'booking' then new.starts_at := old.starts_at; new.ends_at := old.ends_at; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists mod_guard on public.mod_items;
create trigger mod_guard before insert or update on public.mod_items for each row execute function public.mod_guard();

-- bildirişlər: müraciətə cavab, bağlama gəldi, rezerv təsdiqləndi
create or replace function public.mod_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.module = 'parcel' and new.target_id is not null then
    perform public.notify_users(array[new.target_id], 'Bağlamanız gəlib', new.title, jsonb_build_object('screen', 'mod', 'module', 'parcel'));
  elsif tg_op = 'INSERT' and new.module = 'appeal' then
    perform public.notify_admins('Yeni müraciət: ' || new.title, left(coalesce(new.body, ''), 120), jsonb_build_object('screen', 'mod', 'module', 'appeal'));
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.module = 'appeal' and new.status in ('in_progress', 'answered') then
      perform public.notify_users(array[new.author_id], case new.status when 'answered' then 'Müraciətinizə cavab var' else 'Müraciətiniz icradadır' end,
        coalesce(new.admin_note, new.title), jsonb_build_object('screen', 'mod', 'module', 'appeal'));
    elsif new.module = 'booking' and new.status in ('approved', 'rejected') then
      perform public.notify_users(array[new.author_id], case new.status when 'approved' then 'Rezerviniz təsdiqləndi' else 'Rezerv təsdiqlənmədi' end,
        new.title, jsonb_build_object('screen', 'mod', 'module', 'booking'));
    end if;
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists mod_notify on public.mod_items;
create trigger mod_notify after insert or update on public.mod_items for each row execute function public.mod_notify();

-- kollektiv alışa qoşul / çıx
create or replace function public.mod_join(p_id bigint, p_qty int default 1) returns json
language plpgsql security definer set search_path = public as $$
declare i mod_items; v_on boolean;
begin
  select * into i from mod_items where id = p_id;
  if i.id is null or i.module <> 'group_buy' or not public.mod_visible(i) then raise exception 'Tapılmadı'; end if;
  if i.status <> 'open' then raise exception 'Qoşulma bağlıdır'; end if;
  if not public.resident_ok(auth.uid()) then raise exception 'Hesabınız hələ təsdiqlənməyib'; end if;
  if exists (select 1 from mod_joins where item_id = p_id and user_id = auth.uid()) then
    delete from mod_joins where item_id = p_id and user_id = auth.uid(); v_on := false;
  else
    insert into mod_joins(item_id, user_id, qty) values (p_id, auth.uid(), greatest(1, least(coalesce(p_qty, 1), 100))); v_on := true;
  end if;
  perform public.sys_on();
  update mod_items set joined = (select coalesce(sum(qty), 0) from mod_joins where item_id = p_id) where id = p_id;
  return json_build_object('on', v_on, 'joined', (select joined from mod_items where id = p_id));
end $$;

-- mühafizə / admin: qonaq kodunu yoxla
create or replace function public.guest_check(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare i mod_items; host profiles;
begin
  if not public.is_admin() then raise exception 'Yalnız admin / mühafizə'; end if;
  select * into i from mod_items where module = 'guest' and code = regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
  if i.id is null then return json_build_object('ok', false, 'reason', 'Kod tapılmadı'); end if;
  select * into host from profiles where id = i.author_id;
  if i.status <> 'active' then return json_build_object('ok', false, 'reason', 'Dəvət ləğv olunub'); end if;
  if now() < i.starts_at or now() > i.ends_at then return json_build_object('ok', false, 'reason', 'Kodun vaxtı deyil', 'from', i.starts_at, 'to', i.ends_at); end if;
  return json_build_object('ok', true, 'guest', i.title, 'host', host.full_name,
    'building', (select name from buildings where id = host.building_id), 'apartment', host.apartment, 'to', i.ends_at);
end $$;

-- yeni köçən sakin bələdçisi: admin mətni + faydalı nömrələr (telefon kitabçasından)
create or replace function public.newcomer_guide() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.module_on('newcomer') then raise exception 'Bölmə bağlıdır'; end if;
  return json_build_object(
    'text', (select value from app_settings where key = 'newcomer_guide'),
    'phones', coalesce((select json_agg(json_build_object('name', name, 'phone', phone) order by name)
                          from (select name, phone from phonebook where is_active order by sort_order nulls last, coalesce(confirmations, 0) desc limit 20) x), '[]'::json));
exception when others then
  return json_build_object('text', (select value from app_settings where key = 'newcomer_guide'), 'phones', '[]'::json);
end $$;

create or replace function public.admin_newcomer_set(p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  insert into app_settings(key, value) values ('newcomer_guide', left(coalesce(p_text, ''), 8000))
  on conflict (key) do update set value = excluded.value;
end $$;

-- binanın aylıq hesabatı: problemlər, kəsinti saatları, həll olunanlar, xidmət sorğuları
create or replace function public.building_month_report(p_building int default null, p_month date default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare b int := coalesce(p_building, (select building_id from profiles where id = auth.uid()));
        m0 timestamptz := date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Baku')::date)::timestamp) at time zone 'Asia/Baku';
        m1 timestamptz := (date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Baku')::date)::timestamp) + interval '1 month') at time zone 'Asia/Baku';
begin
  if not public.module_on('month_report') then raise exception 'Bölmə bağlıdır'; end if;
  if b is null then raise exception 'Bina seçilməyib'; end if;
  return json_build_object(
    'building', (select name from buildings where id = b), 'month', m0,
    'incidents', (select count(*) from incidents where building_id = b and created_at >= m0 and created_at < m1),
    'confirmed', (select count(*) from incidents where building_id = b and created_at >= m0 and created_at < m1 and (approved_at is not null or status in ('active', 'resolved'))),
    'resolved', (select count(*) from incidents where building_id = b and created_at >= m0 and created_at < m1 and status = 'resolved'),
    'outage_hours', (select round(coalesce(sum(extract(epoch from (least(coalesce(resolved_at, now()), m1) - greatest(created_at, m0))) / 3600), 0)::numeric, 1)
                       from incidents where building_id = b and kind in ('su', 'isiq', 'qaz', 'istilik') and (approved_at is not null or status = 'resolved')
                        and created_at < m1 and coalesce(resolved_at, now()) > m0),
    'kinds', coalesce((select json_agg(json_build_object('kind', kind, 'n', n) order by n desc) from (
                select kind, count(*) n from incidents where building_id = b and created_at >= m0 and created_at < m1 group by kind) x), '[]'::json),
    'requests', (select count(*) from service_requests where building_id = b and created_at >= m0 and created_at < m1),
    'requests_done', (select count(*) from service_requests where building_id = b and created_at >= m0 and created_at < m1 and status = 'done'),
    'appeals', (select count(*) from mod_items where module = 'appeal' and building_id = b and created_at >= m0 and created_at < m1),
    'note', 'Rəqəmlər sakinlərin tətbiqdə bildirdiklərinə əsaslanır, rəsmi qurumların məlumatı deyil.');
end $$;

revoke all on function public.mod_join(bigint, int), public.guest_check(text), public.newcomer_guide(), public.admin_newcomer_set(text), public.building_month_report(int, date) from public, anon;
grant execute on function public.mod_join(bigint, int), public.guest_check(text), public.newcomer_guide(), public.admin_newcomer_set(text), public.building_month_report(int, date) to authenticated;

-- söhbətdə sabitlənmiş mesaj (iki tərəf də sabitləyə / götürə bilər)
alter table public.conversations add column if not exists pinned_msg_id bigint;
create or replace function public.pin_message(p_conv bigint, p_msg bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from conversations where id = p_conv and auth.uid() in (a, b)) then raise exception 'İcazə yoxdur'; end if;
  if p_msg is not null and not exists (select 1 from messages where id = p_msg and conv_id = p_conv and deleted_at is null) then raise exception 'Mesaj tapılmadı'; end if;
  update conversations set pinned_msg_id = p_msg where id = p_conv;
end $$;
revoke all on function public.pin_message(bigint, bigint) from public, anon;
grant execute on function public.pin_message(bigint, bigint) to authenticated;
