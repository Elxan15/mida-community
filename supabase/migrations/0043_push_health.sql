-- 0043: bildiriş sağlamlığı — ölü telefon tokenlərini avtomatik təmizləmək (DeviceNotRegistered),
--       test düyməsinin aydın cavabı, paylaşımda «neçə nəfərə bildiriş getdi / açıb» statistikası

create table if not exists push_sent (req_id bigint primary key, tokens text[] not null, at timestamptz not null default now());
create table if not exists push_tickets (ticket text primary key, token text not null, at timestamptz not null default now());
create table if not exists push_receipt_req (req_id bigint primary key, tickets text[] not null, at timestamptz not null default now());
alter table push_sent enable row level security;
alter table push_tickets enable row level security;
alter table push_receipt_req enable row level security;

-- göndərəndə hansı tokenlərə getdiyini yadda saxla (cavabdakı sıra ilə eyni)
create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare msgs jsonb; toks text[]; v_badge int; v_prefs jsonb; v_cat text := public.notif_cat(coalesce(new.data, '{}'::jsonb));
        v_silent boolean; v_h int := extract(hour from now() at time zone 'Asia/Baku'); qf int; qt int; v_req bigint;
begin
  select coalesce(notif_prefs, '{}'::jsonb) into v_prefs from profiles where id = new.user_id;
  qf := nullif(v_prefs->>'quiet_from', '')::int; qt := nullif(v_prefs->>'quiet_to', '')::int;
  v_silent := coalesce((v_prefs->>(v_cat || ':silent'))::boolean, false)
           or (coalesce((v_prefs->>'quiet')::boolean, false) and qf is not null and qt is not null and qf <> qt
               and case when qf > qt then v_h >= qf or v_h < qt else v_h >= qf and v_h < qt end);
  select count(*) into v_badge from notifications where user_id = new.user_id and read_at is null;
  select jsonb_agg(jsonb_build_object('to', token, 'title', new.title, 'body', new.body, 'data', new.data,
                                      'sound', case when v_silent then null else 'default' end,
                                      'channelId', case when v_silent then 'silent' else 'default' end,
                                      'priority', case when v_silent then 'normal' else 'high' end,
                                      'badge', least(v_badge, 99)) order by token),
         array_agg(token order by token)
    into msgs, toks from push_tokens where user_id = new.user_id;
  if msgs is not null then
    begin
      v_req := net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs,
        headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb);
      insert into push_sent(req_id, tokens) values (v_req, toks) on conflict do nothing;
    exception when others then null;
    end;
  end if;
  return new;
end $$;

-- hər 10 dəq: göndərişlərin nəticəsini oxu → ölü tokenləri sil; 15 dəq sonra Apple/Google qəbzlərini yoxla
create or replace function public.push_hygiene() returns json
language plpgsql security definer set search_path = public as $$
declare s record; d jsonb; i int; v_dead int := 0; v_ids text[]; v_req bigint; r record; k text; v jsonb;
begin
  -- 1) göndəriş cavabları (ticket)
  for s in select ps.*, h.content from push_sent ps join net._http_response h on h.id = ps.req_id loop
    begin
      d := (s.content::jsonb)->'data';
      for i in 0 .. coalesce(jsonb_array_length(d), 0) - 1 loop
        if d->i->>'status' = 'ok' then
          insert into push_tickets(ticket, token) values (d->i->>'id', s.tokens[i + 1]) on conflict do nothing;
        elsif d->i->'details'->>'error' = 'DeviceNotRegistered' then
          delete from push_tokens where token = s.tokens[i + 1]; v_dead := v_dead + 1;
        end if;
      end loop;
    exception when others then null;
    end;
    delete from push_sent where req_id = s.req_id;
  end loop;
  delete from push_sent where at < now() - interval '1 day';
  -- 2) əvvəlki qəbz sorğularının cavabı
  for r in select q.*, h.content from push_receipt_req q join net._http_response h on h.id = q.req_id loop
    begin
      for k, v in select * from jsonb_each((r.content::jsonb)->'data') loop
        if v->>'status' = 'error' and v->'details'->>'error' = 'DeviceNotRegistered' then
          delete from push_tokens where token = (select token from push_tickets where ticket = k); v_dead := v_dead + 1;
        end if;
      end loop;
    exception when others then null;
    end;
    delete from push_tickets where ticket = any(r.tickets);
    delete from push_receipt_req where req_id = r.req_id;
  end loop;
  delete from push_receipt_req where at < now() - interval '1 day';
  -- 3) yeni qəbz sorğusu (15 dəqiqədən köhnə ticket-lər, ən çoxu 1000)
  select array_agg(ticket) into v_ids from (select ticket from push_tickets where at < now() - interval '15 minutes'
                                              and not exists (select 1 from push_receipt_req q where push_tickets.ticket = any(q.tickets)) limit 1000) x;
  if v_ids is not null then
    v_req := net.http_post(url := 'https://exp.host/--/api/v2/push/getReceipts', body := jsonb_build_object('ids', to_jsonb(v_ids)),
      headers := '{"Content-Type":"application/json"}'::jsonb);
    insert into push_receipt_req(req_id, tickets) values (v_req, v_ids);
  end if;
  delete from push_tickets where at < now() - interval '2 days';
  -- 4) 120 gündür yenilənməyən tokenlər
  delete from push_tokens where updated_at < now() - interval '120 days';
  return json_build_object('dead', v_dead);
end $$;
revoke execute on function public.push_hygiene() from public, anon, authenticated;

-- test düyməsi: aydın cavab (neçə cihaza getdi), təkrar basanda «Alınmadı» yox
drop function if exists public.notif_test();
create or replace function public.notif_test() returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  select count(*) into n from push_tokens where user_id = auth.uid();
  if exists (select 1 from notifications where user_id = auth.uid() and data->>'test' = '1' and created_at > now() - interval '20 seconds') then
    return json_build_object('devices', n, 'again', true);
  end if;
  insert into notifications(user_id, title, body, data)
  values (auth.uid(), '🔔 Test bildirişi', 'Bildirişlər işləyir! Bu mesajı telefonunuzda görürsünüzsə, hər şey qaydasındadır.',
          jsonb_build_object('screen', 'notif-settings', 'cat', 'system', 'test', '1'));
  return json_build_object('devices', n, 'again', false);
end $$;
grant execute on function public.notif_test() to authenticated;

-- paylaşım statistikası: müəllif/admin üçün bildiriş çatdırma
create or replace function public.content_reach(p_target text, p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() or auth.uid() = (case p_target when 'post' then (select author_id from posts where id = p_id) else (select created_by from announcements where id = p_id) end)
    then (select json_build_object('notified', count(distinct n.user_id),
                                   'phones', count(distinct n.user_id) filter (where exists (select 1 from push_tokens t where t.user_id = n.user_id)),
                                   'opened', count(distinct n.user_id) filter (where n.read_at is not null))
            from notifications n
           where n.data->>'id' = p_id::text and (case p_target when 'post' then n.data->>'screen' = 'post' else n.data->>'screen' in ('ann', 'announcement') end)) end;
$$;
grant execute on function public.content_reach(text, bigint) to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mida_push_hygiene';
    perform cron.schedule('mida_push_hygiene', '3-59/10 * * * *', 'select public.push_hygiene()');
  end if;
end $$;
