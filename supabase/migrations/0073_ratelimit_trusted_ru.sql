-- 0073: sorğu limiti (spam/yüklənməyə qarşı), etibarlı sakinlərin avtomatik təsdiqi, server xəbərləri rusca

-- ═══ 1. Sorğu limiti ═══
create table if not exists rate_hits (
  user_id uuid not null,
  key text not null,
  bucket timestamptz not null,
  n int not null default 0,
  primary key (user_id, key, bucket)
);
alter table rate_hits enable row level security;

-- p_max sorğu / p_secs saniyə. Keçəndə nəzakətli xəta. Admin limitsizdir.
create or replace function public.rl_hit(p_key text, p_max int, p_secs int) returns void
language plpgsql security definer set search_path = public as $$
declare v_b timestamptz := to_timestamp(floor(extract(epoch from now()) / p_secs) * p_secs); v_n int;
begin
  if auth.uid() is null or public.is_admin() then return; end if;
  insert into rate_hits(user_id, key, bucket, n) values (auth.uid(), p_key, v_b, 1)
  on conflict (user_id, key, bucket) do update set n = rate_hits.n + 1 returning n into v_n;
  if v_n > p_max then
    raise exception 'Çox tez-tez sorğu göndərilir. Bir az gözləyib yenidən cəhd edin.' using errcode = 'P0429';
  end if;
end $$;
revoke execute on function public.rl_hit(text, int, int) from public, anon;

-- köhnə qeydləri təmizlə (hər saat)
create or replace function public.rl_cleanup() returns void language sql security definer set search_path = public as $$
  delete from rate_hits where bucket < now() - interval '2 days';
$$;
revoke execute on function public.rl_cleanup() from public, anon, authenticated;
do $$ begin perform cron.schedule('mida_rl_cleanup', '17 * * * *', 'select public.rl_cleanup()');
exception when others then raise notice 'cron: %', sqlerrm; end $$;

-- limitləri funksiyaların əvvəlinə əlavə et (dəqiqəlik + günlük)
do $$
declare f record; d text; n text;
begin
  for f in select * from (values
      ('public.ai_ask(text)', 'ai', 'perform public.rl_hit(''ai_m'', 30, 60); perform public.rl_hit(''ai_d'', 500, 86400);'),
      ('public.send_message_x(bigint,text,text,text[],double precision,double precision,bigint,bigint,jsonb)', 'msg', 'perform public.rl_hit(''msg_m'', 40, 60); perform public.rl_hit(''msg_d'', 2000, 86400);'),
      ('public.send_message(bigint,text,text,text[],double precision,double precision,bigint,bigint)', 'msg', 'perform public.rl_hit(''msg_m'', 40, 60); perform public.rl_hit(''msg_d'', 2000, 86400);'),
      ('public.report_incident(text,text,integer,integer,text,text,text)', 'inc', 'perform public.rl_hit(''inc_h'', 10, 3600); perform public.rl_hit(''inc_d'', 30, 86400);'),
      ('public.report_user(uuid,text,bigint)', 'rep', 'perform public.rl_hit(''rep_d'', 20, 86400);'),
      ('public.ai_learn_push(jsonb)', 'learn', 'perform public.rl_hit(''learn_d'', 5, 86400);')
    ) v(sig, tag, line)
  loop
    begin
      select pg_get_functiondef(f.sig::regprocedure) into d;
    exception when others then raise notice 'yoxdur: %', f.sig; continue;
    end;
    if position('rl_hit(' in d) > 0 then continue; end if;
    n := regexp_replace(d, E'\nbegin\n', E'\nbegin\n  ' || f.line || E'\n');
    if n = d then raise notice 'lövbər yoxdur: %', f.sig; continue; end if;
    execute n;
  end loop;
end $$;

-- ═══ 2. Etibarlı sakin: təsdiqlənmiş işləri olan, son 90 gündə rədd almayan → avtomatik dərc ═══
create or replace function public.is_trusted(p_user uuid, p_min int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = p_user and p.status = 'active' and p.created_at < now() - interval '30 days')
     and (  (select count(*) from posts where author_id = p_user and status = 'active')
          + (select count(*) from listings where owner_id = p_user and status in ('active', 'closed', 'expired', 'sold'))
          + (select count(*) from events where created_by = p_user and status in ('published', 'done'))
          + (select count(*) from pet_alerts where created_by = p_user and status in ('active', 'closed'))) >= p_min
     and not exists (select 1 from posts where author_id = p_user and status = 'hidden' and reviewed_at > now() - interval '90 days')
     and not exists (select 1 from listings where owner_id = p_user and status = 'rejected' and created_at > now() - interval '90 days')
     and not exists (select 1 from events where created_by = p_user and status = 'rejected' and updated_at > now() - interval '90 days')
     and not exists (select 1 from pet_alerts where created_by = p_user and status = 'rejected' and created_at > now() - interval '90 days');
$$;
revoke execute on function public.is_trusted(uuid, int) from public, anon, authenticated;

create or replace function public.auto_trusted_tick() returns int
language plpgsql security definer set search_path = public as $$
declare c jsonb := public.auto_cfg(); v_min int := coalesce((c->>'trusted_min')::int, 3); r record; v_n int := 0;
begin
  if not coalesce((c->>'trusted_auto')::boolean, false) then return 0; end if;
  -- paylaşımlar
  if coalesce((c->>'trusted_posts')::boolean, true) then
    for r in select * from posts where status = 'pending' and created_at < now() - interval '1 minute' loop
      if public.is_trusted(r.author_id, v_min) then
        update posts set status = 'active', reviewed_at = now(), mod_note = null where id = r.id;
        perform public.notify_users(array[r.author_id], '✅ Paylaşımınız dərc olundu', r.title, jsonb_build_object('screen', 'post', 'id', r.id));
        insert into automation_log(rule, ref, note) values ('trusted_post', r.id::text, r.title); v_n := v_n + 1;
      end if;
    end loop;
  end if;
  -- elanlar (30 gün)
  if coalesce((c->>'trusted_listings')::boolean, true) then
    for r in select * from listings where status = 'pending' and created_at < now() - interval '1 minute' loop
      if public.is_trusted(r.owner_id, v_min) then
        update listings set status = 'active', reject_note = null, expires_at = now() + interval '30 days' where id = r.id;
        perform public.notify_users(array[r.owner_id], '✅ Elanınız dərc olundu', coalesce(r.title, ''), jsonb_build_object('screen', 'listing', 'id', r.id));
        insert into automation_log(rule, ref, note) values ('trusted_listing', r.id::text, r.title); v_n := v_n + 1;
      end if;
    end loop;
  end if;
  -- tədbirlər (rəsmi olmayan)
  if coalesce((c->>'trusted_events')::boolean, true) then
    for r in select * from events where status = 'pending' and not coalesce(official, false) and created_at < now() - interval '1 minute' loop
      if public.is_trusted(r.created_by, v_min) then
        update events set status = 'published', admin_note = null, approved_at = now(), updated_at = now() where id = r.id;
        perform public.notify_users(array[r.created_by], '✅ Tədbiriniz yayımlandı', r.title, jsonb_build_object('screen', 'event', 'id', r.id));
        insert into automation_log(rule, ref, note) values ('trusted_event', r.id::text, r.title); v_n := v_n + 1;
      end if;
    end loop;
  end if;
  -- itən/tapılan heyvan — təcili: etibarlı sakindirsə dərhal hamıya
  if coalesce((c->>'trusted_pets')::boolean, true) then
    for r in select * from pet_alerts where status = 'pending' loop
      if public.is_trusted(r.created_by, greatest(1, v_min - 1)) then
        update pet_alerts set status = 'active', approved_at = now(), admin_note = null where id = r.id;
        perform public.notify_users(array[r.created_by], '✅ Elanınız yayımlandı', 'Bütün kompleksə bildiriş getdi.', jsonb_build_object('screen', 'pet_alert', 'id', r.id, 'cat', 'system'));
        perform public.pet_alert_broadcast((select a from pet_alerts a where a.id = r.id));
        insert into automation_log(rule, ref, note) values ('trusted_pet', r.id::text, r.kind); v_n := v_n + 1;
      end if;
    end loop;
  end if;
  -- heyvanlar üçün kömək istəyi
  if coalesce((c->>'trusted_help')::boolean, true) then
    for r in select * from pet_help where status = 'pending' loop
      if public.is_trusted(r.user_id, v_min) then
        update pet_help set status = 'open' where id = r.id;
        insert into automation_log(rule, ref, note) values ('trusted_help', r.id::text, r.title); v_n := v_n + 1;
      end if;
    end loop;
  end if;
  return v_n;
end $$;
revoke execute on function public.auto_trusted_tick() from public, anon, authenticated;
do $$ begin perform cron.schedule('mida_auto_trusted', '*/2 * * * *', 'select public.auto_trusted_tick()');
exception when others then raise notice 'cron: %', sqlerrm; end $$;

-- ═══ 3. Asistanın özü yazdığı xəbər — rus dilində də (sakinin dilinə görə) ═══
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.asst_proactive_tick()'::regprocedure) into d;
  if position('lang' in d) > 0 then return; end if;
  n := replace(d, 'coalesce(nullif(pr.asst_name, ''''), ''MİDA Asistan'') aname',
                  'coalesce(nullif(pr.asst_name, ''''), ''MİDA Asistan'') aname, pr.lang = ''ru'' ru');
  n := replace(n, 'case when r.left_d = 0 then r.name || '' üçün illik peyvənd vaxtı bu gündür.'' else r.name || '' üçün illik peyvəndə 7 gün qalıb.'' end,',
                  'case when r.ru then case when r.left_d = 0 then ''Сегодня ежегодная прививка: '' || r.name || ''.'' else ''Через 7 дней ежегодная прививка: '' || r.name || ''.'' end
                   else case when r.left_d = 0 then r.name || '' üçün illik peyvənd vaxtı bu gündür.'' else r.name || '' üçün illik peyvəndə 7 gün qalıb.'' end end,');
  if n = d then raise notice 'asst_proactive_tick: dəyişmədi'; return; end if;
  execute n;
end $$;
