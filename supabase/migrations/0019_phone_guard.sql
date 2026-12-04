-- 0019: iPhone klaviaturası telefon nömrəsini təklif edir — səhvən başlıq/sual kimi göndərilməsin
create or replace function public.looks_like_phone(t text) returns boolean
language sql immutable as $$
  select coalesce(trim(t), '') ~ '^\+?[0-9][0-9 ()\-]{6,}$';
$$;

create or replace function public.guard_phone_incident() returns trigger
language plpgsql as $$
begin
  if public.looks_like_phone(new.title) then
    raise exception 'Başlıqda telefon nömrəsi var — problemi sözlə yazın';
  end if;
  return new;
end $$;

create or replace function public.guard_phone_question() returns trigger
language plpgsql as $$
begin
  if public.looks_like_phone(new.question) then
    raise exception 'Sual yerinə telefon nömrəsi yazılıb — sualı sözlə yazın';
  end if;
  return new;
end $$;

drop trigger if exists guard_phone_text on incidents;
create trigger guard_phone_text before insert or update of title on incidents
  for each row execute function public.guard_phone_incident();
drop trigger if exists guard_phone_text on building_questions;
create trigger guard_phone_text before insert or update of question on building_questions
  for each row execute function public.guard_phone_question();

-- "Məndə də"-ni geri almaq (səhvən toxunuş). Son səs gedirsə — problem arxivə düşür (admin geri qaytara bilər)
create or replace function public.unconfirm_incident(p_id bigint) returns int
language plpgsql security definer set search_path = public as $$
declare c int; st text;
begin
  if auth.uid() is null then raise exception 'Giriş edin'; end if;
  delete from incident_reports where incident_id = p_id and user_id = auth.uid() and type = 'down';
  if not found then raise exception 'Bu problemə səsiniz yoxdur'; end if;
  perform public.sys_on();
  update incidents set confirm_count = greatest(0, confirm_count - 1) where id = p_id
    returning confirm_count, status into c, st;
  if c = 0 and st in ('pending', 'active') then
    update incidents set status = 'archived', archived_at = now(), archived_from = st where id = p_id;
  end if;
  return c;
end $$;
revoke execute on function public.unconfirm_incident(bigint) from public, anon;
grant execute on function public.unconfirm_incident(bigint) to authenticated;
