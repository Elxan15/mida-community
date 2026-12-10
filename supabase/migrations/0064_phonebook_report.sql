-- 0064: telefon kitabçası hesabatı — kim hansı nömrəyə zəng edib / WhatsApp yazıb
create table if not exists public.phonebook_calls (
  id bigserial primary key,
  caller uuid not null references profiles(id) on delete cascade,
  entry_id int not null references phonebook(id) on delete cascade,
  kind text not null check (kind in ('call', 'whatsapp')),
  created_at timestamptz not null default now()
);
create index if not exists phonebook_calls_at on public.phonebook_calls(created_at desc);
alter table public.phonebook_calls enable row level security;
drop policy if exists pbc_admin on public.phonebook_calls;
create policy pbc_admin on public.phonebook_calls for select using (public.is_admin());

create or replace function public.log_phonebook_call(p_entry int, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_kind not in ('call', 'whatsapp') then return; end if;
  if exists (select 1 from phonebook_calls where caller = auth.uid() and entry_id = p_entry and kind = p_kind and created_at > now() - interval '10 minutes') then return; end if;
  insert into phonebook_calls(caller, entry_id, kind) select auth.uid(), p_entry, p_kind where exists (select 1 from phonebook where id = p_entry);
end $$;
grant execute on function public.log_phonebook_call(int, text) to authenticated;

create or replace function public.admin_phonebook_report(p_days int default 30) returns json
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 3650)));
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  return json_build_object(
    'total', (select count(*) from phonebook_calls where created_at >= since),
    'top', coalesce((select json_agg(row_to_json(t) order by t.n desc) from (
      select e.id, e.name, count(*) n, count(*) filter (where k.kind = 'call') calls, count(*) filter (where k.kind = 'whatsapp') wa
        from phonebook_calls k join phonebook e on e.id = k.entry_id where k.created_at >= since
       group by e.id, e.name order by count(*) desc limit 50) t), '[]'::json),
    'recent', coalesce((select json_agg(row_to_json(t) order by t.created_at desc) from (
      select k.id, k.kind, k.created_at, a.id caller_id, a.full_name caller, e.id entry_id, e.name entry
        from phonebook_calls k join profiles a on a.id = k.caller join phonebook e on e.id = k.entry_id
       where k.created_at >= since order by k.created_at desc limit 300) t), '[]'::json));
end $$;
grant execute on function public.admin_phonebook_report(int) to authenticated;
notify pgrst, 'reload schema';
