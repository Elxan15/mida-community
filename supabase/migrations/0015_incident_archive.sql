-- 0015: problemlər həmişəlik silinmir — arxivə düşür, kim/nə vaxt jurnala yazılır.
-- Tətbiqdəki "Sil" düyməsi (incidents.delete) dəyişmədən işləyir: trigger silməni arxivə çevirir.

alter table incidents drop constraint if exists incidents_status_check;
alter table incidents add constraint incidents_status_check
  check (status = any (array['pending', 'active', 'resolved', 'rejected', 'archived']));
alter table incidents add column if not exists archived_at timestamptz;
alter table incidents add column if not exists archived_by uuid;
alter table incidents add column if not exists archived_from text;

-- arxivdəkiləri yalnız admin görür
drop policy if exists incidents_read on incidents;
create policy incidents_read on incidents for select using (
  public.is_admin() or (
    status <> 'archived' and (
      status in ('active', 'resolved')
      or created_by = auth.uid()
      or exists (select 1 from incident_reports r where r.incident_id = incidents.id and r.user_id = auth.uid()))));

create or replace function public.incident_soft_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- həqiqi silmə yalnız bilərəkdən: set local mida.hard_delete = '1'
  if current_setting('mida.hard_delete', true) = '1' then return old; end if;
  if old.status = 'archived' then return null; end if;
  update incidents set archived_from = old.status, status = 'archived', archived_at = now(), archived_by = auth.uid()
   where id = old.id;
  insert into admin_log(admin_id, action, target, details)
  values (auth.uid(), 'incident_archive', old.id::text,
          jsonb_build_object('title', coalesce(old.title, left(old.note, 90)), 'kind', old.kind,
                             'status', old.status, 'reports', old.confirm_count));
  return null; -- silmə ləğv olunur
end $$;
drop trigger if exists incident_soft_delete on incidents;
create trigger incident_soft_delete before delete on incidents
  for each row execute function public.incident_soft_delete();

-- arxivdən geri qaytarmaq (admin)
create or replace function public.incident_unarchive(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v incidents;
begin
  if not public.is_admin() then raise exception 'Yalnız admin'; end if;
  select * into v from incidents where id = p_id;
  if v.id is null or v.status <> 'archived' then raise exception 'Arxivdə deyil'; end if;
  update incidents set status = coalesce(archived_from, 'resolved'), archived_at = null, archived_by = null, archived_from = null
   where id = p_id;
  insert into admin_log(admin_id, action, target, details)
  values (auth.uid(), 'incident_unarchive', p_id::text, jsonb_build_object('title', v.title));
end $$;
grant execute on function public.incident_unarchive(bigint) to authenticated;
