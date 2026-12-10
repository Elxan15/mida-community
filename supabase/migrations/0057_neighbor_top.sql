-- 0057: qonşu reytinqi (ana ekranda böyük «Həftənin qonşusu» kartı əvəzinə — profil → «Qonşu reytinqi», 1-2-3 tac)
create or replace function public.neighbor_top(p_days int default 7)
returns json language sql stable security definer set search_path = public as $$
  with s as (
    select n.*, row_number() over (order by n.score desc, n.helps desc, n.reports desc, n.user_id) as rk
      from public.neighbor_scores(now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 365))), now()) n
     where n.score > 0
  )
  select json_build_object(
    'top', coalesce((select json_agg(json_build_object('rank', s.rk, 'user_id', s.user_id, 'name', p.full_name, 'avatar', p.avatar_url,
              'building', case when p.hide_address then null else (select name from buildings where id = p.building_id) end,
              'score', round(s.score), 'reports', s.reports, 'confirms', s.confirms, 'helps', s.helps, 'comments', s.comments) order by s.rk)
            from s join profiles p on p.id = s.user_id where s.rk <= 20), '[]'::json),
    'me', (select json_build_object('rank', s.rk, 'score', round(s.score)) from s where s.user_id = auth.uid()),
    'total', (select count(*) from s));
$$;
grant execute on function public.neighbor_top(int) to authenticated;
notify pgrst, 'reload schema';
