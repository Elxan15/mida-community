-- 0063: admin hesabatı — göstərilmiş xidmətlər (kim kimə sorğu göndərib, kim götürüb, ulduz, qiymət) + ustaya zənglər
create table if not exists public.pro_calls (
  id bigserial primary key,
  caller uuid not null references profiles(id) on delete cascade,
  pro_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('call', 'whatsapp', 'chat')),
  created_at timestamptz not null default now()
);
create index if not exists pro_calls_at on public.pro_calls(created_at desc);
alter table public.pro_calls enable row level security;
drop policy if exists pc_admin on public.pro_calls;
create policy pc_admin on public.pro_calls for select using (public.is_admin());

-- zəng / WhatsApp basılanda qeyd (eyni şəxs eyni ustaya 10 dəqiqədə bir dəfə)
create or replace function public.log_pro_call(p_pro uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_pro = auth.uid() or p_kind not in ('call', 'whatsapp', 'chat') then return; end if;
  if exists (select 1 from pro_calls where caller = auth.uid() and pro_id = p_pro and kind = p_kind and created_at > now() - interval '10 minutes') then return; end if;
  insert into pro_calls(caller, pro_id, kind) values (auth.uid(), p_pro, p_kind);
end $$;
grant execute on function public.log_pro_call(uuid, text) to authenticated;

create or replace function public.admin_service_report(p_days int default 30) returns json
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 3650)));
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object(
    'summary', (select json_build_object(
        'total', count(*), 'done', count(*) filter (where r.status = 'done'),
        'active', count(*) filter (where r.status in ('open', 'assigned')), 'cancelled', count(*) filter (where r.status = 'cancelled'),
        'revenue', coalesce(sum(r.final_price) filter (where r.status = 'done'), 0),
        'stars', round(avg(coalesce(sr.stars, r.pro_stars)) filter (where coalesce(sr.stars, r.pro_stars) is not null), 1),
        'calls', (select count(*) from pro_calls where created_at >= since))
      from service_requests r left join lateral (select stars from service_reviews x where x.request_id = r.id order by id desc limit 1) sr on true
      where r.created_at >= since),
    'items', coalesce((select json_agg(row_to_json(t) order by t.created_at desc) from (
      select r.id, r.title, r.status, r.phase, r.created_at, r.updated_at, r.final_price, r.budget, r.offers_count,
             (r.target_pro is not null) as direct,
             c.name as category,
             cu.id as customer_id, cu.full_name as customer,
             pr.id as pro_id, pr.full_name as pro,
             coalesce(sr.stars, r.pro_stars) as stars, coalesce(sr.comment, r.pro_comment) as comment, sr.price_fair
        from service_requests r
        left join service_categories c on c.id = r.category_id
        left join profiles cu on cu.id = r.customer_id
        left join service_offers o on o.id = r.chosen_offer
        left join profiles pr on pr.id = coalesce(o.pro_id, r.target_pro)
        left join lateral (select stars, comment, price_fair from service_reviews x where x.request_id = r.id order by id desc limit 1) sr on true
       where r.created_at >= since
       order by r.created_at desc limit 500) t), '[]'::json),
    'calls', coalesce((select json_agg(row_to_json(t) order by t.created_at desc) from (
      select k.id, k.kind, k.created_at, a.id as caller_id, a.full_name as caller, b.id as pro_id, b.full_name as pro
        from pro_calls k join profiles a on a.id = k.caller join profiles b on b.id = k.pro_id
       where k.created_at >= since order by k.created_at desc limit 500) t), '[]'::json),
    'pros', coalesce((select json_agg(row_to_json(t) order by t.done desc, t.calls desc) from (
      select p.user_id as id, pf.full_name as name,
             (select count(*) from service_requests r left join service_offers o on o.id = r.chosen_offer
               where coalesce(o.pro_id, r.target_pro) = p.user_id and r.status = 'done' and r.created_at >= since) as done,
             (select count(*) from service_offers o where o.pro_id = p.user_id and o.created_at >= since) as offers,
             (select count(*) from pro_calls k where k.pro_id = p.user_id and k.created_at >= since) as calls,
             p.rating_avg as rating, p.rating_count
        from pros p join profiles pf on pf.id = p.user_id where p.status in ('approved', 'blocked')) t
      where t.done > 0 or t.offers > 0 or t.calls > 0), '[]'::json));
end $$;
grant execute on function public.admin_service_report(int) to authenticated;
notify pgrst, 'reload schema';
