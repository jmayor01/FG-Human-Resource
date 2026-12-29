-- Roles, and one-time PINs that let staff approve attendance when a face scan fails.

-- ---------- Roles ----------
alter table public.hr_users rename to staff;
alter table public.staff
  add column role text not null default 'super_admin' check (role in ('super_admin', 'hr', 'manager')),
  add column full_name text not null default '' check (length(full_name) <= 200),
  add column must_change_password boolean not null default false,
  add column created_by uuid references auth.users (id) on delete set null,
  add column disabled_at timestamptz;
-- The default above made the accounts from before roles existed super admins. New ones must say.
alter table public.staff alter column role drop default;

create function private.staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.staff where user_id = (select auth.uid()) and disabled_at is null;
$$;

-- Existing policies follow the rename, so what HR could do, all staff now can.
-- What stays with HR and super admins is narrowed below.
alter function private.is_hr() rename to is_staff;
create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.staff_role() is not null;
$$;
create function private.is_hr() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.staff_role() in ('super_admin', 'hr'), false);
$$;
-- Super admins manage HR and managers. HR manages managers. Nobody manages super admins here.
create function private.can_manage(p_role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case private.staff_role()
    when 'super_admin' then p_role in ('hr', 'manager')
    when 'hr' then p_role = 'manager' end, false);
$$;
revoke all on function private.staff_role(), private.is_hr(), private.can_manage(text) from public;
grant execute on function private.is_hr() to authenticated;

drop policy "see own HR row" on public.staff;
create policy "staff see staff" on public.staff
  for select to authenticated using ((select private.is_staff()));

drop policy "HR manages locations" on public.locations;
create policy "staff read locations" on public.locations
  for select to authenticated using ((select private.is_staff()));
create policy "HR adds locations" on public.locations
  for insert to authenticated with check ((select private.is_hr()));
alter policy "HR manages devices" on public.kiosks
  using ((select private.is_hr())) with check ((select private.is_hr()));
alter policy "HR manages employees" on public.employees rename to "staff manage employees";
alter policy "HR reads consents" on public.biometric_consents rename to "staff read consents";
alter policy "HR reads template info" on public.face_templates rename to "staff read template info";
alter policy "HR reads attendance" on public.attendance rename to "staff read attendance";

create function public.add_staff(p_user_id uuid, p_full_name text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage(p_role) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if length(trim(p_full_name)) = 0 then raise exception 'Name is required' using errcode = '22023'; end if;
  insert into public.staff (user_id, full_name, role, must_change_password, created_by)
    values (p_user_id, trim(p_full_name), p_role, true, auth.uid());
end;
$$;

create function public.set_staff_enabled(p_user_id uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff set disabled_at = case when p_enabled then null else now() end
    where user_id = p_user_id and private.can_manage(role);
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
end;
$$;

-- Called before the server sets a new temporary password; refuses if it isn't allowed.
create function public.require_password_change(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff set must_change_password = true
    where user_id = p_user_id and private.can_manage(role);
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
end;
$$;

create function public.password_changed() returns void
language sql security definer set search_path = '' as $$
  update public.staff set must_change_password = false where user_id = (select auth.uid());
$$;

-- Staff, not only HR, register faces and handle withdrawn consent.
create or replace function public.enroll_face(
  p_employee_id uuid, p_notice_version text, p_signed_name text, p_model text, p_samples jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare taken text;
begin
  if not private.is_staff() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- One registration at a time, so the same face can't be saved twice at once.
  perform pg_advisory_xact_lock(hashtext('enroll_face'));
  perform 1 from public.employees
    where id = p_employee_id and status = 'active' for update;
  if not found then
    raise exception 'Active employee not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_samples) is distinct from 'array'
     or jsonb_array_length(p_samples) not between 3 and 10 then
    raise exception 'Expected 3 to 10 face samples' using errcode = '22023';
  end if;

  -- Averages the closest match of every view. Front views alone can miss the same
  -- person in different light.
  select e.first_name || ' ' || e.last_name || ' (' || e.employee_no || ')' into taken
    from (
      select t.employee_id,
        min(t.embedding operator(extensions.<->) (s.v ->> 'embedding')::extensions.vector(128)) as dist
      from jsonb_array_elements(p_samples) with ordinality s (v, n)
      cross join public.face_templates t
      where t.model = p_model and t.employee_id <> p_employee_id
      group by t.employee_id, s.n
    ) d
    join public.employees e on e.id = d.employee_id
    group by e.id
    having avg(d.dist) <= 0.45
    order by avg(d.dist)
    limit 1;
  if taken is not null then return jsonb_build_object('taken', taken); end if;

  update public.biometric_consents set withdrawn_at = now()
    where employee_id = p_employee_id and withdrawn_at is null;
  delete from public.face_templates where employee_id = p_employee_id;

  insert into public.biometric_consents (employee_id, notice_version, signed_name, recorded_by)
    values (p_employee_id, p_notice_version, p_signed_name, auth.uid());
  insert into public.face_templates (employee_id, model, pose, embedding)
    select p_employee_id, p_model, s ->> 'pose', (s ->> 'embedding')::extensions.vector(128)
    from jsonb_array_elements(p_samples) s;
  return '{}'::jsonb;
end;
$$;

create or replace function public.withdraw_face_consent(p_employee_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform private.erase_face(p_employee_id);
end;
$$;

-- ---------- Approval PINs, instead of a PIN per employee ----------
drop function public.kiosk_pin(text, text, text);
drop function public.set_employee_pin(uuid, text);
create or replace function private.erase_face_on_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.erase_face(new.id);
  return null;
end;
$$;
drop table public.employee_pins;

-- One PIN per person: a new one replaces the last. It works once, for 10 minutes.
create table private.override_pins (
  user_id uuid primary key references public.staff (user_id) on delete cascade,
  pin_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table private.override_pins enable row level security;

alter table public.kiosks
  add column pin_fails int not null default 0,
  add column pin_locked_until timestamptz;
alter table private.scans
  add column authorized_by uuid references public.staff (user_id) on delete cascade,
  add column reason text;
alter table public.attendance
  add column authorized_by uuid references public.staff (user_id),
  add check (method <> 'pin' or (authorized_by is not null and coalesce(length(trim(reason)), 0) > 0)) not valid;
create index on private.scans (authorized_by);
create index on public.attendance (authorized_by);

create function private.find_override_pin(p_pin text) returns uuid
language sql stable security definer set search_path = '' as $$
  select o.user_id from private.override_pins o
  join public.staff s on s.user_id = o.user_id and s.disabled_at is null
  where o.used_at is null and o.expires_at > now() and o.pin_hash = extensions.crypt(p_pin, o.pin_hash)
  limit 1;
$$;

create function public.new_override_pin() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pin text;
  expires timestamptz := now() + interval '10 minutes';
begin
  if not private.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  -- One at a time, so two people can never hold the same PIN.
  perform pg_advisory_xact_lock(hashtext('override_pin'));
  delete from private.override_pins where user_id = auth.uid();
  loop
    pin := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when private.find_override_pin(pin) is null;
  end loop;
  insert into private.override_pins (user_id, pin_hash, expires_at)
    values (auth.uid(), extensions.crypt(pin, extensions.gen_salt('bf', 8)), expires);
  return jsonb_build_object('pin', pin, 'expiresAt', expires);
end;
$$;

drop function private.start_scan(public.kiosks, uuid, text, real);
create function private.start_scan(k public.kiosks, p_employee_id uuid, p_method text, p_distance real,
  p_authorized_by uuid default null, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  scan uuid;
  last record;
begin
  delete from private.scans where created_at < now() - interval '1 day';
  insert into private.scans (kiosk_id, employee_id, method, face_distance, authorized_by, reason)
    values (k.id, p_employee_id, p_method, p_distance, p_authorized_by, p_reason) returning id into scan;
  select a.kind, a.happened_at into last from public.attendance a
    where a.employee_id = p_employee_id and a.voided_at is null
    order by a.happened_at desc limit 1;
  return (select jsonb_build_object(
      'scanId', scan,
      'name', e.first_name || ' ' || e.last_name,
      'lastKind', last.kind,
      'lastAt', last.happened_at,
      -- 16 hours covers a long night shift; older than that, assume a missed time out.
      'suggest', case when last.kind = 'in' and last.happened_at > now() - interval '16 hours'
                      then 'out' else 'in' end)
    from public.employees e where e.id = p_employee_id);
end;
$$;

-- Five wrong PINs lock this device's PIN entry for 15 minutes. Face scans still work.
create function public.kiosk_override(p_token text, p_employee_no text, p_pin text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  approver uuid;
  employee uuid;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  if coalesce(length(trim(p_reason)), 0) not between 1 and 500 then
    raise exception 'A reason is required' using errcode = '22023';
  end if;
  -- Locked so that guesses sent at the same time are all counted.
  select * into k from public.kiosks where id = k.id for update;
  if k.pin_locked_until > now() then return jsonb_build_object('error', 'locked'); end if;

  approver := private.find_override_pin(p_pin);
  if approver is null then
    update public.kiosks set
      pin_fails = case when k.pin_fails >= 4 then 0 else k.pin_fails + 1 end,
      pin_locked_until = case when k.pin_fails >= 4 then now() + interval '15 minutes' end
      where id = k.id;
    return jsonb_build_object('error', case when k.pin_fails >= 4 then 'locked' else 'pin' end);
  end if;
  update public.kiosks set pin_fails = 0, pin_locked_until = null where id = k.id;

  select id into employee from public.employees
    where lower(employee_no) = lower(trim(p_employee_no)) and status = 'active'
    order by employee_no = trim(p_employee_no) desc limit 1;
  if employee is null then return jsonb_build_object('error', 'employee'); end if;
  return private.start_scan(k, employee, 'pin', null, approver, trim(p_reason));
end;
$$;

-- The time is the server's and the location is the device's; neither is sent by it.
create or replace function public.kiosk_record(p_token text, p_scan_id uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  s private.scans;
  earlier timestamptz;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  update private.scans set used_at = now()
    where id = p_scan_id and kiosk_id = k.id and used_at is null and created_at > now() - interval '1 minute'
    returning * into s;
  if s.id is null then return jsonb_build_object('error', 'expired'); end if;
  -- One at a time per employee, so two devices cannot both pass the check below.
  perform 1 from public.employees where id = s.employee_id and status = 'active' for update;
  if not found then return jsonb_build_object('error', 'expired'); end if;

  select max(happened_at) into earlier from public.attendance
    where employee_id = s.employee_id and kind = p_kind and voided_at is null
      and happened_at > now() - interval '5 minutes';
  if earlier is not null then return jsonb_build_object('error', 'duplicate', 'at', earlier); end if;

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
  return jsonb_build_object('at', now());
end;
$$;

revoke all on function private.find_override_pin(text),
  private.start_scan(public.kiosks, uuid, text, real, uuid, text) from public;
revoke all on function public.kiosk_override(text, text, text, text) from public;
grant execute on function public.kiosk_override(text, text, text, text) to anon, authenticated;
revoke all on function public.add_staff(uuid, text, text), public.set_staff_enabled(uuid, boolean),
  public.require_password_change(uuid), public.password_changed(), public.new_override_pin() from public, anon;
grant execute on function public.add_staff(uuid, text, text), public.set_staff_enabled(uuid, boolean),
  public.require_password_change(uuid), public.password_changed(), public.new_override_pin() to authenticated;
