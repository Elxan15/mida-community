-- Məxfilik: şəxsi söhbətlərin şəkil və səsləri ayrıca QAPALI yaddaşda ("chat" bucket).
-- Fayla yalnız həmin söhbətin iki iştirakçısı (və moderasiya üçün admin) baxa bilər; tətbiq müddətli (1 saat) link alır.
-- Yol: <söhbət id>/<göndərən id>/<fayl>. Köhnə mesajların faylları olduğu yerdə qalır (heç nə itmir).
-- Yeni rejim admin ayarı ilə açılır: app_settings.automation -> "private_media": true
-- (köhnə versiyalar qapalı faylları göstərə bilmir — çoxu yenilənəndən sonra açın).

do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public) values ('chat', 'chat', false)
  on conflict (id) do update set public = false;
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute 'update storage.buckets set file_size_limit = 10485760 where id = ''chat''';
  end if;

  execute 'drop policy if exists chat_media_read on storage.objects';
  execute 'drop policy if exists chat_media_insert on storage.objects';
  execute $p$create policy chat_media_read on storage.objects for select to authenticated using (
    bucket_id = 'chat' and (
      public.is_admin() or exists (
        select 1 from public.conversations c
         where (storage.foldername(name))[1] ~ '^[0-9]+$'
           and c.id = ((storage.foldername(name))[1])::bigint
           and auth.uid() in (c.a, c.b))))$p$;
  execute $p$create policy chat_media_insert on storage.objects for insert to authenticated with check (
    bucket_id = 'chat'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1 from public.conversations c
       where (storage.foldername(name))[1] ~ '^[0-9]+$'
         and c.id = ((storage.foldername(name))[1])::bigint
         and auth.uid() in (c.a, c.b)))$p$;
end $$;

-- tətbiq üçün: qapalı rejim açıqdırmı
CREATE OR REPLACE FUNCTION public.private_media_on()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((public.auto_cfg() ->> 'private_media')::boolean, false);
$function$;
revoke all on function public.private_media_on() from public;
grant execute on function public.private_media_on() to authenticated;
