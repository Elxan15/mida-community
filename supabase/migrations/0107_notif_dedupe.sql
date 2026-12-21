-- Bildirişlər: eyni adama 10 dəqiqə ərzində eyni bildiriş (eyni başlıq + mətn + keçid) ikinci dəfə getməsin.
create or replace function public.notif_dedupe() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from notifications n
              where n.user_id = new.user_id and n.created_at > now() - interval '10 minutes'
                and n.title is not distinct from new.title and n.body is not distinct from new.body
                and coalesce(n.data, '{}'::jsonb) = coalesce(new.data, '{}'::jsonb)) then
    return null;   -- təkrar: yazılmır, push da getmir
  end if;
  return new;
end $$;
drop trigger if exists notif_dedupe on public.notifications;
create trigger notif_dedupe before insert on public.notifications for each row execute function public.notif_dedupe();
