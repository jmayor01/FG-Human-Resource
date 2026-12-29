-- Someone still timed in at one store can time in at another. That ends the first shift at the
-- same moment, so nobody has two open shifts and no hours are lost or counted twice.

-- The store where an employee's last record was made.
create function private.last_store(p_employee_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.location_id from public.attendance a
    where a.employee_id = p_employee_id and a.voided_at is null
    order by a.happened_at desc, a.created_at desc limit 1;
$$;
revoke all on function private.last_store(uuid) from public;

create or replace function private.start_scan(k public.kiosks, p_employee_id uuid, p_method text, p_distance real,
  p_authorized_by uuid default null, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  scan uuid;
  state record;
begin
  delete from private.scans where created_at < now() - interval '1 day';
  insert into private.scans (kiosk_id, employee_id, method, face_distance, authorized_by, reason)
    values (k.id, p_employee_id, p_method, p_distance, p_authorized_by, p_reason) returning id into scan;
  select * into state from private.attendance_state(p_employee_id);
  return (select jsonb_build_object(
      'scanId', scan,
      'name', e.first_name || ' ' || e.last_name,
      'lastKind', state.last_kind,
      'lastAt', state.last_at,
      'suggest', state.next_kind,
      'wait', state.wait,
      'missedOut', state.missed_out,
      -- The other store they are still timed in at.
      'openAt', (select l.name from public.locations l
        where state.next_kind = 'out' and l.id = private.last_store(e.id) and l.id <> k.location_id))
    from public.employees e where e.id = p_employee_id);
end;
$$;

create or replace function public.kiosk_record(p_token text, p_scan_id uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  s private.scans;
  state record;
  old_store uuid;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  update private.scans set used_at = now()
    where id = p_scan_id and kiosk_id = k.id and used_at is null and created_at > now() - interval '1 minute'
    returning * into s;
  if s.id is null then return jsonb_build_object('error', 'expired'); end if;
  -- One at a time per employee, so two devices cannot both pass the check below.
  perform 1 from public.employees where id = s.employee_id and status = 'active' for update;
  if not found then return jsonb_build_object('error', 'expired'); end if;

  select * into state from private.attendance_state(s.employee_id);
  old_store := private.last_store(s.employee_id);
  if state.wait or p_kind is null
    or (p_kind = 'move' and (state.next_kind <> 'out' or old_store = k.location_id))
    or (p_kind <> 'move' and p_kind <> state.next_kind) then
    return jsonb_build_object('error', 'duplicate', 'at', state.last_at);
  end if;

  -- The PIN is spent here, not when typed, so cancelling doesn't waste it.
  if s.method = 'pin' then
    update private.override_pins o set used_at = now()
      from public.staff st
      where o.user_id = s.authorized_by and st.user_id = o.user_id and st.disabled_at is null
        and o.used_at is null and o.expires_at > now() - interval '1 minute';
    if not found then return jsonb_build_object('error', 'expired'); end if;
  end if;

  if p_kind = 'move' then
    insert into public.attendance
        (employee_id, kind, location_id, kiosk_id, method, face_distance, authorized_by, reason)
      select s.employee_id, 'out', old_store, k.id, s.method, s.face_distance, s.authorized_by,
        concat_ws('. ', s.reason, 'Moved to ' || l.name)
      from public.locations l where l.id = k.location_id;
  end if;
  -- Both records of a move have the same time, so created_at has to keep them in order.
  insert into public.attendance
      (employee_id, kind, location_id, kiosk_id, method, face_distance, authorized_by, reason, created_at)
    values (s.employee_id, case p_kind when 'move' then 'in' else p_kind end, k.location_id, k.id, s.method, s.face_distance,
      s.authorized_by, s.reason, now() + case p_kind when 'move' then interval '1 millisecond' else interval '0' end);
  return jsonb_build_object('at', now(), 'minutes',
    case when p_kind in ('out', 'move') then private.minutes_between(state.last_at, now()) end);
end;
$$;
