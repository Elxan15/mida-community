-- 0061: Mesajlar süzgəci üçün söhbət növü: service (sorğu/təklif və ya usta), order (dükan/partnyor, rezerv), personal
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.my_chats'::regproc);
  n := replace(d, '''pending'', not public.conv_accepted(c) and c.started_by = auth.uid()) x',
    '''pending'', not public.conv_accepted(c) and c.started_by = auth.uid(),
             ''kind'', case
               when exists (select 1 from messages m where m.conv_id = c.id and m.kind = ''reserve'')
                 or exists (select 1 from places p where p.owner_id = o.id and p.is_partner) then ''order''
               when o.is_pro or exists (select 1 from messages m where m.conv_id = c.id and (m.request_id is not null or m.kind in (''request'', ''offer'', ''slot'', ''meet''))) then ''service''
               else ''personal'' end) x');
  if n = d then raise exception 'my_chats dəyişmədi'; end if;
  execute n;
end $$;
notify pgrst, 'reload schema';
