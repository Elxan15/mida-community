-- Yeni modullar (admin paneldən açılıb-bağlanır; ilk vaxt yalnız admin görür):
--  1) «Qonşudan götür» — drel, nərdivan və s. müvəqqəti paylaşmaq (vəziyyət: verilə bilər / hazırda verilib)
--  2) «Sakin təşəbbüsləri» — abadlıq, təmizlik layihəsi təklif et; qonşular dəstək verir; admin icra vəziyyətini yeniləyir
CREATE OR REPLACE FUNCTION public.module_keys()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select array['orders', 'delivery', 'voice', 'services', 'rides', 'community', 'ask', 'polls', 'discounts', 'bonus', 'assistant', 'map', 'phonebook', 'ann', 'events', 'pets', 'borrow', 'initiatives']::text[];
$function$;

-- yeni modullar əvvəlcə «yalnız admin» rejimində
insert into app_settings(key, value) values ('modules', '{}') on conflict (key) do nothing;
update app_settings set value = (coalesce(nullif(trim(value), ''), '{}')::jsonb
    || case when (coalesce(nullif(trim(value), ''), '{}')::jsonb) ? 'borrow' then '{}'::jsonb else '{"borrow":"admin"}'::jsonb end
    || case when (coalesce(nullif(trim(value), ''), '{}')::jsonb) ? 'initiatives' then '{}'::jsonb else '{"initiatives":"admin"}'::jsonb end)::text
 where key = 'modules';

create table if not exists public.borrow_items (
  id bigserial primary key,
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 80),
  note text check (length(note) <= 500),
  photo_url text,
  area_id int, building_id int,
  status text not null default 'available' check (status in ('available', 'lent', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.borrow_items enable row level security;
drop policy if exists borrow_read on public.borrow_items;
create policy borrow_read on public.borrow_items for select to authenticated
  using (public.module_on('borrow') and (status <> 'hidden' or owner_id = auth.uid() or public.is_admin()));
drop policy if exists borrow_ins on public.borrow_items;
create policy borrow_ins on public.borrow_items for insert to authenticated
  with check (public.module_on('borrow') and owner_id = auth.uid() and public.resident_ok(auth.uid()));
drop policy if exists borrow_upd on public.borrow_items;
create policy borrow_upd on public.borrow_items for update to authenticated
  using (owner_id = auth.uid() or public.is_admin()) with check (owner_id = auth.uid() or public.is_admin());
drop policy if exists borrow_del on public.borrow_items;
create policy borrow_del on public.borrow_items for delete to authenticated using (owner_id = auth.uid() or public.is_admin());
grant select, insert, update, delete on public.borrow_items to authenticated;
grant usage on sequence public.borrow_items_id_seq to authenticated;

-- sahibin ərazisi/binası avtomatik
create or replace function public.borrow_fill() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select area_id, building_id into new.area_id, new.building_id from profiles where id = new.owner_id;
  else
    new.owner_id := old.owner_id; new.area_id := old.area_id; new.building_id := old.building_id; new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists borrow_fill on public.borrow_items;
create trigger borrow_fill before insert or update on public.borrow_items for each row execute function public.borrow_fill();

create table if not exists public.initiatives (
  id bigserial primary key,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (length(trim(title)) between 4 and 120),
  body text check (length(body) <= 2000),
  photo_url text,
  area_id int,
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'in_progress', 'done', 'rejected')),
  admin_note text,
  votes int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.initiative_votes (
  initiative_id bigint not null references public.initiatives(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (initiative_id, user_id)
);
alter table public.initiatives enable row level security;
alter table public.initiative_votes enable row level security;
drop policy if exists ini_read on public.initiatives;
create policy ini_read on public.initiatives for select to authenticated
  using (public.module_on('initiatives') and (status <> 'rejected' or author_id = auth.uid() or public.is_admin()));
drop policy if exists ini_ins on public.initiatives;
create policy ini_ins on public.initiatives for insert to authenticated
  with check (public.module_on('initiatives') and author_id = auth.uid() and public.resident_ok(auth.uid()));
drop policy if exists ini_upd on public.initiatives;
create policy ini_upd on public.initiatives for update to authenticated
  using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());
drop policy if exists ini_del on public.initiatives;
create policy ini_del on public.initiatives for delete to authenticated using (public.is_admin() or (author_id = auth.uid() and status = 'proposed'));
drop policy if exists inv_read on public.initiative_votes;
create policy inv_read on public.initiative_votes for select to authenticated using (user_id = auth.uid() or public.is_admin());
grant select, insert, update, delete on public.initiatives to authenticated;
grant usage on sequence public.initiatives_id_seq to authenticated;
grant select on public.initiative_votes to authenticated;

-- status, səs sayı, admin qeydi yalnız admin/server; müəllifin ərazisi avtomatik
create or replace function public.ini_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'proposed'; new.votes := 0; new.admin_note := null;
    select area_id into new.area_id from profiles where id = new.author_id;
  elsif not public.is_admin() and not public.is_sys() then
    new.status := old.status; new.votes := old.votes; new.admin_note := old.admin_note;
    new.author_id := old.author_id; new.area_id := old.area_id;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists ini_guard on public.initiatives;
create trigger ini_guard before insert or update on public.initiatives for each row execute function public.ini_guard();

-- dəstək ver / geri götür
create or replace function public.initiative_vote(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare v_on boolean;
begin
  if not public.module_on('initiatives') then raise exception 'Bölmə bağlıdır'; end if;
  if not public.resident_ok(auth.uid()) then raise exception 'Hesabınız hələ təsdiqlənməyib'; end if;
  if not exists (select 1 from initiatives where id = p_id and status in ('proposed', 'approved', 'in_progress')) then
    raise exception 'Bu təşəbbüsə səs vermək olmur';
  end if;
  if exists (select 1 from initiative_votes where initiative_id = p_id and user_id = auth.uid()) then
    delete from initiative_votes where initiative_id = p_id and user_id = auth.uid(); v_on := false;
  else
    insert into initiative_votes(initiative_id, user_id) values (p_id, auth.uid()); v_on := true;
  end if;
  perform public.sys_on();
  update initiatives set votes = (select count(*) from initiative_votes where initiative_id = p_id) where id = p_id;
  return json_build_object('on', v_on, 'votes', (select votes from initiatives where id = p_id));
end $$;
revoke all on function public.initiative_vote(bigint) from public, anon;
grant execute on function public.initiative_vote(bigint) to authenticated;
