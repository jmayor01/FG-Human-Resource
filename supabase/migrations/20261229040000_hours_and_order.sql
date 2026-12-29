-- Time in and time out must take turns, and hours are worked out from the pairs.

-- Longer than this without a time out counts as a missed one. It covers a long night shift.
create function private.max_shift() returns interval
language sql immutable set search_path = '' as $$ select interval '16 hours' $$;

-- What an employee may record next. For a minute after a record it is nothing,
-- so someone still standing at the camera can't undo it by accident.
create function private.attendance_state(p_employee_id uuid)
returns table (last_kind text, last_at timestamptz, next_kind text, wait boolean, missed_out boolean)
language sql stable security definer set search_path = '' as $$
  select l.kind, l.happened_at,
    case when l.kind = 'in' and l.happened_at > now() - private.max_shift() then 'out' else 'in' end,
    coalesce(l.happened_at > now() - interval '1 minute', false),
    coalesce(l.kind = 'in' and l.happened_at <= now() - private.max_shift(), false)
  from (select 1) one
  left join lateral (
    select a.kind, a.happened_at from public.attendance a
    where a.employee_id = p_employee_id and a.voided_at is null
    order by a.happened_at desc, a.created_at desc limit 1
  ) l on true;
$$;
revoke all on function private.max_shift(), private.attendance_state(uuid) from public;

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
      'missedOut', state.missed_out)
    from public.employees e where e.id = p_employee_id);
end;
$$;

-- The time is the server's and the location is the device's; neither is sent by it.
create or replace function public.kiosk_record(p_token text, p_scan_id uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  s private.scans;
  state record;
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
  if state.wait or p_kind is distinct from state.next_kind then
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

  insert into public.attendance
      (employee_id, kind, location_id, kiosk_id, method, face_distance, authorized_by, reason)
    values (s.employee_id, p_kind, k.location_id, k.id, s.method, s.face_distance, s.authorized_by, s.reason);
  return jsonb_build_object('at', now(), 'minutes',
    case when p_kind = 'out' then private.minutes_between(state.last_at, now()) end);
end;
$$;

-- Whole minutes, counted from the clock times people see: 8:00 to 17:00 is always 9 hours.
create function private.minutes_between(p_from timestamptz, p_to timestamptz) returns int
language sql stable set search_path = '' as $$
  select (extract(epoch from date_trunc('minute', p_to, 'UTC') - date_trunc('minute', p_from, 'UTC')) / 60)::int;
$$;
revoke all on function private.minutes_between(timestamptz, timestamptz) from public;

-- Corrections need a reason even when the app's screens are bypassed.
create or replace function public.add_attendance(
  p_employee_id uuid, p_kind text, p_happened_at timestamptz, p_location_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_happened_at > now() then raise exception 'Time is in the future' using errcode = '22023'; end if;
  if coalesce(length(trim(p_reason)), 0) = 0 then raise exception 'A reason is required' using errcode = '22023'; end if;
  insert into public.attendance (employee_id, kind, happened_at, location_id, method, reason, created_by)
    values (p_employee_id, p_kind, p_happened_at, p_location_id, 'manual', trim(p_reason), auth.uid());
end;
$$;

create or replace function public.void_attendance(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if coalesce(length(trim(p_reason)), 0) = 0 then raise exception 'A reason is required' using errcode = '22023'; end if;
  update public.attendance set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
    where id = p_id and voided_at is null;
  if not found then raise exception 'Record not found' using errcode = 'P0002'; end if;
end;
$$;

-- Every shift that started from p_from to p_to, in Philippine dates. A night shift belongs
-- to the day it started. Records without a partner are listed too, with no minutes.
-- Returned as one value, because the API cuts long lists of rows short.
create function public.attendance_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Bad dates' using errcode = '22023';
  end if;
  return (
    with records as (
      select a.employee_id, a.kind, a.happened_at, a.location_id,
        lead(a.kind) over w as next_kind, lead(a.happened_at) over w as next_at,
        lag(a.kind) over w as previous_kind, lag(a.happened_at) over w as previous_at
      from public.attendance a
      where a.voided_at is null
        and a.happened_at >= (p_from - 2)::timestamp at time zone 'Asia/Manila'
        and a.happened_at < (p_to + 3)::timestamp at time zone 'Asia/Manila'
      window w as (partition by a.employee_id order by a.happened_at, a.created_at, a.id)
    ), shifts as (
      select r.employee_id, r.happened_at as shift_at, r.location_id,
        r.happened_at as time_in,
        case when r.paired then r.next_at end as time_out,
        case when r.paired then private.minutes_between(r.happened_at, r.next_at) end as minutes,
        case when r.paired then 'ok'
          when r.next_kind is null and r.happened_at > now() - private.max_shift() then 'working'
          else 'no_out' end as status
      from (select *, coalesce(next_kind = 'out' and next_at - happened_at <= private.max_shift(), false) as paired
            from records) r
      where r.kind = 'in'
      union all
      select r.employee_id, r.happened_at, r.location_id, null, r.happened_at, null, 'no_in'
      from records r
      where r.kind = 'out'
        and not coalesce(r.previous_kind = 'in' and r.happened_at - r.previous_at <= private.max_shift(), false)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'employeeId', e.id, 'employeeNo', e.employee_no, 'name', e.last_name || ', ' || e.first_name,
        'day', (s.shift_at at time zone 'Asia/Manila')::date, 'store', l.name,
        'timeIn', s.time_in, 'timeOut', s.time_out, 'minutes', s.minutes, 'status', s.status)
      order by lower(e.last_name), lower(e.first_name), e.id, s.shift_at), '[]'::jsonb)
    from shifts s
    join public.employees e on e.id = s.employee_id
    join public.locations l on l.id = s.location_id
    where (s.shift_at at time zone 'Asia/Manila')::date between p_from and p_to
  );
end;
$$;
revoke all on function public.attendance_report(date, date) from public, anon;
grant execute on function public.attendance_report(date, date) to authenticated;
