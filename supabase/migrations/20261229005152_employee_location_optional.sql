-- Attendance is recorded at the tablet's location, so an employee's own is optional.
alter table public.employees alter column location_id drop not null;
