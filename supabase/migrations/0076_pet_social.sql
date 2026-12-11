-- 0076: Balaca sakinlər — baxış sayı, bəyənənlər, şərhlər (sahibi aça/bağlaya bilir)

alter table pets add column if not exists comments_off boolean not null default false;

-- kim baxıb (hər sakin bir dəfə sayılır; sahibin özü sayılmır)
create table if not exists pet_views (
  pet_id  bigint not null references pets(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (pet_id, user_id)
);
alter table pet_views enable row level security;

create table if not exists pet_comments (
  id         bigserial primary key,
  pet_id     bigint not null references pets(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  body       text not null check (length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists pet_comments_pet_idx on pet_comments(pet_id, created_at);
alter table pet_comments enable row level security;

-- pet_json: + views, comments, comments_off
create or replace function public.pet_json(p pets, p_full boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'species', p.species, 'breed', p.breed, 'sex', p.sex, 'born', p.born, 'color', p.color,
    'traits', p.traits, 'story', p.story, 'marks', p.marks, 'photos', p.photos, 'hidden', p.hidden, 'created_at', p.created_at,
    'star', coalesce(p.star_until > now(), false),
    'buddy', exists (select 1 from profiles o where o.id = p.owner_id and o.buddy_pet_id = p.id),
    'building', (select b.name from buildings b where b.id = p.building_id),
    'owner', public.pet_owner_json(p.owner_id),
    'mine', p.owner_id = auth.uid(),
    'likes', (select count(*) from pet_likes l where l.pet_id = p.id),
    'liked', exists (select 1 from pet_likes l where l.pet_id = p.id and l.user_id = auth.uid()),
    'views', (select count(*) from pet_views v where v.pet_id = p.id),
    'comments', (select count(*) from pet_comments c where c.pet_id = p.id),
    'comments_off', p.comments_off,
    'alert', (select a.id from pet_alerts a where a.pet_id = p.id and a.status in ('pending', 'active') order by a.id desc limit 1),
    'mate', case when p.mate_until > now() then jsonb_build_object('until', p.mate_until, 'note', p.mate_note, 'vax', p.mate_vax) end)
  || case when p_full and (p.owner_id = auth.uid() or coalesce(public.is_admin(), false))
          then jsonb_build_object('chip', p.chip, 'vaccine_at', p.vaccine_at) else '{}'::jsonb end;
$$;

-- profil açılanda: baxış qeyd et
create or replace function public.pet_view(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  insert into pet_views(pet_id, user_id)
  select p.id, auth.uid() from pets p where p.id = p_id and p.owner_id <> auth.uid()
  on conflict do nothing;
end $$;
grant execute on function public.pet_view(bigint) to authenticated;

-- yalnız sahibi: kim bəyənib
create or replace function public.pet_likers(p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from pets where id = p_id and (owner_id = auth.uid() or coalesce(public.is_admin(), false))) then
    raise exception 'İcazə yoxdur';
  end if;
  return coalesce((select json_agg(public.pet_owner_json(l.user_id) || jsonb_build_object('at', l.at) order by l.at desc)
                     from pet_likes l where l.pet_id = p_id), '[]'::json);
end $$;
grant execute on function public.pet_likers(bigint) to authenticated;

create or replace function public.pet_comments_list(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(jsonb_build_object(
      'id', c.id, 'body', c.body, 'created_at', c.created_at,
      'user', public.pet_owner_json(c.user_id),
      'mine', c.user_id = auth.uid(),
      'can_delete', c.user_id = auth.uid() or p.owner_id = auth.uid() or coalesce(public.is_admin(), false))
    order by c.created_at), '[]'::json)
  from pet_comments c join pets p on p.id = c.pet_id
  where c.pet_id = p_id and (not p.hidden or p.owner_id = auth.uid());
$$;
grant execute on function public.pet_comments_list(bigint) to authenticated;

create or replace function public.pet_comment_add(p_id bigint, p_body text) returns bigint
language plpgsql security definer set search_path = public as $$
declare p pets; nid bigint; b text := left(trim(coalesce(p_body, '')), 500);
begin
  if auth.uid() is null then raise exception 'Daxil olun'; end if;
  perform public.rl_hit('pcm_h', 20, 3600);
  select * into p from pets where id = p_id;
  if p.id is null or p.hidden then raise exception 'Tapılmadı'; end if;
  if p.comments_off and p.owner_id <> auth.uid() then raise exception 'Sahibi şərhləri bağlayıb'; end if;
  if length(b) = 0 then raise exception 'Şərh boşdur'; end if;
  insert into pet_comments(pet_id, user_id, body) values (p.id, auth.uid(), b) returning id into nid;
  if p.owner_id <> auth.uid() then
    perform public.notify_users(array[p.owner_id],
      case when (select lang from profiles where id = p.owner_id) = 'ru' then 'Новый комментарий: ' || p.name else p.name || ' üçün yeni şərh' end,
      left(coalesce((select split_part(full_name, ' ', 1) from profiles where id = auth.uid()), '') || ': ' || b, 120),
      jsonb_build_object('screen', 'pet', 'id', p.id));
  end if;
  return nid;
end $$;
grant execute on function public.pet_comment_add(bigint, text) to authenticated;

create or replace function public.pet_comment_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from pet_comments c using pets p
   where c.id = p_id and p.id = c.pet_id
     and (c.user_id = auth.uid() or p.owner_id = auth.uid() or coalesce(public.is_admin(), false));
  if not found then raise exception 'İcazə yoxdur'; end if;
end $$;
grant execute on function public.pet_comment_delete(bigint) to authenticated;

-- sahibi şərhləri açır / bağlayır
create or replace function public.pet_comments_set(p_id bigint, p_off boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update pets set comments_off = coalesce(p_off, false), updated_at = now() where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'İcazə yoxdur'; end if;
end $$;
grant execute on function public.pet_comments_set(bigint, boolean) to authenticated;
