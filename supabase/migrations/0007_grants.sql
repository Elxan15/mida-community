-- Yeni cədvəllərə tətbiq istifadəçisi üçün icazə (RLS qaydaları qorumağa davam edir).
-- Səbəb: 0003+ miqrasiyalarda yaradılan cədvəllərə "authenticated" üçün GRANT verilməmişdi,
-- ona görə tətbiqdəki birbaşa sorğular boş qayıdırdı (partnyor müraciətləri, kitabça təklifləri...).
do $$ declare r record; begin
  for r in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.relname);
  end loop;
end $$;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
