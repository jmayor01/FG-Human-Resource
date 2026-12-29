-- Employees log their breaks. A break is a time out and a time in with is_break on both, so hours leave it out by themselves.
alter table public.attendance add column is_break boolean not null default false;

-- Someone who started a break longer ago than this has gone home.
create function private.max_break() returns interval
language sql immutable set search_path = '' as $$ select interval '8 hours' $$;

drop function private.attendance_state(uuid);
create function private.attendance_state(p_employee_id uuid)
returns table (last_kind text, last_at timestamptz, last_break boolean, next_kind text, on_break boolean, wait boolean, missed_out boolean)
language sql stable security definer set search_path = '' as $$
  select l.kind, l.happened_at, coalesce(l.is_break, false),
    case when l.kind = 'in' and l.happened_at > now() - private.max_shift() then 'out' else 'in' end,
    coalesce(l.kind = 'out' and l.is_break and l.happened_at > now() - private.max_break(), false),
    coalesce(l.happened_at > now() - interval '1 minute', false),
    coalesce(l.kind = 'in' and l.happened_at <= now() - private.max_shift(), false)
  from (select 1) one
  left join lateral (
    select a.kind, a.happened_at, a.is_break from public.attendance a
    where a.employee_id = p_employee_id and a.voided_at is null
    order by a.happened_at desc, a.created_at desc limit 1
  ) l on true;
$$;

-- Minutes worked since the last ordinary time in, without breaks, for someone who just timed out.
create function private.worked_minutes(p_employee_id uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
  later record;
  total int := 0;
begin
  for r in select a.kind, a.happened_at, a.is_break from public.attendance a
      where a.employee_id = p_employee_id and a.voided_at is null and a.happened_at > now() - interval '2 days'
      order by a.happened_at desc, a.created_at desc loop
    if later is null then
      if r.kind <> 'out' then return null; end if;
    elsif r.kind = later.kind then exit;
    elsif r.kind = 'in' then total := total + private.minutes_between(r.happened_at, later.happened_at);
    -- An ordinary time in started the day, unless it was a move from another store.
    elsif not ((later.is_break and r.is_break) or later.happened_at = r.happened_at) then exit;
    end if;
    later := r;
  end loop;
  return total;
end;
$$;
revoke all on function private.max_break(), private.attendance_state(uuid), private.worked_minutes(uuid) from public;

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
      'lastBreak', state.last_break,
      'suggest', state.next_kind,
      'onBreak', state.on_break,
      'wait', state.wait,
      'missedOut', state.missed_out,
      -- The other store they are still timed in at.
      'openAt', (select l.name from public.locations l
        where state.next_kind = 'out' and l.id = private.last_store(e.id) and l.id <> k.location_id))
    from public.employees e where e.id = p_employee_id);
end;
$$;

-- Kinds: in, out, move and break. A time in during a break ends the break. A time out during one leaves the
-- end of the break missing, for HR to add.
create or replace function public.kiosk_record(p_token text, p_scan_id uuid, p_kind text, p_photo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  s private.scans;
  state record;
  old_store uuid;
  new_id uuid;
  picture bytea;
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
    or (p_kind = 'break' and (state.next_kind <> 'out' or old_store <> k.location_id))
    or (p_kind = 'out' and state.next_kind <> 'out' and not state.on_break)
    or (p_kind = 'in' and state.next_kind <> 'in')
    or p_kind not in ('in', 'out', 'move', 'break') then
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
      (employee_id, kind, location_id, kiosk_id, method, face_distance, authorized_by, reason, created_at, is_break)
    values (s.employee_id, case p_kind when 'move' then 'in' when 'break' then 'out' else p_kind end, k.location_id, k.id, s.method, s.face_distance,
      s.authorized_by, s.reason, now() + case p_kind when 'move' then interval '1 millisecond' else interval '0' end,
      p_kind = 'break' or (p_kind = 'in' and state.on_break))
    returning id into new_id;
  picture := case when s.method = 'face' then private.jpeg(p_photo) end;
  if picture is not null then
    insert into public.attendance_photos (attendance_id, jpeg) values (new_id, picture);
    delete from public.attendance_photos where taken_at < now() - interval '60 days';
  end if;
  return jsonb_build_object('at', now(), 'minutes',
    case when p_kind = 'move' or (p_kind = 'in' and state.on_break) then private.minutes_between(state.last_at, now())
      when p_kind = 'out' then private.worked_minutes(s.employee_id) end);
end;
$$;

create or replace function public.delete_store(p_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare working integer;
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform 1 from public.locations where id = p_id and deleted_at is null for update;
  if not found then return 0; end if;
  select count(*) into working from public.employees e, private.attendance_state(e.id) s
    where e.status = 'active' and (s.next_kind = 'out' or s.on_break) and private.last_store(e.id) = p_id;
  if working > 0 then return working; end if;
  update public.kiosks set revoked_at = now() where location_id = p_id and revoked_at is null;
  update public.employees set location_id = null where location_id = p_id;
  update public.locations set deleted_at = now() where id = p_id;
  return 0;
end;
$$;

-- Also takes break and back, for a missing start or end of a break.
create or replace function public.add_attendance(
  p_employee_id uuid, p_kind text, p_happened_at timestamptz, p_location_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_happened_at > now() then raise exception 'Time is in the future' using errcode = '22023'; end if;
  if coalesce(length(trim(p_reason)), 0) = 0 then raise exception 'A reason is required' using errcode = '22023'; end if;
  insert into public.attendance (employee_id, kind, happened_at, location_id, method, reason, created_by, is_break)
    values (p_employee_id, case p_kind when 'break' then 'out' when 'back' then 'in' else p_kind end, p_happened_at,
      p_location_id, 'manual', trim(p_reason), auth.uid(), p_kind in ('break', 'back'));
end;
$$;

-- As before, and work after a break or a move counts for the day the shift started, also past midnight.
-- "break" says that a shift ended with a break, and "back" that it started with the end of one.
create or replace function public.attendance_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Bad dates' using errcode = '22023';
  end if;
  return (
    with records as (
      select a.id, a.employee_id, a.kind, a.happened_at, a.created_at, a.location_id, a.is_break,
        lead(a.kind) over w as next_kind, lead(a.happened_at) over w as next_at, lead(a.is_break) over w as next_break,
        lead(a.kind, 2) over w as after_kind, lead(a.happened_at, 2) over w as after_at, lead(a.is_break, 2) over w as after_break,
        lag(a.kind) over w as previous_kind, lag(a.happened_at) over w as previous_at, lag(a.is_break) over w as previous_break
      from public.attendance a
      where a.voided_at is null
        and a.happened_at >= (p_from - 2)::timestamp at time zone 'Asia/Manila'
        and a.happened_at < (p_to + 3)::timestamp at time zone 'Asia/Manila'
      window w as (partition by a.employee_id order by a.happened_at, a.created_at, a.id)
    ), linked as (
      select *,
        coalesce(kind = 'in' and is_break and previous_kind = 'out' and previous_break
          and happened_at - previous_at <= private.max_break(), false) as back,
        coalesce(kind = 'in' and previous_kind = 'out' and happened_at = previous_at, false) as moved,
        coalesce(kind = 'in' and next_kind = 'out' and next_at - happened_at <= private.max_shift(), false) as paired
      from records
    ), grouped as (
      select *, count(*) filter (where kind = 'in' and not back and not moved)
        over (partition by employee_id order by happened_at, created_at, id) as part
      from linked
    ), shifts as (
      select r.employee_id, r.happened_at as shift_at, r.location_id, r.happened_at as time_in,
        min(r.happened_at) over (partition by r.employee_id, r.part) as started_at,
        case when r.paired then r.next_at end as time_out,
        case when r.paired then private.minutes_between(r.happened_at, r.next_at) end as minutes,
        r.back, r.paired and r.next_break as break,
        case when r.paired and r.next_break and r.after_kind is null and r.next_at > now() - private.max_break() then 'on_break'
          -- A time out right after the start of a break is listed by itself, as one without a time in.
          when r.paired and r.next_break and r.after_kind is distinct from 'out'
            and not coalesce(r.after_break and r.after_at - r.next_at <= private.max_break(), false) then 'no_back'
          when r.paired then 'ok'
          when r.next_kind is null and r.happened_at > now() - private.max_shift() then 'working'
          else 'no_out' end as status
      from grouped r
      where r.kind = 'in'
      union all
      select r.employee_id, r.happened_at, r.location_id, null, r.happened_at, r.happened_at, null, false, false, 'no_in'
      from grouped r
      where r.kind = 'out'
        and not coalesce(r.previous_kind = 'in' and r.happened_at - r.previous_at <= private.max_shift(), false)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'employeeId', e.id, 'employeeNo', e.employee_no, 'name', e.last_name || ', ' || e.first_name,
        'day', (s.started_at at time zone 'Asia/Manila')::date, 'store', l.name,
        'timeIn', s.time_in, 'timeOut', s.time_out, 'minutes', s.minutes, 'status', s.status, 'break', s.break, 'back', s.back)
      order by lower(e.last_name), lower(e.first_name), e.id, s.shift_at), '[]'::jsonb)
    from shifts s
    join public.employees e on e.id = s.employee_id
    join public.locations l on l.id = s.location_id
    where (s.started_at at time zone 'Asia/Manila')::date between p_from and p_to
  );
end;
$$;

-- A full day without a break: a manager checks what happened, then HR approves it. Without times there was no break.
create table public.break_checks (
  employee_id uuid not null references public.employees (id) on delete cascade,
  day date not null,
  break_start timestamptz,
  break_end timestamptz,
  note text check (length(note) <= 200),
  checked_by uuid references auth.users (id) on delete set null,
  -- Null once HR sent it back.
  checked_at timestamptz,
  sent_back text check (length(sent_back) <= 200),
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  primary key (employee_id, day),
  check (break_end > break_start),
  check ((break_start is null) = (break_end is null)),
  check (break_start is not null or length(trim(note)) > 0)
);
create index on public.break_checks (checked_by);
create index on public.break_checks (approved_by);
alter table public.break_checks enable row level security;
revoke all on public.break_checks from anon, authenticated;
grant select on public.break_checks to authenticated;
create policy "staff read break checks" on public.break_checks
  for select to authenticated using ((select private.is_staff()));

-- The store where someone worked all through a time, or null.
create function private.worked_at(p_employee_id uuid, p_start timestamptz, p_end timestamptz) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when b.kind = 'in' and b.happened_at < p_start and n.kind = 'out' and n.happened_at > p_end
      and n.happened_at - b.happened_at <= private.max_shift() then b.location_id end
  from (select kind, happened_at, location_id from public.attendance where employee_id = p_employee_id and voided_at is null
      and happened_at <= p_start order by happened_at desc, created_at desc limit 1) b,
    (select kind, happened_at from public.attendance where employee_id = p_employee_id and voided_at is null
      and happened_at > p_start order by happened_at, created_at limit 1) n;
$$;
revoke all on function private.worked_at(uuid, timestamptz, timestamptz) from public;

create function public.check_break(p_employee_id uuid, p_day date, p_start timestamptz, p_end timestamptz, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- HR approves, so HR doesn't check.
  if private.staff_role() is null or private.staff_role() not in ('manager', 'super_admin') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (p_start is null) <> (p_end is null) or p_end <= p_start
     or (p_start is null and coalesce(length(trim(p_note)), 0) = 0) then
    raise exception 'Incomplete check' using errcode = '22023';
  end if;
  if p_start is not null and private.worked_at(p_employee_id, p_start, p_end) is null then
    raise exception 'Not at work then' using errcode = 'P0001';
  end if;
  insert into public.break_checks as c (employee_id, day, break_start, break_end, note, checked_by, checked_at)
    values (p_employee_id, p_day, p_start, p_end, nullif(trim(p_note), ''), auth.uid(), now())
    on conflict (employee_id, day) do update set break_start = excluded.break_start, break_end = excluded.break_end,
      note = excluded.note, checked_by = excluded.checked_by, checked_at = excluded.checked_at,
      sent_back = null, approved_by = null, approved_at = null
      -- An approved break is only checked again after its records were cancelled.
      where c.approved_at is null or c.break_start is not null;
  if not found then raise exception 'Already approved' using errcode = 'P0001'; end if;
end;
$$;

-- p_sent_back is the reason when HR doesn't agree. Null approves it, and adds the break to the attendance.
-- p_checked_at is the check that HR saw, so that a newer one isn't approved unseen.
create function public.decide_break(p_employee_id uuid, p_day date, p_checked_at timestamptz, p_sent_back text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.break_checks;
  store uuid;
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into c from public.break_checks where employee_id = p_employee_id and day = p_day
    and checked_at = p_checked_at and approved_at is null for update;
  if c.employee_id is null then raise exception 'Nothing to approve' using errcode = 'P0002'; end if;
  if p_sent_back is not null then
    if length(trim(p_sent_back)) = 0 then raise exception 'A reason is required' using errcode = '22023'; end if;
    update public.break_checks set checked_at = null, sent_back = trim(p_sent_back) where employee_id = p_employee_id and day = p_day;
    return;
  end if;
  if c.break_start is not null then
    perform 1 from public.employees where id = p_employee_id for update;
    store := private.worked_at(p_employee_id, c.break_start, c.break_end);
    if store is null then raise exception 'Not at work then' using errcode = 'P0001'; end if;
    insert into public.attendance (employee_id, kind, happened_at, location_id, method, reason, created_by, is_break)
      select p_employee_id, b.kind, b.at, store, 'manual', concat_ws(': ', 'Break checked by a manager', c.note), auth.uid(), true
      from (values ('out', c.break_start), ('in', c.break_end)) b(kind, at);
  end if;
  update public.break_checks set approved_by = auth.uid(), approved_at = now(), sent_back = null
    where employee_id = p_employee_id and day = p_day;
end;
$$;
revoke all on function public.check_break(uuid, date, timestamptz, timestamptz, text),
  public.decide_break(uuid, date, timestamptz, text) from public, anon;
grant execute on function public.check_break(uuid, date, timestamptz, timestamptz, text),
  public.decide_break(uuid, date, timestamptz, text) to authenticated;
