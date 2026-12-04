-- 0018: iPhone rol widgetləri üçün qısa kod (widget ayarlarında yazılır). Android tam açardan istifadə edir.
alter table widget_tokens add column if not exists code text unique;

create or replace function public.my_widget_code() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text; c text; n int := 0;
begin
  if auth.uid() is null then return null; end if;
  insert into widget_tokens(user_id, token) values (auth.uid(), encode(gen_random_bytes(24), 'hex')) on conflict (user_id) do nothing;
  select code into v from widget_tokens where user_id = auth.uid();
  if v is not null then return v; end if;
  loop
    -- qarışdırılmayan simvollar (0/O, 1/I yoxdur)
    c := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 8));
    begin
      update widget_tokens set code = c where user_id = auth.uid();
      return c;
    exception when unique_violation then
      n := n + 1;
      if n > 5 then raise; end if;
    end;
  end loop;
end $$;
grant execute on function public.my_widget_code() to authenticated;

-- açar və ya qısa kod qəbul edir
create or replace function public.widget_resolve(p_token text) returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from widget_tokens
   where (length(coalesce(p_token, '')) >= 20 and token = p_token)
      or (length(coalesce(p_token, '')) between 6 and 12 and code = upper(trim(p_token)))
   limit 1;
$$;
revoke execute on function public.widget_resolve(text) from public, anon, authenticated;

create or replace function public.widget_personal(p_token text, p_kind text) returns json
language plpgsql stable security definer set search_path = public as $$
declare u uuid; v json;
begin
  u := public.widget_resolve(p_token);
  if u is null then return json_build_object('error', 'token'); end if;
  if p_kind = 'pro' then
    with open_req as (
      select r.id, r.title, r.created_at, b.name as bname
        from service_requests r left join buildings b on b.id = r.building_id
       where r.status = 'open' and r.created_at > now() - interval '7 days' and r.customer_id <> u
         and (r.target_pro = u or (r.target_pro is null and r.category_id in
               (select category_id from pro_categories where user_id = u and coalesce(is_active, true))))
         and not exists (select 1 from service_offers o where o.request_id = r.id and o.pro_id = u))
    select json_build_object(
      'kind', 'pro',
      'open', (select count(*) from open_req),
      'name', (select full_name from profiles where id = u),
      'today', (select count(*) from service_requests r join service_offers o on o.id = r.chosen_offer
                 where o.pro_id = u and r.status = 'assigned'
                   and coalesce(r.slot_at, o.slot_at)::date = (now() at time zone 'Asia/Baku')::date),
      'latest', (select coalesce(json_agg(json_build_object('t', left(x.title, 40), 'b', x.bname, 'at', x.created_at)), '[]'::json)
                   from (select * from open_req order by created_at desc limit 2) x),
      'next', (select json_build_object('t', left(r.title, 40), 'at', to_char(coalesce(r.slot_at, o.slot_at) at time zone 'Asia/Baku', 'DD.MM HH24:MI'), 'addr', coalesce(r.address, b.name))
                 from service_requests r join service_offers o on o.id = r.chosen_offer left join buildings b on b.id = r.building_id
                where o.pro_id = u and r.status = 'assigned' and coalesce(r.slot_at, o.slot_at) > now()
                order by coalesce(r.slot_at, o.slot_at) limit 1),
      'rating', (select rating_avg from pros where user_id = u),
      'reviews', (select rating_count from pros where user_id = u)) into v;
  elsif p_kind = 'estate' then
    select json_build_object(
      'kind', 'estate',
      'active', (select count(*) from listings where owner_id = u and status = 'active'),
      'max', (select max_active from estate_agents where user_id = u),
      'package', (select package from estate_agents where user_id = u),
      'vip_used', (select count(*) from listings where owner_id = u and status = 'active' and featured_until > now()),
      'vip', (select vip_quota from estate_agents where user_id = u),
      'views', (select coalesce(sum(views), 0) from listings where owner_id = u and status = 'active'),
      'last', (select json_build_object('t', left(coalesce(title, ''), 40), 'closed', closed_reason)
                 from listings where owner_id = u order by coalesce(closed_at, created_at) desc limit 1)) into v;
  else
    v := json_build_object('error', 'kind');
  end if;
  return v;
end $$;
grant execute on function public.widget_personal(text, text) to anon, authenticated;
