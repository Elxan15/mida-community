-- 0054: saytdan yeni Android tester Gmail-i gələndə adminlərə bildiriş + admin üçün siyahı
create or replace function public.android_tester_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_users(
    array(select id from profiles where role in ('admin', 'superadmin') and status = 'active'),
    '📲 Yeni Android tester',
    new.email || coalesce(' · ' || new.name, '') || ' — Play Console-a əlavə edin',
    jsonb_build_object('screen', 'admin_testers', 'cat', 'system'));
  return null;
exception when others then return null;
end $$;
drop trigger if exists android_tester_notify on android_testers;
create trigger android_tester_notify after insert on android_testers for each row execute function public.android_tester_notify();

-- admin: siyahı və «əlavə etdim» işarəsi
create or replace function public.admin_android_testers() returns json
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() then coalesce(json_agg(t order by t.created_at desc), '[]'::json) end
    from (select id, email, name, created_at, added_at from android_testers) t;
$$;
grant execute on function public.admin_android_testers() to authenticated;

create or replace function public.admin_android_testers_mark(p_ids bigint[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  update android_testers set added_at = now() where id = any(p_ids) and added_at is null;
end $$;
grant execute on function public.admin_android_testers_mark(bigint[]) to authenticated;
