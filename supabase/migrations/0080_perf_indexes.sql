-- 0080: sürət — xarici açarlara indeks, təkrar indeksi sil
drop index if exists public.notifications_user_at_idx;  -- notifications_user_idx ilə eynidir

-- indeksi olmayan bütün xarici açarlara (ilk sütun) indeks
do $$
declare r record; v_name text;
begin
  for r in
    select c.conrelid::regclass as tbl, cl.relname as tname, a.attname as col
      from pg_constraint c
      join pg_class cl on cl.oid = c.conrelid
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.connamespace = 'public'::regnamespace
       and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
  loop
    v_name := left(r.tname || '_' || r.col || '_fkx', 63);
    execute format('create index if not exists %I on %s (%I)', v_name, r.tbl, r.col);
  end loop;
end $$;
