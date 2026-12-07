-- 0042: admin paylaşımı «📣 Vacib» — bildiriş hamıya gedir (İcma bildirişlərini söndürənlərə də)
alter table posts add column if not exists urgent boolean not null default false;
alter table profiles add column if not exists is_demo boolean not null default false;

create or replace function public.guard_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  if tg_op = 'INSERT' then
    if not public.is_admin() and not public.is_sys() then
      select * into me from profiles where id = auth.uid();
      new.author_id := auth.uid(); new.pinned := false; new.helper_id := null;
      new.likes_count := 0; new.comments_count := 0;
      new.status := case when public.auto_on('post_approval') then 'pending' else 'active' end;
      -- bonus dükanından alınmış «təsdiqsiz paylaşım» bileti
      if new.status = 'pending' and coalesce(me.skip_tickets, 0) > 0 then
        perform public.sys_on();
        update profiles set skip_tickets = skip_tickets - 1 where id = me.id;
        new.status := 'active';
      end if;
      new.mod_note := null; new.reviewed_by := null; new.reviewed_at := null; new.urgent := false;
      new.area_id := coalesce(new.area_id, me.area_id); new.building_id := coalesce(new.building_id, me.building_id);
      if me.is_demo then new.status := 'pending'; end if;
    end if;
  else
    if not public.is_admin() and not public.is_sys() then
      new.author_id := old.author_id; new.pinned := old.pinned; new.helper_id := old.helper_id;
      new.likes_count := old.likes_count; new.comments_count := old.comments_count; new.kind := old.kind;
      new.mod_note := old.mod_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
      new.pinned_until := old.pinned_until; new.urgent := old.urgent;
      if new.status in ('hidden', 'active') and old.status in ('hidden', 'pending') then new.status := old.status; end if;
      if new.status = 'hidden' then new.status := old.status; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

create or replace function public.post_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid[]; v_cx int; v_who text; v_title text; v_body text;
begin
  if new.status <> 'active' then return null; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return null; end if;
  if tg_op = 'UPDATE' and old.status <> 'pending' then return null; end if;
  select complex_id into v_cx from profiles where id = new.author_id;
  v_who := coalesce(public.first_name_of(new.author_id), 'Qonşunuz');
  v := array(select id from profiles where status = 'active' and id <> new.author_id
              and (v_cx is null or complex_id is null or complex_id = v_cx)
              and (new.urgent or new.kind <> 'komek' or new.area_id is null or area_id = new.area_id));
  v_title := case when new.urgent then '📣 Vacib: ' || coalesce(nullif(new.title, ''), 'icma elanı') else case new.kind
    when 'komek' then '🤝 Qonşuya kömək lazımdır'
    when 'itdi' then '🔎 İtib: ' || coalesce(nullif(new.title, ''), 'əşya')
    when 'tapildi' then '✅ Tapılıb: ' || coalesce(nullif(new.title, ''), 'əşya')
    when 'paylas' then '🎁 ' || v_who || ' paylaşma rəfinə qoydu'
    else '💬 ' || v_who || ' icmada yazdı' end end;
  v_body := left(coalesce(case when new.kind in ('itdi', 'tapildi') or new.urgent then nullif(new.body, '') end,
                          nullif(new.title, ''), new.body, ''), 180);
  perform public.notify_users(v, v_title, v_body, jsonb_build_object('screen', 'post', 'id', new.id, 'cat', case when new.urgent then 'system' else 'community' end));
  return null;
end $$;
