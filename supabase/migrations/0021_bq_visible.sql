-- 0021: "Binamdan soruş" — yalnız öz binanızın sualları; bağlanmış suallar 12 saatdan sonra gizlənir
-- (admin də bu siyahıda yalnız öz binasını görür; hamısı Admin → "Kim nə etdi"-dədir)
drop policy if exists bq_read on building_questions;
create policy bq_read on building_questions for select using (
  (
    building_id = (select building_id from profiles where id = auth.uid())
    or (select building_id from profiles where id = auth.uid()) = any(coalesce(building_ids, '{}'::int[]))
    or author_id = auth.uid()
  )
  and (closes_at > now() - interval '12 hours' or (author_id = auth.uid() and closes_at > now() - interval '3 days'))
);
