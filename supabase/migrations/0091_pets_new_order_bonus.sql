-- 0091: Balaca sakinlər — «yeni sakin» sayğacı; tətbiqdən verilən sifarişə 2 qat bonus; partnyor telefonları (kitabçada «Sifariş et»)

-- son baxışdan sonra əlavə olunan heyvanlar (özününkü sayılmır)
create or replace function public.pets_new_count(p_since timestamptz) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from pets
  where created_at > coalesce(p_since, now() - interval '7 days')
    and not coalesce(hidden, false) and owner_id <> auth.uid();
$$;
revoke execute on function public.pets_new_count(timestamptz) from public, anon;
grant execute on function public.pets_new_count(timestamptz) to authenticated;

-- sifariş qəbul edən partnyorların telefonları (kitabçada eyni nömrənin yanında «Sifariş et»)
create or replace function public.order_places_phones() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', id, 'phone', right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9))), '[]'::json)
  from places
  where order_mode in ('sell', 'both') and coalesce(orders_on, false) and not coalesce(orders_admin_off, false)
    and coalesce(phone, '') <> '';
$$;
revoke execute on function public.order_places_phones() from public, anon;
grant execute on function public.order_places_phones() to authenticated;

-- tətbiqdən verilən sifariş çatdırılanda: 2 qat bonus (bir dəfə)
create or replace function public.trg_order_bonus2() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rate numeric; v_pts int;
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' and new.customer_id is not null
     and coalesce(new.total, 0) > 0
     and not exists (select 1 from points_log where ref = 'order:' || new.id) then
    select case when coalesce(bonus_per_azn, 0) > 0 then bonus_per_azn else 1 end into v_rate from places where id = new.place_id;
    v_pts := greatest(2, floor(new.total * coalesce(v_rate, 1) * 2)::int);
    perform public.give_points(new.customer_id, v_pts, 'Tətbiqdən sifariş — 2 qat bonus', 'order:' || new.id);
  end if;
  return new;
end $$;
revoke execute on function public.trg_order_bonus2() from public, anon, authenticated;
drop trigger if exists order_bonus2 on orders;
create trigger order_bonus2 after update of status on orders for each row execute function public.trg_order_bonus2();
