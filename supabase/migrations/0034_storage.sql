-- Yaddaş: silinən elan/paylaşım/şəkillərin faylları avtomatik silinsin

-- admin hər faylı silə bilsin (sahib öz faylını onsuz da silə bilir)
drop policy if exists "uploads_delete_admin" on storage.objects;
create policy "uploads_delete_admin" on storage.objects for delete to authenticated
  using (bucket_id = 'uploads' and public.is_admin());

create table if not exists storage_trash (
  path   text primary key,
  at     timestamptz not null default now(),
  reason text
);
alter table storage_trash enable row level security;

-- public URL → storage yolu (həm böyük, həm kiçik nüsxə)
create or replace function public.trash_urls(p_urls text[], p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare u text; p text;
begin
  foreach u in array coalesce(p_urls, '{}'::text[]) loop
    continue when u is null or position('/object/public/uploads/' in u) = 0;
    p := split_part(split_part(u, '/object/public/uploads/', 2), '?', 1);
    continue when p = '';
    insert into storage_trash(path, reason) values (p, p_reason) on conflict do nothing;
    if p like '%.m.jpg' then
      insert into storage_trash(path, reason) values (replace(p, '.m.jpg', '.t.jpg'), p_reason) on conflict do nothing;
    end if;
  end loop;
end $$;

-- köhnədə olub yenidə olmayan şəkillər zibilə
create or replace function public.trg_trash_files() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb := to_jsonb(old); n jsonb := case when tg_op = 'UPDATE' then to_jsonb(new) else '{}'::jsonb end;
        col text; olds text[] := '{}'; news text[] := '{}';
begin
  foreach col in array tg_argv loop
    if jsonb_typeof(o -> col) = 'array' then olds := olds || array(select jsonb_array_elements_text(o -> col));
    elsif o ->> col is not null then olds := olds || (o ->> col); end if;
    if jsonb_typeof(n -> col) = 'array' then news := news || array(select jsonb_array_elements_text(n -> col));
    elsif n ->> col is not null then news := news || (n ->> col); end if;
  end loop;
  perform public.trash_urls(array(select x from unnest(olds) x where not (x = any(news))), tg_table_name);
  return null;
end $$;

do $$
declare t record;
begin
  for t in select * from (values
    ('listings', 'photos'), ('posts', 'photo_url'), ('announcements', 'photo_url'), ('incidents', 'photo_url'),
    ('events', 'cover_url'), ('event_comments', 'photo_url'), ('menu_items', 'photo'),
    ('service_requests', 'photo_url,photos,finish_photos'), ('places', 'image_url,photos'), ('pros', 'portfolio'),
    ('profiles', 'avatar_url'), ('partner_applications', 'photo')
  ) v(tbl, cols) loop
    execute format('drop trigger if exists trash_files on %I', t.tbl);
    execute format('create trigger trash_files after delete or update on %I for each row execute function public.trg_trash_files(%s)',
                   t.tbl, (select string_agg(quote_literal(c), ',') from unnest(string_to_array(t.cols, ',')) c));
  end loop;
end $$;

-- silinəcək fayllar: admin hamısını, sakin yalnız öz qovluğunu götürür (hələ istifadədə olanları çıxarır)
create or replace function public.storage_trash_take(p_limit int default 100) returns text[]
language plpgsql security definer set search_path = public as $$
declare v text[]; refs text;
begin
  if auth.uid() is null then return '{}'; end if;
  select array_agg(path) into v from (
    select path from storage_trash
     where (public.is_admin() or path like auth.uid()::text || '/%')
     order by at limit least(coalesce(p_limit, 100), 500)) x;
  if v is null then return '{}'; end if;
  -- təhlükəsizlik: başqa yerdə hələ istifadə olunursa silmə
  delete from storage_trash t where t.path = any(v) and (
       exists (select 1 from listings where photos::text like '%' || replace(t.path, '.t.jpg', '.m.jpg') || '%')
    or exists (select 1 from posts where photo_url like '%' || replace(t.path, '.t.jpg', '.m.jpg'))
    or exists (select 1 from announcements where photo_url like '%' || replace(t.path, '.t.jpg', '.m.jpg'))
    or exists (select 1 from places where image_url like '%' || replace(t.path, '.t.jpg', '.m.jpg') or photos::text like '%' || replace(t.path, '.t.jpg', '.m.jpg') || '%')
    or exists (select 1 from profiles where avatar_url like '%' || replace(t.path, '.t.jpg', '.m.jpg'))
    or exists (select 1 from messages where photos::text like '%' || replace(t.path, '.t.jpg', '.m.jpg') || '%'));
  select array_agg(path) into v from storage_trash where path = any(v);
  return coalesce(v, '{}');
end $$;
grant execute on function public.storage_trash_take(int) to authenticated;

create or replace function public.storage_trash_done(p_paths text[]) returns void
language sql security definer set search_path = public as $$
  delete from storage_trash where path = any(p_paths) and (public.is_admin() or path like auth.uid()::text || '/%');
$$;
grant execute on function public.storage_trash_done(text[]) to authenticated;
CREATE OR REPLACE FUNCTION public.admin_unused_files()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
declare refs text; r json;
begin
  if not public.is_admin() then raise exception 'İcazə yoxdur'; end if;
  select string_agg(x, ' ') into refs from (
    select image_url x from places union all
    select unnest(photos) from places union all
    select avatar_url from profiles union all
    select photo_url from announcements union all
    select unnest(photos) from listings union all
    select photo_url from service_requests union all
    select unnest(photos) from service_requests union all
    select unnest(finish_photos) from service_requests union all
    select unnest(photos) from messages where deleted_at is null union all
    select photo_url from incidents union all
    select photo_url from posts union all
    select photo from partner_applications union all
    select data->>'image' from notifications union all
    select value from app_settings union all
    select cover_url from events union all
    select photo_url from event_comments union all
    select photo from menu_items union all
    select voice_url from orders union all
    select unnest(portfolio) from pros union all
    select path from storage_trash
  ) z where x is not null;
  select json_build_object(
    'files', coalesce(json_agg(json_build_object('name', o.name, 'size', coalesce((o.metadata->>'size')::bigint, 0), 'at', o.created_at)
                 order by o.created_at), '[]'::json),
    'bytes', coalesce(sum(coalesce((o.metadata->>'size')::bigint, 0)), 0),
    'total', (select count(*) from storage.objects where bucket_id = 'uploads'),
    'total_bytes', (select coalesce(sum(coalesce((metadata->>'size')::bigint, 0)), 0) from storage.objects where bucket_id = 'uploads'))
  into r
  from storage.objects o
  where o.bucket_id = 'uploads' and o.created_at < now() - interval '1 day'
    and position(o.name in coalesce(refs, '')) = 0
    and position(replace(o.name, '.t.jpg', '.m.jpg') in coalesce(refs, '')) = 0;
  return r;
end $function$

;
