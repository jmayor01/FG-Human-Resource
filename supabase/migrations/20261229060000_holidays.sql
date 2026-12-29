-- Holidays, and how much of the hourly wage is paid for hours worked on them.

create table public.holiday_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  -- Of the hourly wage: 200 is double pay, 100 is a normal day.
  percent smallint not null check (percent between 100 and 1000)
);
create unique index on public.holiday_types (lower(name));
insert into public.holiday_types (name, percent) values ('Regular holiday', 200), ('Special non-working holiday', 130);

create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  day date not null unique,
  name text not null check (length(trim(name)) between 1 and 100),
  type_id uuid not null references public.holiday_types (id),
  -- Copied from the type, so a later change of the type leaves past pay as it was.
  percent smallint not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index on public.holidays (type_id);
create index on public.holidays (created_by);

create function private.set_holiday_percent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select t.percent into new.percent from public.holiday_types t where t.id = new.type_id;
  return new;
end;
$$;
create trigger set_holiday_percent before insert on public.holidays
  for each row execute function private.set_holiday_percent();

-- A new percentage counts from today on.
create function private.update_coming_holidays() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.holidays set percent = new.percent
    where type_id = new.id and day >= (now() at time zone 'Asia/Manila')::date;
  return null;
end;
$$;
create trigger update_coming_holidays after update of percent on public.holiday_types
  for each row execute function private.update_coming_holidays();
revoke all on function private.set_holiday_percent(), private.update_coming_holidays() from public;

alter table public.holiday_types enable row level security;
alter table public.holidays enable row level security;
create policy "HR manages holiday types" on public.holiday_types
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));
create policy "HR manages holidays" on public.holidays
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));

revoke all on public.holiday_types, public.holidays from anon, authenticated;
grant select, delete on public.holiday_types, public.holidays to authenticated;
grant insert (name, percent), update (percent) on public.holiday_types to authenticated;
grant insert (day, name, type_id) on public.holidays to authenticated;
