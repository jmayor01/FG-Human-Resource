-- Time in / time out on shared phones or tablets.
create extension if not exists pgcrypto with schema extensions;

-- A device set up by HR. It holds a random token; only its hash is kept here.
create table public.kiosks (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  location_id uuid not null references public.locations (id),
  token_hash text not null unique check (length(token_hash) = 64),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
create index on public.kiosks (location_id);

create table public.employee_pins (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  pin_hash text not null,
  failed_count int not null default 0,
  locked_until timestamptz,
  set_at timestamptz not null default now()
);

-- Never edited or deleted. A correction voids a record and adds another.
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  kind text not null check (kind in ('in', 'out')),
  happened_at timestamptz not null default now(),
  location_id uuid not null references public.locations (id),
  kiosk_id uuid references public.kiosks (id),
  method text not null check (method in ('face', 'pin', 'manual')),
  face_distance real,
  reason text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete set null,
  void_reason text,
  check (method <> 'manual' or length(trim(reason)) > 0),
  check (voided_at is null or length(trim(void_reason)) > 0)
);
create index on public.attendance (happened_at);
create index on public.attendance (employee_id, happened_at desc);
create index on public.attendance (location_id);
create index on public.attendance (kiosk_id);

-- Someone was identified and has a minute to choose time in or time out.
create table private.scans (
  id uuid primary key default gen_random_uuid(),
  kiosk_id uuid not null references public.kiosks (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  method text not null,
  face_distance real,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index on private.scans (kiosk_id);
create index on private.scans (employee_id);

alter table public.kiosks enable row level security;
alter table public.employee_pins enable row level security;
alter table public.attendance enable row level security;
alter table private.scans enable row level security;

create policy "HR manages devices" on public.kiosks
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));
create policy "HR sees who has a PIN" on public.employee_pins
  for select to authenticated using ((select private.is_hr()));
create policy "HR reads attendance" on public.attendance
  for select to authenticated using ((select private.is_hr()));

revoke all on public.kiosks, public.employee_pins, public.attendance from anon, authenticated;
grant select (id, name, location_id, created_at, last_seen_at, revoked_at) on public.kiosks to authenticated;
grant insert (name, location_id, token_hash) on public.kiosks to authenticated;
grant update (revoked_at) on public.kiosks to authenticated;
grant select (employee_id, set_at) on public.employee_pins to authenticated;
grant select on public.attendance to authenticated;

-- ---------- Used by attendance devices. Every call must carry a valid token. ----------

create function private.kiosk(p_token text) returns public.kiosks
language sql stable security definer set search_path = '' as $$
  select k from public.kiosks k
  where k.token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex') and k.revoked_at is null;
$$;

create function public.kiosk_info(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.kiosks := private.kiosk(p_token);
begin
  if k.id is null then return null; end if;
  update public.kiosks set last_seen_at = now() where id = k.id;
  return (select jsonb_build_object('location', l.name) from public.locations l where l.id = k.location_id);
end;
$$;

-- Remembers who was identified, and suggests time in or time out.
create function private.start_scan(k public.kiosks, p_employee_id uuid, p_method text, p_distance real)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  scan uuid;
  last record;
begin
  delete from private.scans where created_at < now() - interval '1 day';
  insert into private.scans (kiosk_id, employee_id, method, face_distance)
    values (k.id, p_employee_id, p_method, p_distance) returning id into scan;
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

-- Every view must belong to the same employee, and nobody else may be nearly as close.
create function public.kiosk_identify(p_token text, p_model text, p_samples jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  best record;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  if jsonb_typeof(p_samples) is distinct from 'array' or jsonb_array_length(p_samples) > 10
     or (select count(*) from jsonb_array_elements(p_samples) s where s ->> 'pose' = 'front') < 2
     or (select count(*) from jsonb_array_elements(p_samples) s where s ->> 'pose' = 'side') < 2 then
    raise exception 'Incomplete scan' using errcode = '22023';
  end if;

  select scored.*, lead(front_avg) over (order by front_avg) as runner_up into best
    from (
      select d.employee_id,
        avg(d.dist) filter (where d.pose = 'front') as front_avg,
        max(d.dist) filter (where d.pose = 'front') as front_max,
        max(d.dist) filter (where d.pose = 'side') as side_max
      from (
        select t.employee_id, s.n, s.v ->> 'pose' as pose,
          min(t.embedding operator(extensions.<->) (s.v ->> 'embedding')::extensions.vector(128)) as dist
        from jsonb_array_elements(p_samples) with ordinality s (v, n)
        cross join public.face_templates t
        join public.employees e on e.id = t.employee_id and e.status = 'active'
        where t.model = p_model
        group by t.employee_id, s.n, s.v ->> 'pose'
      ) d
      group by d.employee_id
    ) scored
    order by front_avg limit 1;

  if best.employee_id is null or best.front_max > 0.45 or best.side_max > 0.50
     or best.runner_up - best.front_avg < 0.05 then
    return jsonb_build_object('error', 'unknown');
  end if;
  return private.start_scan(k, best.employee_id, 'face', best.front_avg::real);
end;
$$;

create function public.kiosk_pin(p_token text, p_employee_no text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.kiosks := private.kiosk(p_token);
  p public.employee_pins;
begin
  if k.id is null then return jsonb_build_object('error', 'device'); end if;
  select pins.* into p from public.employee_pins pins
    join public.employees e on e.id = pins.employee_id
    where lower(e.employee_no) = lower(trim(p_employee_no)) and e.status = 'active'
    order by e.employee_no = trim(p_employee_no) desc limit 1
    for update of pins;
  if p.employee_id is null then return jsonb_build_object('error', 'pin'); end if;
  if p.locked_until > now() then return jsonb_build_object('error', 'locked'); end if;
  if extensions.crypt(p_pin, p.pin_hash) <> p.pin_hash then
    update public.employee_pins set
      failed_count = case when p.failed_count >= 4 then 0 else p.failed_count + 1 end,
      locked_until = case when p.failed_count >= 4 then now() + interval '15 minutes' end
      where employee_id = p.employee_id;
    return jsonb_build_object('error', case when p.failed_count >= 4 then 'locked' else 'pin' end);
  end if;
  update public.employee_pins set failed_count = 0, locked_until = null where employee_id = p.employee_id;
  return private.start_scan(k, p.employee_id, 'pin', null);
end;
$$;

-- The time is the server's and the location is the device's; neither is sent by it.
create function public.kiosk_record(p_token text, p_scan_id uuid, p_kind text) returns jsonb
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

  insert into public.attendance (employee_id, kind, location_id, kiosk_id, method, face_distance)
    values (s.employee_id, p_kind, k.location_id, k.id, s.method, s.face_distance);
  return jsonb_build_object('at', now());
end;
$$;

-- ---------- Used by HR ----------

create function public.set_employee_pin(p_employee_id uuid, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'PIN must be 4 to 6 digits' using errcode = '22023'; end if;
  if not exists (select 1 from public.employees where id = p_employee_id and status = 'active') then
    raise exception 'Active employee not found' using errcode = 'P0002';
  end if;
  insert into public.employee_pins (employee_id, pin_hash)
    values (p_employee_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
    on conflict (employee_id) do update
      set pin_hash = excluded.pin_hash, failed_count = 0, locked_until = null, set_at = now();
end;
$$;

create function public.add_attendance(
  p_employee_id uuid, p_kind text, p_happened_at timestamptz, p_location_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_happened_at > now() then raise exception 'Time is in the future' using errcode = '22023'; end if;
  insert into public.attendance (employee_id, kind, happened_at, location_id, method, reason, created_by)
    values (p_employee_id, p_kind, p_happened_at, p_location_id, 'manual', p_reason, auth.uid());
end;
$$;

create function public.void_attendance(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.attendance set voided_at = now(), voided_by = auth.uid(), void_reason = p_reason
    where id = p_id and voided_at is null;
end;
$$;

revoke all on function private.kiosk(text), private.start_scan(public.kiosks, uuid, text, real) from public;
revoke all on function public.kiosk_info(text), public.kiosk_identify(text, text, jsonb),
  public.kiosk_pin(text, text, text), public.kiosk_record(text, uuid, text) from public;
grant execute on function public.kiosk_info(text), public.kiosk_identify(text, text, jsonb),
  public.kiosk_pin(text, text, text), public.kiosk_record(text, uuid, text) to anon, authenticated;
revoke all on function public.set_employee_pin(uuid, text),
  public.add_attendance(uuid, text, timestamptz, uuid, text), public.void_attendance(uuid, text) from public, anon;
grant execute on function public.set_employee_pin(uuid, text),
  public.add_attendance(uuid, text, timestamptz, uuid, text), public.void_attendance(uuid, text) to authenticated;

-- Leaving also removes the PIN.
create or replace function private.erase_face_on_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.erase_face(new.id);
  delete from public.employee_pins where employee_id = new.id;
  return null;
end;
$$;

-- Registering a face now refuses one that already belongs to someone else,
-- so nobody can be on the payroll twice.
drop function public.enroll_face(uuid, text, text, text, jsonb);
create function public.enroll_face(
  p_employee_id uuid, p_notice_version text, p_signed_name text, p_model text, p_samples jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare taken text;
begin
  if not private.is_hr() then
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

  select e.first_name || ' ' || e.last_name || ' (' || e.employee_no || ')' into taken
    from jsonb_array_elements(p_samples) s
    join public.face_templates t on t.pose = 'front' and t.model = p_model and t.employee_id <> p_employee_id
    join public.employees e on e.id = t.employee_id
    where s ->> 'pose' = 'front'
      and t.embedding operator(extensions.<->) (s ->> 'embedding')::extensions.vector(128) <= 0.45
    order by t.embedding operator(extensions.<->) (s ->> 'embedding')::extensions.vector(128)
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
revoke all on function public.enroll_face(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.enroll_face(uuid, text, text, text, jsonb) to authenticated;
