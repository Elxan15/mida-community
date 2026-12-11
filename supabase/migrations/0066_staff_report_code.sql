-- 0066: işçinin öz sifarişləri (hesabat — rəhbər də görür), partnyor işçinin nömrəsini və kodunu dəyişir

-- kim işləyib: partnyor tərəfindən sifarişə ilk toxunan (qəbul edən) — sahibi və ya işçi
alter table orders add column if not exists handled_by uuid references profiles(id) on delete set null;
create index if not exists orders_handled_by on orders(handled_by, created_at desc);

create or replace function public.orders_mark_handler() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and auth.uid() is not null and auth.uid() <> new.customer_id and new.handled_by is null then
    new.handled_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists orders_mark_handler on orders;
create trigger orders_mark_handler before update on orders for each row execute function public.orders_mark_handler();

-- hesabat: işçi yalnız özününkünü, sahibi / admin hamını görür
create or replace function public.staff_order_report(p_place int, p_days int default 30, p_user uuid default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_owner boolean; v_uid uuid; v_from timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 3650)));
begin
  v_owner := public.is_admin() or exists (select 1 from places where id = p_place and owner_id = auth.uid());
  if v_owner then v_uid := p_user;
  elsif exists (select 1 from place_staff where place_id = p_place and user_id = auth.uid()) then v_uid := auth.uid();
  else raise exception 'İcazə yoxdur'; end if;
  return json_build_object(
    'owner', v_owner,
    'place', (select name from places where id = p_place),
    'summary', (select json_build_object('n', count(*), 'delivered', count(*) filter (where status = 'delivered'),
                  'cancelled', count(*) filter (where status = 'cancelled'), 'sum', coalesce(sum(total) filter (where status = 'delivered'), 0))
                  from orders where place_id = p_place and created_at >= v_from and handled_by is not null and (v_uid is null or handled_by = v_uid)),
    'people', case when v_owner and v_uid is null then (
                select coalesce(json_agg(x order by x.n desc), '[]'::json) from (
                  select o.handled_by uid, coalesce(s.name, p.full_name) as name, (pl.owner_id = o.handled_by) as is_owner, count(*) n,
                         count(*) filter (where o.status = 'delivered') delivered, coalesce(sum(o.total) filter (where o.status = 'delivered'), 0) sum
                    from orders o join places pl on pl.id = o.place_id left join profiles p on p.id = o.handled_by
                    left join place_staff s on s.place_id = o.place_id and s.user_id = o.handled_by
                   where o.place_id = p_place and o.created_at >= v_from and o.handled_by is not null
                   group by 1, 2, 3) x) end,
    'orders', (select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
                 select o.id, o.created_at, o.status, o.total, split_part(c.full_name, ' ', 1) customer,
                        coalesce(nullif(b.name, ''), b.number) building, o.courier_name, coalesce(s.name, h.full_name) handler
                   from orders o left join profiles c on c.id = o.customer_id left join buildings b on b.id = o.building_id
                   left join profiles h on h.id = o.handled_by left join place_staff s on s.place_id = o.place_id and s.user_id = o.handled_by
                  where o.place_id = p_place and o.created_at >= v_from and o.handled_by is not null and (v_uid is null or o.handled_by = v_uid)
                  order by o.created_at desc limit 200) x));
end $$;
grant execute on function public.staff_order_report(int, int, uuid) to authenticated;

-- partnyor işçinin adını, nömrəsini, kodunu dəyişir (kod: özü yazır və ya yenisi yaradılır)
create or replace function public.staff_update(p_id bigint, p_name text default null, p_phone text default null, p_code text default null, p_new_code boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare r place_staff; v_ph text; v_code text; v_old uuid; v_only boolean;
begin
  select * into r from place_staff where id = p_id;
  if r.id is null or not (public.is_admin() or exists (select 1 from places p where p.id = r.place_id and p.owner_id = auth.uid())) then
    raise exception 'İcazə yoxdur';
  end if;
  v_old := r.user_id;
  v_only := coalesce((select staff_only from profiles where id = v_old), false);
  v_ph := coalesce(public.phone9(nullif(trim(coalesce(p_phone, '')), '')), r.phone);
  if coalesce(length(v_ph), 0) <> 9 then raise exception 'Nömrə düzgün deyil'; end if;
  if v_ph <> r.phone and exists (select 1 from place_staff where place_id = r.place_id and phone = v_ph and id <> r.id) then
    raise exception 'Bu nömrə artıq siyahıdadır';
  end if;
  v_code := nullif(trim(coalesce(p_code, '')), '');
  if v_code is not null and v_code !~ '^\d{6}$' then raise exception 'Kod 6 rəqəm olmalıdır'; end if;
  if v_code is null and p_new_code then v_code := lpad((floor(random() * 1000000))::int::text, 6, '0'); end if;
  update place_staff set
    name = coalesce(nullif(left(trim(coalesce(p_name, '')), 40), ''), name),
    phone = v_ph,
    code = coalesce(v_code, code),
    -- nömrə dəyişdi → köhnə hesab ayrılır; kod dəyişdi → işçi yeni kodla yenidən girir
    user_id = case when v_ph <> r.phone or (v_code is not null and v_only) then null else user_id end,
    joined_at = case when v_ph <> r.phone or (v_code is not null and v_only) then null else joined_at end
  where id = r.id returning * into r;
  -- yalnız-işçi hesabı: köhnə giriş bağlanır (telefonda sessiya bitir)
  if v_old is not null and v_only and (v_code is not null or r.user_id is null) then
    begin
      delete from auth.refresh_tokens where user_id::text = v_old::text;
      delete from auth.sessions where user_id = v_old;
    exception when others then null;
    end;
  end if;
  return json_build_object('id', r.id, 'name', r.name, 'phone', r.phone, 'code', r.code, 'joined', r.user_id is not null);
end $$;
grant execute on function public.staff_update(bigint, text, text, text, boolean) to authenticated;

-- partnyor öz işçisinin kodunu həmişə görür
create or replace function public.staff_list(p_place int) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not exists (select 1 from places where id = p_place and (owner_id = auth.uid() or public.is_admin())) then raise exception 'İcazə yoxdur'; end if;
  select coalesce(json_agg(json_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'code', s.code, 'user_id', s.user_id,
           'joined', s.user_id is not null, 'joined_at', s.joined_at, 'user_name', p.full_name,
           'orders30', (select count(*) from orders o where o.place_id = p_place and o.handled_by = s.user_id and s.user_id is not null and o.created_at > now() - interval '30 days'))
           order by s.created_at), '[]'::json)
    into v from place_staff s left join profiles p on p.id = s.user_id where s.place_id = p_place;
  return v;
end $$;
grant execute on function public.staff_list(int) to authenticated;
