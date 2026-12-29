-- As before, but work after a break or a move only belongs to the day before it when the time in of that shift is known.
-- Without it, for example after HR cancelled it, the rest of the day was counted for an earlier day.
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
        lag(a.kind) over w as previous_kind, lag(a.happened_at) over w as previous_at, lag(a.is_break) over w as previous_break,
        lag(a.kind, 2) over w as before_kind, lag(a.happened_at, 2) over w as before_at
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
      select *, count(*) filter (where kind = 'in' and not ((back or moved)
          and coalesce(before_kind = 'in' and previous_at - before_at <= private.max_shift(), false)))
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
      select r.employee_id, r.happened_at, r.location_id, null, r.happened_at, r.happened_at, null, false, r.is_break, 'no_in'
      from grouped r
      where r.kind = 'out'
        and not coalesce(r.previous_kind = 'in' and r.happened_at - r.previous_at <= private.max_shift(), false)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'employeeId', e.id, 'employeeNo', e.employee_no, 'name', e.last_name || ', ' || e.first_name,
        'day', (s.started_at at time zone 'Asia/Manila')::date, 'store', l.name, 'storeId', l.id,
        'timeIn', s.time_in, 'timeOut', s.time_out, 'minutes', s.minutes, 'status', s.status, 'break', s.break, 'back', s.back)
      order by lower(e.last_name), lower(e.first_name), e.id, s.shift_at), '[]'::jsonb)
    from shifts s
    join public.employees e on e.id = s.employee_id
    join public.locations l on l.id = s.location_id
    where (s.started_at at time zone 'Asia/Manila')::date between p_from and p_to
  );
end;
$$;

-- The daily time record of one employee for a pay period. A manager checks and submits it, and then HR approves it.
-- "print" is the attendance that was checked, as text. When it no longer matches, the record has to be submitted again.
create table public.dtrs (
  employee_id uuid not null references public.employees (id) on delete cascade,
  from_day date not null,
  to_day date not null check (to_day >= from_day),
  print text not null check (length(print) between 1 and 60000),
  submitted_by uuid references auth.users (id) on delete set null,
  -- Null once HR sent it back.
  submitted_at timestamptz,
  sent_back text check (length(sent_back) <= 200),
  sent_back_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  primary key (employee_id, from_day, to_day),
  check (approved_at is null or submitted_at is not null)
);
create index on public.dtrs (from_day, to_day);
create index on public.dtrs (submitted_by);
create index on public.dtrs (sent_back_by);
create index on public.dtrs (approved_by);
alter table public.dtrs enable row level security;
revoke all on public.dtrs from anon, authenticated;
grant select on public.dtrs to authenticated;
create policy "staff read time records" on public.dtrs
  for select to authenticated using ((select private.is_staff()));

-- p_rows: [{"id": employee, "print": text}]
create function public.submit_dtrs(p_from date, p_to date, p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- HR approves, so HR doesn't submit.
  if private.staff_role() is null or private.staff_role() not in ('manager', 'super_admin') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.dtrs as d (employee_id, from_day, to_day, print, submitted_by, submitted_at)
    select r.id, p_from, p_to, r.print, auth.uid(), now() from jsonb_to_recordset(p_rows) r(id uuid, print text)
    on conflict (employee_id, from_day, to_day) do update set print = excluded.print, submitted_by = excluded.submitted_by,
      submitted_at = excluded.submitted_at, sent_back = null, sent_back_by = null, approved_by = null, approved_at = null
      -- One that is waiting or approved stays as it is, unless the attendance changed.
      where d.submitted_at is null or d.print <> excluded.print;
end;
$$;

-- Approves only what was submitted with the same attendance, all of them or none.
create function public.approve_dtrs(p_from date, p_to date, p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare done integer;
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.dtrs d set approved_by = auth.uid(), approved_at = now()
    from jsonb_to_recordset(p_rows) r(id uuid, print text)
    where d.employee_id = r.id and d.from_day = p_from and d.to_day = p_to and d.print = r.print
      and d.submitted_at is not null and d.approved_at is null;
  get diagnostics done = row_count;
  if done <> jsonb_array_length(p_rows) then raise exception 'Changed meanwhile' using errcode = 'P0001'; end if;
end;
$$;

create function public.send_back_dtr(p_employee_id uuid, p_from date, p_to date, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if coalesce(length(trim(p_reason)), 0) = 0 then raise exception 'A reason is required' using errcode = '22023'; end if;
  update public.dtrs set submitted_at = null, approved_at = null, approved_by = null, sent_back = trim(p_reason), sent_back_by = auth.uid()
    where employee_id = p_employee_id and from_day = p_from and to_day = p_to and submitted_at is not null;
  if not found then raise exception 'Changed meanwhile' using errcode = 'P0001'; end if;
end;
$$;
revoke all on function public.submit_dtrs(date, date, jsonb), public.approve_dtrs(date, date, jsonb),
  public.send_back_dtr(uuid, date, date, text) from public, anon;
grant execute on function public.submit_dtrs(date, date, jsonb), public.approve_dtrs(date, date, jsonb),
  public.send_back_dtr(uuid, date, date, text) to authenticated;
