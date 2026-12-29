-- Wages and government contributions. Only HR and super admins may see or change them.

-- One row per wage, from the day it starts. A raise is a new row, so old reports keep the old
-- wage. A mistake is removed and added again, so created_by is always who set that wage.
create table public.pay_rates (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  starts_on date not null,
  -- The payslip lists training hours apart from basic hours.
  kind text not null default 'basic' check (kind in ('basic', 'training')),
  hourly_rate numeric(8, 2) not null check (hourly_rate > 0),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  unique (employee_id, starts_on)
);
create index on public.pay_rates (created_by);

-- Amounts are per month, as typed by HR.
create table public.benefits (
  employee_id uuid not null references public.employees (id) on delete cascade,
  kind text not null check (kind in ('sss', 'philhealth', 'pagibig')),
  number text check (number ~ case kind when 'sss' then '^[0-9]{10}$' else '^[0-9]{12}$' end),
  employee_share numeric(8, 2) check (employee_share >= 0),
  company_share numeric(8, 2) check (company_share >= 0),
  primary key (employee_id, kind),
  -- Two employees can't have the same number.
  unique (kind, number)
);

alter table public.pay_rates enable row level security;
alter table public.benefits enable row level security;
create policy "HR manages wages" on public.pay_rates
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));
create policy "HR manages benefits" on public.benefits
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));

revoke all on public.pay_rates, public.benefits from anon, authenticated;
grant select, delete on public.pay_rates to authenticated;
grant insert (employee_id, starts_on, kind, hourly_rate) on public.pay_rates to authenticated;
grant select, insert, update on public.benefits to authenticated;
