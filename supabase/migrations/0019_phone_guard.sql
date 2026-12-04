-- 0019: iPhone klaviaturası telefon nömrəsini təklif edir — səhvən başlıq/sual kimi göndərilməsin
create or replace function public.looks_like_phone(t text) returns boolean
language sql immutable as $$
  select coalesce(trim(t), '') ~ '^\+?[0-9][0-9 ()\-]{6,}$';
$$;

create or replace function public.guard_phone_text() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'incidents' and public.looks_like_phone(new.title) then
    raise exception 'Başlıqda telefon nömrəsi var — problemi sözlə yazın';
  end if;
  if tg_table_name = 'building_questions' and public.looks_like_phone(new.question) then
    raise exception 'Sual yerinə telefon nömrəsi yazılıb — sualı sözlə yazın';
  end if;
  return new;
end $$;

drop trigger if exists guard_phone_text on incidents;
create trigger guard_phone_text before insert or update of title on incidents
  for each row execute function public.guard_phone_text();
drop trigger if exists guard_phone_text on building_questions;
create trigger guard_phone_text before insert or update of question on building_questions
  for each row execute function public.guard_phone_text();
