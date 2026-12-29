-- A deleted store leaves every list, but its row stays because past attendance and pay refer to it.
alter table public.locations add column deleted_at timestamptz;

-- A device at a deleted store can't record, even if it was set up at the same moment.
create or replace function private.kiosk(p_token text) returns public.kiosks
language sql stable security definer set search_path = '' as $$
  select k from public.kiosks k
  where k.token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex') and k.revoked_at is null
    and exists (select 1 from public.locations l where l.id = k.location_id and l.deleted_at is null);
$$;

-- Returns how many people are still timed in there. The store is only deleted when that is 0.
create function public.delete_store(p_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare working integer;
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform 1 from public.locations where id = p_id and deleted_at is null for update;
  if not found then return 0; end if;
  select count(*) into working from public.employees e, private.attendance_state(e.id) s
    where e.status = 'active' and s.next_kind = 'out' and private.last_store(e.id) = p_id;
  if working > 0 then return working; end if;
  update public.kiosks set revoked_at = now() where location_id = p_id and revoked_at is null;
  update public.employees set location_id = null where location_id = p_id;
  update public.locations set deleted_at = now() where id = p_id;
  return 0;
end;
$$;

-- Adding a deleted store's name again brings it back, with its past records.
create function public.restore_store(p_name text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.locations set deleted_at = null where name = p_name and deleted_at is not null;
  return found;
end;
$$;
revoke all on function public.delete_store(uuid), public.restore_store(text) from public, anon;
grant execute on function public.delete_store(uuid), public.restore_store(text) to authenticated;
