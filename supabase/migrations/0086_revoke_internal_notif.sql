-- 0086: daxili bildiriş funksiyaları tətbiqdən/girişsiz çağırıla bilməsin (yalnız cron və trigger işlədir)
revoke execute on function public.notif_digest_flush() from public, anon, authenticated;
revoke execute on function public.notif_hold_until(jsonb) from public, anon, authenticated;
revoke execute on function public.notif_urgent(uuid, text, jsonb) from public, anon, authenticated;
