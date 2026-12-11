-- 0074: telefon kitabçasının keyfiyyəti — asistan yaxşı tapsın deyə: xidmət növü, izah, təkrar nömrələr

-- hər nömrə üçün problemlər + xidmət növü təklifi (ad/izah sözləri → xidmət kateqoriyası və sinonimlər)
create or replace function public.admin_pb_quality() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  return coalesce((select json_agg(x order by x.score desc, x.name) from (
    select b.id, b.name, b.phone, b.description, c.name cat, sc.name svc, b.service_category_id svc_id,
           (b.service_category_id is null) no_svc,
           (length(coalesce(trim(b.description), '')) < 8) no_desc,
           (select count(*) from phonebook b2 where b2.is_active and b2.id <> b.id
              and right(regexp_replace(b2.phone, '\D', '', 'g'), 9) = right(regexp_replace(b.phone, '\D', '', 'g'), 9)) dup,
           sug.id sug_id, sug.name sug_name,
           ((b.service_category_id is null)::int * 2 + (length(coalesce(trim(b.description), '')) < 8)::int) score
      from phonebook b
      left join phonebook_categories c on c.id = b.category_id
      left join service_categories sc on sc.id = b.service_category_id
      left join lateral (
        -- ad + izah + sinonim mənaları içində xidmət növünün adı keçirsə
        select s.id, s.name from service_categories s
         where public.ai_norm(b.name || ' ' || coalesce(b.description, '') || ' ' || coalesce(c.name, '') || ' ' ||
                 coalesce((select string_agg(y.means, ' ') from ai_synonyms y
                            where position(public.ai_norm(y.word) in public.ai_norm(b.name || ' ' || coalesce(b.description, ''))) > 0), ''))
               ~ ('\m' || left(public.ai_norm(s.name), greatest(4, length(public.ai_norm(s.name)) - 2)))
         order by length(s.name) desc limit 1
      ) sug on b.service_category_id is null
     where b.is_active
       and (b.service_category_id is null or length(coalesce(trim(b.description), '')) < 8
            or exists (select 1 from phonebook b2 where b2.is_active and b2.id <> b.id
                        and right(regexp_replace(b2.phone, '\D', '', 'g'), 9) = right(regexp_replace(b.phone, '\D', '', 'g'), 9)))
     limit 500) x), '[]'::json);
end $$;
grant execute on function public.admin_pb_quality() to authenticated;

create or replace function public.admin_pb_fix(p_id bigint, p_svc int, p_desc text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  update phonebook set service_category_id = coalesce(p_svc, service_category_id),
                       description = coalesce(nullif(trim(coalesce(p_desc, '')), ''), description)
   where id = p_id;
  perform public.log_admin('pb_fix', p_id::text, jsonb_build_object('svc', p_svc));
end $$;
grant execute on function public.admin_pb_fix(bigint, int, text) to authenticated;
