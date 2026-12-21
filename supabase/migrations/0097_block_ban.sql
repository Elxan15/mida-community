-- Təhlükəsizlik: admin istifadəçini bloklayanda o, yalnız tətbiqdən çıxarılmır —
-- giriş hesabı da serverdə bağlanır və bütün aktiv sessiyaları silinir (server funksiyalarını işlədə bilməz).
-- Blok götürüləndə hesab yenidən açılır.
CREATE OR REPLACE FUNCTION public.trg_block_ban()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare has_ban boolean; has_sess boolean;
begin
  if new.status is not distinct from old.status then return new; end if;
  select exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'banned_until') into has_ban;
  select to_regclass('auth.sessions') is not null into has_sess;
  if new.status = 'blocked' then
    if has_ban then execute 'update auth.users set banned_until = ''infinity'' where id = $1' using new.id; end if;
    if has_sess then execute 'delete from auth.sessions where user_id = $1' using new.id; end if;
    delete from push_tokens where user_id = new.id;
  elsif old.status = 'blocked' then
    if has_ban then execute 'update auth.users set banned_until = null where id = $1' using new.id; end if;
  end if;
  return new;
end $function$;

drop trigger if exists block_ban on public.profiles;
create trigger block_ban after update of status on public.profiles
  for each row execute function public.trg_block_ban();
