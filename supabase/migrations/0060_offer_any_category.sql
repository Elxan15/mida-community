-- 0060: usta bacardığı işə öz növündə olmasa da təklif verə bilsin (müştəri qəbul edib-etməməyə özü qərar verir)
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.make_offer'::regproc);
  n := replace(d, 'if r.target_pro is null and not public.is_pro_in(r.category_id) then raise exception', 'if r.target_pro is null and not public.is_approved_pro() then raise exception');
  if n = d then raise exception 'make_offer dəyişmədi'; end if;
  execute n;
end $$;
notify pgrst, 'reload schema';
