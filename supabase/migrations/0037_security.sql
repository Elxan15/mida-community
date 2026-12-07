-- Təhlükəsizlik: daxili funksiyalar tətbiqdən çağırılmasın; səviyyə/bonus sütunlarını sakin özü dəyişə bilməsin

-- 1) yalnız server içində işləyən funksiyalar — sakin/anonim çağıra bilməz
do $$
declare f text;
begin
  foreach f in array array[
    'public.give_points(uuid,integer,text,text)',
    'public.notify_users(uuid[],text,text,jsonb)',
    'public.notify_admins(text,text,jsonb)',
    'public.tour_notify(uuid[])',
    'public.pet_alert_broadcast(pet_alerts)',
    'public.trash_urls(text[],text)',
    'public.events_send_reminders()',
    'public.pet_alerts_expire()',
    'public.events_roll()',
    'public.sys_on()'
  ] loop
    begin
      execute format('revoke execute on function %s from public, anon, authenticated', f);
    exception when undefined_function then null;
    end;
  end loop;
end $$;

-- 2) bonus/səviyyə sütunları yalnız server (sys) və admin tərəfindən dəyişir
create or replace function public.guard_trust_cols() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_sys() and not coalesce(public.is_admin(), false) then
    new.points_earned := old.points_earned;
    new.trust_override := old.trust_override;
    new.tour_sent_at := old.tour_sent_at;
    -- turu bitirmək geri alınmır (bonus təkrar alınmasın)
    if old.tour_done_at is not null then new.tour_done_at := old.tour_done_at; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_trust_cols on profiles;
create trigger guard_trust_cols before update on profiles for each row execute function public.guard_trust_cols();

-- 3) tur bonusu: hər adama ömürlük bir dəfə
create or replace function public.tour_progress(p_step int, p_done boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare was timestamptz;
begin
  if auth.uid() is null then return; end if;
  select tour_done_at into was from profiles where id = auth.uid();
  update profiles set tour_step = greatest(coalesce(tour_step, 0), least(p_step, 20)),
         tour_done_at = case when p_done then coalesce(tour_done_at, now()) else tour_done_at end
   where id = auth.uid();
  if p_done and was is null and p_step >= 5
     and not exists (select 1 from points_log where user_id = auth.uid() and ref = 'tour') then
    perform public.give_points(auth.uid(), 20, 'Tanışlıq turunu bitirdiniz', 'tour');
  end if;
end $$;
grant execute on function public.tour_progress(int, boolean) to authenticated;
