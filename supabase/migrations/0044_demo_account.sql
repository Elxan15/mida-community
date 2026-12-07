-- 0044: mağaza yoxlama (demo) hesabı — Google robotu / Apple yoxlayıcısı real sakinlərə heç nə göndərə bilməsin
alter table profiles add column if not exists is_demo boolean not null default false;

-- is_demo yalnız admin tərəfindən dəyişdirilir
create or replace function public.guard_demo_col() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and not public.is_sys() then
    if tg_op = 'INSERT' then new.is_demo := false; else new.is_demo := old.is_demo; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_demo_col_trg on profiles;
create trigger guard_demo_col_trg before insert or update on profiles for each row execute function public.guard_demo_col();

-- demo hesabın hərəkəti ilə yaranan bildiriş yalnız özünə gedir (real sakinlərə yox)
create or replace function public.notify_users(p_users uuid[], p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int; v_cat text := public.notif_cat(coalesce(p_data, '{}'::jsonb));
begin
  if auth.uid() is not null and exists (select 1 from profiles where id = auth.uid() and is_demo) then
    p_users := array(select u from unnest(p_users) u where u = auth.uid());
  end if;
  insert into notifications(user_id, title, body, data)
    select distinct u, p_title, coalesce(p_body, ''), coalesce(p_data, '{}'::jsonb)
      from unnest(p_users) u
      join profiles p on p.id = u and p.status = 'active'
     where u is not null
       and (v_cat in ('system','contact','bonus') or coalesce((p.notif_prefs->>v_cat)::boolean, true));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.notify_users(uuid[], text, text, jsonb) from public, anon, authenticated;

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
      new.mod_note := null; new.reviewed_by := null; new.reviewed_at := null;
      new.area_id := coalesce(new.area_id, me.area_id); new.building_id := coalesce(new.building_id, me.building_id);
      -- mağaza yoxlama hesabı: yazısı heç vaxt avtomatik dərc olunmur
      if me.is_demo then new.status := 'pending'; end if;
    end if;
  else
    if not public.is_admin() and not public.is_sys() then
      new.author_id := old.author_id; new.pinned := old.pinned; new.helper_id := old.helper_id;
      new.likes_count := old.likes_count; new.comments_count := old.comments_count; new.kind := old.kind;
      new.mod_note := old.mod_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
      new.pinned_until := old.pinned_until;
      if new.status in ('hidden', 'active') and old.status in ('hidden', 'pending') then new.status := old.status; end if;
      if new.status = 'hidden' then new.status := old.status; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

-- demo hesabın heyvanı qalereyada görünmür
create or replace function public.trg_pet_demo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.owner_id and is_demo) then new.hidden := true; end if;
  return new;
end $$;
drop trigger if exists pet_demo_trg on pets;
create trigger pet_demo_trg before insert or update on pets for each row execute function public.trg_pet_demo();
