-- Cash advances, when payslips were paid, and totals for the payroll pages.

alter table public.payslips add column paid_on date check (paid_on is null or final is not null);
grant update (paid_on) on public.payslips to authenticated;

-- A finished payslip can now be marked as paid. Everything else on it still can't change.
create or replace function private.guard_payslip() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.final is not null then raise exception 'finished payslip' using errcode = 'P0001'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.final is not null and new.final is not null then
    if new.final <> old.final or new.entries <> old.entries then
      raise exception 'finished payslip' using errcode = 'P0001';
    end if;
    return new;
  end if;
  new.finished_at := case when new.final is not null then now() end;
  new.finished_by := case when new.final is not null then auth.uid() end;
  if new.final is null then new.paid_on := null; end if;
  return new;
end;
$$;

-- Money given ahead of pay. It is repaid by the cash advance line on payslips, or by a repayment here.
create table public.cash_advances (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  kind text not null default 'advance' check (kind in ('advance', 'repayment')),
  day date not null,
  amount numeric(8, 2) not null check (amount > 0),
  -- How much each payslip takes. Null takes everything at once.
  per_payday numeric(8, 2) check (per_payday > 0),
  note text check (length(note) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index on public.cash_advances (employee_id);
create index on public.cash_advances (created_by);
alter table public.cash_advances enable row level security;
create policy "HR manages cash advances" on public.cash_advances
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));
revoke all on public.cash_advances from anon, authenticated;
grant select, delete on public.cash_advances to authenticated;
grant insert (employee_id, kind, day, amount, per_payday, note) on public.cash_advances to authenticated;

-- What payslips took for cash advances, in centavos.
create view public.cash_repaid with (security_invoker = on) as
  select employee_id, sum((entries ->> 'cash')::numeric)::bigint as repaid
    from public.payslips where entries ? 'cash' group by employee_id;

-- Basic pay on finished payslips by year, in centavos. Payslips from before "base" was kept use their regular hours.
create view public.year_basic with (security_invoker = on) as
  select employee_id, extract(year from to_day)::int as year, count(*)::int as payslips,
      sum(coalesce((final ->> 'base')::numeric, (final #>> '{time,1,amount}')::numeric, 0))::bigint as basic
    from public.payslips where final is not null group by employee_id, extract(year from to_day);
revoke all on public.cash_repaid, public.year_basic from anon, authenticated;
grant select on public.cash_repaid, public.year_basic to authenticated;
