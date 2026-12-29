-- Payslips. While a payslip is a draft, only what HR typed is kept, and the hours and pay come from
-- attendance. Finishing it keeps a copy of the whole payslip, so later changes can't alter it.
create extension if not exists btree_gist with schema extensions;

create table public.payslips (
  id uuid primary key default gen_random_uuid(),
  -- An employee with payslips can't be deleted by accident.
  employee_id uuid not null references public.employees (id),
  from_day date not null,
  to_day date not null check (to_day >= from_day),
  -- What HR typed. Amounts are in centavos.
  entries jsonb not null default '{}' check (jsonb_typeof(entries) = 'object'),
  -- The finished payslip, or null for a draft.
  final jsonb check (jsonb_typeof(final) = 'object'),
  finished_at timestamptz,
  finished_by uuid references auth.users (id) on delete set null,
  -- Nobody is paid twice for the same day, also when switching between weekly and monthly pay.
  constraint one_payslip_per_day exclude using gist
    (employee_id with =, daterange(from_day, to_day, '[]') with &&)
);
create index on public.payslips (from_day, to_day);
create index on public.payslips (finished_by);

create function private.guard_payslip() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.final is not null and (tg_op = 'DELETE' or new.final is not null) then
    raise exception 'finished payslip' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.finished_at := case when new.final is not null then now() end;
  new.finished_by := case when new.final is not null then auth.uid() end;
  return new;
end;
$$;
create trigger guard_payslip before insert or update or delete on public.payslips
  for each row execute function private.guard_payslip();
revoke all on function private.guard_payslip() from public;

alter table public.payslips enable row level security;
create policy "HR manages payslips" on public.payslips
  for all to authenticated using ((select private.is_hr())) with check ((select private.is_hr()));
revoke all on public.payslips from anon, authenticated;
grant select, delete on public.payslips to authenticated;
grant insert (employee_id, from_day, to_day, entries, final), update (entries, final) on public.payslips to authenticated;
