-- Təhlükəsizlik: qeydiyyatda telefon nömrəsinə görə avtomatik superadmin verilməsi ləğv edilir.
-- Mövcud admin hesablarına toxunulmur; yeni admin yalnız admin paneldən təyin olunur.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); v_phone text; v_b int; v_a int; v_u text; v_bt text;
begin
  v_phone := coalesce(m->>'phone', split_part(new.email, '@', 1));
  v_b := nullif(m->>'building_id', '')::int;
  v_a := coalesce(nullif(m->>'area_id', '')::int, (select area_id from buildings where id = v_b));
  v_u := nullif(trim(coalesce(m->>'username', '')), '');
  if v_u is not null and (v_u !~ '^[a-zA-Z0-9_.]{3,20}$' or exists (select 1 from profiles where lower(username) = lower(v_u))) then v_u := null; end if;
  v_bt := case when v_b is null then nullif(left(trim(coalesce(m->>'building_text', '')), 60), '') end;
  insert into profiles (id, full_name, phone, complex_id, area_id, building_id, building, building_text, apartment,
                        is_resident, is_owner, hide_phone, hide_address, role, username, lang)
  values (
    new.id, trim(coalesce(m->>'full_name', '')), v_phone,
    coalesce(nullif(m->>'complex_id', '')::int, 1), v_a, v_b,
    coalesce((select number from buildings where id = v_b), v_bt), v_bt,
    nullif(m->>'apartment', ''),
    coalesce((m->>'is_resident')::boolean, true),
    coalesce((m->>'is_owner')::boolean, false),
    coalesce((m->>'hide_phone')::boolean, false),
    coalesce((m->>'hide_address')::boolean, false),
    'resident',
    v_u, case when m->>'lang' = 'ru' then 'ru' else 'az' end
  );
  if v_bt is not null then
    begin
      perform public.notify_admins('🏢 Siyahıda olmayan bina', trim(coalesce(m->>'full_name', '')) || ': "' || v_bt || '" — ' ||
        coalesce((select name from areas where id = v_a), 'ərazi seçilməyib'), jsonb_build_object('screen', 'admin_buildings'));
    exception when others then null;
    end;
  end if;
  return new;
end $function$;
