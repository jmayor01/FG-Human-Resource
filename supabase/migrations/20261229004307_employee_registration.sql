-- Employee registration: HR access, locations, employees, consent, face templates.
create extension if not exists vector with schema extensions;
create schema if not exists private;

-- Having a login is not enough: only people listed here can use the app.
create table public.hr_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  employee_no text not null unique check (length(trim(employee_no)) between 1 and 50),
  first_name text not null check (length(trim(first_name)) between 1 and 100),
  last_name text not null check (length(trim(last_name)) between 1 and 100),
  department text check (length(department) <= 100),
  position text check (length(position) <= 100),
  date_hired date,
  location_id uuid not null references public.locations (id),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.employees (location_id);

-- Kept after withdrawal as proof of what was agreed, and when.
create table public.biometric_consents (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  notice_version text not null,
  signed_name text not null check (length(trim(signed_name)) between 1 and 200),
  recorded_by uuid references auth.users (id) on delete set null,
  consented_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create unique index one_active_consent_per_employee
  on public.biometric_consents (employee_id) where withdrawn_at is null;

-- Numbers describing a face. Photos are never stored.
create table public.face_templates (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  model text not null,
  pose text not null check (pose in ('front', 'side')),
  embedding extensions.vector(128) not null,
  created_at timestamptz not null default now()
);
create index on public.face_templates (employee_id);

create function private.is_hr() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hr_users where user_id = (select auth.uid()));
$$;

alter table public.hr_users enable row level security;
alter table public.locations enable row level security;
alter table public.employees enable row level security;
alter table public.biometric_consents enable row level security;
alter table public.face_templates enable row level security;

create policy "see own HR row" on public.hr_users
  for select to authenticated using (user_id = (select auth.uid()));
create policy "HR manages locations" on public.locations
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));
create policy "HR manages employees" on public.employees
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));
create policy "HR reads consents" on public.biometric_consents
  for select to authenticated using ((select private.is_hr()));
create policy "HR reads template info" on public.face_templates
  for select to authenticated using ((select private.is_hr()));

-- Supabase grants everything by default; grant back only what the app needs.
revoke all on public.hr_users, public.locations, public.employees,
  public.biometric_consents, public.face_templates from anon, authenticated;
grant usage on schema private to authenticated;
revoke all on function private.is_hr() from public;
grant execute on function private.is_hr() to authenticated;
grant select on public.hr_users, public.biometric_consents to authenticated;
grant select, insert on public.locations to authenticated;
grant select on public.employees to authenticated;
grant insert (employee_no, first_name, last_name, department, position, date_hired, location_id)
  on public.employees to authenticated;
grant update (employee_no, first_name, last_name, department, position, date_hired, location_id, status)
  on public.employees to authenticated;
-- The embedding column is left out on purpose: not even HR can download it.
grant select (id, employee_id, model, pose, created_at) on public.face_templates to authenticated;

-- Records consent and saves the face in one step, replacing any earlier face.
create function public.enroll_face(
  p_employee_id uuid, p_notice_version text, p_signed_name text, p_model text, p_samples jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- Locks the row so two tablets cannot enrol the same person at once.
  perform 1 from public.employees
    where id = p_employee_id and status = 'active' for update;
  if not found then
    raise exception 'Active employee not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_samples) is distinct from 'array'
     or jsonb_array_length(p_samples) not between 3 and 10 then
    raise exception 'Expected 3 to 10 face samples' using errcode = '22023';
  end if;

  update public.biometric_consents set withdrawn_at = now()
    where employee_id = p_employee_id and withdrawn_at is null;
  delete from public.face_templates where employee_id = p_employee_id;

  insert into public.biometric_consents (employee_id, notice_version, signed_name, recorded_by)
    values (p_employee_id, p_notice_version, p_signed_name, auth.uid());
  insert into public.face_templates (employee_id, model, pose, embedding)
    select p_employee_id, p_model, s ->> 'pose', (s ->> 'embedding')::extensions.vector(128)
    from jsonb_array_elements(p_samples) s;
end;
$$;

create function private.erase_face(p_employee_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.biometric_consents set withdrawn_at = now()
    where employee_id = p_employee_id and withdrawn_at is null;
  delete from public.face_templates where employee_id = p_employee_id;
$$;
revoke all on function private.erase_face(uuid) from public;

create function public.withdraw_face_consent(p_employee_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_hr() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform private.erase_face(p_employee_id);
end;
$$;

revoke all on function public.enroll_face(uuid, text, text, text, jsonb) from public, anon;
revoke all on function public.withdraw_face_consent(uuid) from public, anon;
grant execute on function public.enroll_face(uuid, text, text, text, jsonb) to authenticated;
grant execute on function public.withdraw_face_consent(uuid) to authenticated;

-- When someone leaves, their face data goes too.
create function private.erase_face_on_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.erase_face(new.id);
  return null;
end;
$$;
revoke all on function private.erase_face_on_leave() from public;
create trigger erase_face_on_leave after update of status on public.employees
  for each row when (new.status = 'inactive') execute function private.erase_face_on_leave();
