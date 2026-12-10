-- 0058: əlaqəli xidmət kateqoriyaları — «Paltaryuyan ustası» ustası «Məişət texnikası təmiri» sorğusunu da görsün və bildiriş alsın
create table if not exists public.service_category_links (
  a int not null references public.service_categories(id) on delete cascade,
  b int not null references public.service_categories(id) on delete cascade,
  primary key (a, b), check (a <> b)
);
alter table public.service_category_links enable row level security;
drop policy if exists scl_read on public.service_category_links;
create policy scl_read on public.service_category_links for select using (true);
drop policy if exists scl_admin on public.service_category_links;
create policy scl_admin on public.service_category_links for all using (public.is_admin()) with check (public.is_admin());

-- kateqoriya + ona bağlı olanlar (hər iki istiqamətdə)
create or replace function public.related_cats(p_cat int) returns int[]
language sql stable security definer set search_path = public as $$
  select array(select p_cat union select b from service_category_links where a = p_cat union select a from service_category_links where b = p_cat);
$$;
grant execute on function public.related_cats(int) to authenticated;

create or replace function public.is_pro_in(p_cat integer) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from pros p join pro_categories pc on pc.user_id = p.user_id
                  where p.user_id = auth.uid() and p.status = 'approved' and pc.category_id = any(public.related_cats(p_cat)));
$$;

-- sorğu bildirişləri: əlaqəli kateqoriyaların ustalarına da (canlı funksiyanın mətni üzərində dəqiq dəyişiklik)
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.request_service'::regproc);
  n := replace(replace(d, 'v_pros := array(select p.user_id from pros p join pro_categories pc', 'v_pros := array(select distinct p.user_id from pros p join pro_categories pc'),
               'pc.category_id = p_category and pc.is_active', 'pc.category_id = any(public.related_cats(p_category)) and pc.is_active');
  if n = d or position('related_cats' in n) = 0 then raise exception 'request_service dəyişmədi'; end if;
  execute n;
  d := pg_get_functiondef('public.open_to_all'::regproc);
  n := replace(replace(d, 'v_pros := array(select p.user_id from pros p join pro_categories pc', 'v_pros := array(select distinct p.user_id from pros p join pro_categories pc'),
               'pc.category_id = r.category_id and pc.is_active', 'pc.category_id = any(public.related_cats(r.category_id)) and pc.is_active');
  if n = d or position('related_cats' in n) = 0 then raise exception 'open_to_all dəyişmədi'; end if;
  execute n;
end $$;

-- köhnə ümumi kateqoriyalar ↔ yeni dəqiq kateqoriyalar (eyni iş)
insert into public.service_category_links(a, b)
select a, b from (values (20,6),(20,72),(6,72),(7,31),(7,32),(9,52),(9,53),(9,54),(9,55),(10,40),(11,46),(11,47),(11,48),(12,39),(13,70),(8,35),(14,44),(5,22)) v(a,b)
 where exists (select 1 from service_categories where id = v.a) and exists (select 1 from service_categories where id = v.b)
on conflict do nothing;

notify pgrst, 'reload schema';
