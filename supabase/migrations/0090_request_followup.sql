-- 0090: Cavabsız usta sorğuları üçün iki xatırlatma. İkisi də admin «Avtomatlaşdırma»da açana qədər SÖNÜLÜDÜR.
--  req_pro_renudge: 12 saatda heç bir təklif gəlməyən ümumi sorğu — həmin növdəki ustalara bir dəfə təkrar bildiriş
--                   (rədd edən və artıq təklif verən ustalara getmir).
--  req_admin_alert: 24 saatda təklif gəlməyən sorğu — adminlərə bir dəfə xəbər (admin telefon kitabçasından usta tapa bilsin).
-- Yalnız 12–72 saatlıq sorğulara baxılır ki, köhnələr toplu getməsin.

alter table public.service_requests add column if not exists pro_renudged_at timestamptz;
alter table public.service_requests add column if not exists admin_alerted_at timestamptz;

create or replace function public.req_followup_tick()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare x record; v_cat text; v_pros uuid[]; n_pro int := 0; n_adm int := 0;
begin
  perform public.sys_on();

  if public.auto_on('req_pro_renudge') then
    for x in select r.* from service_requests r
              where r.status = 'open' and r.target_pro is null and r.pro_renudged_at is null
                and r.created_at < now() - interval '12 hours' and r.created_at > now() - interval '72 hours'
                and not exists (select 1 from service_offers o where o.request_id = r.id and o.status in ('sent', 'accepted'))
              order by r.id limit 50
    loop
      select name into v_cat from service_categories where id = x.category_id;
      v_pros := array(select distinct p.user_id from pros p join pro_categories pc on pc.user_id = p.user_id
                       where p.status = 'approved' and pc.category_id = any(public.related_cats(x.category_id)) and pc.is_active
                         and p.user_id <> x.customer_id
                         and public.pro_avail_of(p.avail, p.pause_until, p.auto_resume) not in ('off', 'paused')
                         and not exists (select 1 from service_offers o where o.request_id = x.id and o.pro_id = p.user_id)
                         and not exists (select 1 from user_blocks b where (b.blocker = p.user_id and b.blocked = x.customer_id)
                                                                     or (b.blocker = x.customer_id and b.blocked = p.user_id)));
      if coalesce(array_length(v_pros, 1), 0) > 0 then
        perform public.notify_users(v_pros, '⏰ Qonşunuz hələ usta gözləyir',
          coalesce(v_cat, 'Xidmət') || ': ' || x.title || ' — hələ heç kim təklif verməyib',
          jsonb_build_object('screen', 'request', 'id', x.id, 'act', 'job'));
      end if;
      update service_requests set pro_renudged_at = now() where id = x.id;
      n_pro := n_pro + 1;
    end loop;
  end if;

  if public.auto_on('req_admin_alert') then
    for x in select r.* from service_requests r
              where r.status = 'open' and r.admin_alerted_at is null
                and r.created_at < now() - interval '24 hours' and r.created_at > now() - interval '72 hours'
                and not exists (select 1 from service_offers o where o.request_id = r.id and o.status in ('sent', 'accepted'))
              order by r.id limit 50
    loop
      select name into v_cat from service_categories where id = x.category_id;
      perform public.notify_users(array(select id from profiles where role in ('admin', 'superadmin') and status = 'active'),
        '🔎 24 saatdır cavabsız sorğu',
        coalesce(v_cat, 'Xidmət') || ': ' || x.title || ' — telefon kitabçasından usta tapıb yönləndirin',
        jsonb_build_object('screen', 'request', 'id', x.id, 'cat', 'admin_approvals'));
      update service_requests set admin_alerted_at = now() where id = x.id;
      n_adm := n_adm + 1;
    end loop;
  end if;

  return json_build_object('pros', n_pro, 'admins', n_adm);
end $$;

revoke execute on function public.req_followup_tick() from public, anon, authenticated;

do $$ begin
  perform cron.schedule('mida_req_followup', '*/30 * * * *', 'select public.req_followup_tick()');
exception when others then raise notice 'cron.schedule alınmadı: %', sqlerrm;
end $$;
