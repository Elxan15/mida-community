-- 0046: elan baxışı hər istifadəçi üçün bir dəfə sayılır (təkrar açmaq sayı artırmır)
create table if not exists public.listing_views (
  listing_id bigint not null references public.listings(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (listing_id, user_id)
);
alter table public.listing_views enable row level security;

create or replace function public.listing_view(p_id bigint) returns int
language plpgsql security definer set search_path = public as $$
declare v int; v_new boolean := false;
begin
  if auth.uid() is not null then
    insert into listing_views(listing_id, user_id)
      select p_id, auth.uid() from listings
       where id = p_id and status = 'active' and owner_id is distinct from auth.uid()
    on conflict do nothing;
    v_new := found;
  end if;
  if v_new then
    perform public.sys_on();
    update listings set views = views + 1 where id = p_id returning views into v;
  end if;
  return coalesce(v, (select views from listings where id = p_id));
end $$;
grant execute on function public.listing_view(bigint) to authenticated;
