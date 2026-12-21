-- Rezerv vaxtları hamıya görünsün (kim tutduğu yox — yalnız tutulmuş vaxt), boş vaxtı seçmək asan olsun.
create or replace function public.mod_visible(m public.mod_items) returns boolean
language sql stable security definer set search_path = public as $$
  select public.module_on(m.module) and (
    public.is_admin() or m.author_id = auth.uid() or m.target_id = auth.uid()
    or (m.module in ('group_buy', 'lost_found', 'skills') and m.status not in ('hidden', 'rejected'))
    or (m.module = 'booking' and m.status in ('requested', 'approved') and m.ends_at > now())
  );
$$;
