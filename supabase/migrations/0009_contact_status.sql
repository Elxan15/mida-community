-- Kimin adını görürəm, nömrəsini yox → "Nömrə istə": əlaqə vəziyyəti
create or replace function public.contact_status(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'name', p.full_name,
    'avatar', p.avatar_url,
    'building', case when not p.hide_address then b.name end,
    'phone', case when not p.hide_phone or public.is_admin()
                    or exists (select 1 from contact_requests c where c.status = 'accepted'
                                 and ((c.from_id = auth.uid() and c.to_id = p.id) or (c.from_id = p.id and c.to_id = auth.uid())))
                  then p.phone end,
    'pending_out', exists (select 1 from contact_requests c where c.from_id = auth.uid() and c.to_id = p.id and c.status = 'pending'),
    'pending_in', (select c.id from contact_requests c where c.from_id = p.id and c.to_id = auth.uid() and c.status = 'pending' limit 1),
    'me', p.id = auth.uid())
  from profiles p left join buildings b on b.id = p.building_id
  where p.id = p_user and auth.uid() is not null;
$$;
grant execute on function public.contact_status(uuid) to authenticated;
grant execute on function public.ask_contact(uuid, text), public.answer_contact(bigint, boolean), public.my_contacts() to authenticated;
