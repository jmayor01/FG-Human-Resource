import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdvances, settle } from "./advances";
import { BENEFITS, centavos, contribution, peso, shiftPay, type Benefit } from "./pay";
import { dtrProblem, dtrState, getDtrs, type DtrState } from "./dtr";
import { atWork, getReport, isProblem, type Range, type Shift } from "./report";

/** Rows with a quantity and an amount. A minus amount is taken off the gross pay. */
export const TIME_ROWS = [
  { key: "sick", name: "Sick leave (days)", unit: "Days", minus: false },
  { key: "vacation", name: "Vacation leave (days)", unit: "Days", minus: false },
  { key: "late", name: "Lates (minutes)", unit: "Minutes", minus: true },
  { key: "undertime", name: "Undertime (minutes)", unit: "Minutes", minus: true },
  { key: "absent", name: "Absent (days)", unit: "Days", minus: true },
] as const;
export const EXTRAS = [
  { key: "tip", name: "Tip" }, { key: "incentive", name: "Incentive" },
  { key: "adjustment", name: "Adjustment" }, { key: "load", name: "Load allowance" }, { key: "gas", name: "Gas allowance" },
] as const;
export const DEDUCTIONS = [
  { key: "sss", name: "SSS premium" }, { key: "philhealth", name: "PhilHealth" }, { key: "pagibig", name: "HDMF (Pag-IBIG)" },
  { key: "cash", name: "Cash advance" }, { key: "charges", name: "Charges" },
] as const;

/**
 * What is on a payslip next to the attendance: amounts in centavos by key, and quantities by key with _qty behind it.
 * Contributions are computed, unless HR typed one. That one has a 1 by its key with _own behind it.
 */
export type Entries = Record<string, number>;
/** What finished payslips of the same month have, and each contribution: a fixed monthly amount if HR set one, and what they took. */
export type Month = { gross: number; basic: number; shares: Record<string, { fixed: number | null; already: number }> };
export type Slip = {
  no: string; name: string; from: string; to: string; stores: string;
  training: string; basic: string;
  /** Hours at each store, the most first. Payslips finished before this was added have none. */
  byStore?: { name: string; regular: string; holiday: string; overtime: string; total: string }[];
  /** Amounts are in centavos. Null shows a dash. */
  time: { name: string; training: string; basic: string; amount: number | null }[];
  extras: { name: string; amount: number | null }[];
  deductions: { name: string; amount: number | null }[];
  /** Pay for time worked at the normal wage, for the 13th month pay. Holiday extra and overtime are not in it. */
  base: number;
  gross: number; compensation: number; deducted: number; net: number;
};
export type SlipRow = { id: string; employee_id: string; from_day: string; to_day: string; entries: Entries; final: Slip | null; finished_at: string | null; paid_on: string | null };
type Person = { id: string; employee_no: string; first_name: string; last_name: string };
type Kind = "training" | "basic";

/** Minutes as hours with decimals, as on the payslip. */
const decimal = (minutes: number) => (minutes / 60).toFixed(2);
const some = (minutes: number) => (minutes ? decimal(minutes) : "");
const sumMinutes = (list: Shift[]) => list.reduce((sum, s) => sum + (s.minutes ?? 0), 0);
const total = (rows: { amount: number | null }[]) => rows.reduce((sum, r) => sum + (r.amount ?? 0), 0);

export function buildSlip(person: Person, range: Range, shifts: Shift[], types: string[], entries: Entries): Slip {
  const paid = shifts.filter((s) => s.pay !== undefined);
  type Part = (s: Shift) => number;
  const all: Part = (s) => s.minutes! - s.unpaid, overtime: Part = (s) => s.overtime, normal: Part = (s) => all(s) - s.overtime;
  const minutes = (list: Shift[], part: Part, kind?: Kind) => list.reduce((sum, s) => sum + (kind && s.rate!.kind !== kind ? 0 : part(s)), 0);
  const row = (name: string, list: Shift[], part = normal, pay: Part = (s) => s.pay! - s.overtimePay!) => ({
    name, training: some(minutes(list, part, "training")), basic: some(minutes(list, part, "basic")),
    amount: list.length ? list.reduce((sum, s) => sum + pay(s), 0) : null,
  });
  // More than one when the wage changed in these dates.
  const wage = (kind: Kind) => [...new Set(paid.filter((s) => s.rate!.kind === kind).map((s) => peso(centavos(s.rate!.hourly_rate))))].join(" / ");
  const typed = (r: (typeof TIME_ROWS)[number]) => ({
    name: r.name, training: "", basic: entries[`${r.key}_qty`] ? String(entries[`${r.key}_qty`]) : "",
    amount: entries[r.key] ? (r.minus ? -entries[r.key] : entries[r.key]) : null,
  });
  // Every holiday type has a row, and one worked at another percentage gets its own.
  const worked = Map.groupBy(paid.filter((s) => s.holiday), (s) => `${s.holiday!.type.name} (${s.holiday!.percent}%)`);
  const names = [...types.flatMap((t) => {
    const mine = [...worked.keys()].filter((k) => worked.get(k)![0].holiday!.type.name === t);
    return mine.length ? mine : [t];
  })];
  const time = [
    { name: "Hourly wage", training: wage("training"), basic: wage("basic"), amount: null },
    row("Regular hrs", paid.filter((s) => !s.holiday)),
    row("OT hrs", paid.filter((s) => s.overtime > 0), overtime, (s) => s.overtimePay!),
    ...names.map((n) => row(n, worked.get(n) ?? [])),
    ...TIME_ROWS.map(typed),
  ];
  const money = (list: readonly { key: string; name: string }[]) => list.map(({ key, name }) => ({ name, amount: entries[key] || null }));
  const extras = money(EXTRAS), deductions = money(DEDUCTIONS);
  const base = paid.reduce((sum, s) => sum + shiftPay(normal(s), s.rate!), 0)
    + (entries.sick ?? 0) + (entries.vacation ?? 0) - (entries.late ?? 0) - (entries.undertime ?? 0) - (entries.absent ?? 0);
  const gross = total(time), compensation = total(extras), deducted = total(deductions);
  // The store with the most hours first.
  const places = [...Map.groupBy(shifts, (s) => s.store)].sort((a, b) => sumMinutes(b[1]) - sumMinutes(a[1]));
  const byStore = [...Map.groupBy(paid, (s) => s.store)].sort((a, b) => sumMinutes(b[1]) - sumMinutes(a[1])).map(([name, list]) => ({
    name, regular: some(minutes(list.filter((s) => !s.holiday), normal)), holiday: some(minutes(list.filter((s) => s.holiday), normal)),
    overtime: some(minutes(list, overtime)), total: some(minutes(list, all)),
  }));
  return {
    no: person.employee_no, name: `${person.first_name} ${person.last_name}`, ...range, stores: places.map(([name]) => name).join(", "), byStore,
    training: some(minutes(paid, all, "training")), basic: some(minutes(paid, all, "basic")),
    time, extras, deductions, base, gross, compensation, deducted, net: gross + compensation - deducted,
  };
}

/** What a payslip should take for a contribution: the month's amount up to now, less what finished payslips took. */
export function dueShare(kind: string, slip: Slip, month: Month) {
  const { fixed, already } = month.shares[kind];
  const share = slip.gross <= 0 ? 0 : fixed ?? contribution(kind, month.gross + slip.gross, month.basic + slip.base).employee;
  return { share, due: slip.gross <= 0 ? 0 : Math.max(0, share - already) };
}

/** The payslip with the contributions computed, except those that HR typed. */
export function completeSlip(person: Person, range: Range, shifts: Shift[], types: string[], typed: Entries, month: Month) {
  const pay = buildSlip(person, range, shifts, types, typed);
  const entries = { ...typed };
  for (const { kind } of BENEFITS) if (!typed[`${kind}_own`]) entries[kind] = dueShare(kind, pay, month).due;
  return { entries, slip: buildSlip(person, range, shifts, types, entries) };
}

const LIMIT = 999999;

/** Reads one box: amounts in centavos, quantities as typed. Empty is null, and undefined is not a number. */
export function readEntry(field: string, typed: string): number | null | undefined {
  const text = typed.trim().replace(/,/g, "");
  if (!text) return null;
  const pattern = field === "adjustment" ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/;
  if (!pattern.test(text) || Math.abs(Number(text)) > LIMIT) return undefined;
  return field.endsWith("_qty") ? Number(text) : Math.round(Number(text) * 100);
}

/** Paid for a day of leave. */
export const DAY_HOURS = 8;

/** What a quantity is worth at an hourly wage in centavos. */
export function worth(row: (typeof TIME_ROWS)[number], quantity: number, wage: number) {
  return Math.round((row.unit === "Days" ? quantity * DAY_HOURS : quantity / 60) * wage);
}

/** Why a payslip can't be finished yet, in words for HR. */
export function slipProblems(shifts: Shift[], slip: Slip, dtr: DtrState | null): string[] {
  const count = (test: (s: Shift) => boolean) => shifts.filter(test).length;
  const missing = count(isProblem), breaks = count((s) => !!s.check);
  return [
    missing > 0 && `${missing === 1 ? "1 record is" : `${missing} records are`} missing, so the hours are not right. Add them in Attendance.`,
    breaks > 0 && `${breaks === 1 ? "1 full day has" : `${breaks} full days have`} no break logged. A manager checks this in Attendance, and then HR approves it.`,
    count(atWork) > 0 && "This employee is timed in right now. Wait for the time out.",
    count((s) => s.minutes !== null && !s.rate) > 0 && "Some hours have no wage. Set it, or an earlier start date, on the employee's page.",
    slip.net < 0 && "The deductions are more than the pay.",
    dtrProblem(dtr),
  ].filter((p) => p !== false && p !== null);
}

/** Everything needed for the payslips of these dates, for all employees or one. Only for HR and super admins. */
export async function getSlips(supabase: SupabaseClient, range: Range, employeeId?: string) {
  const inMonthOf = range.to.slice(0, 7);
  const people = supabase.from("employees").select("id, employee_no, first_name, last_name, position, status").order("last_name").order("first_name");
  const rows = supabase.from("payslips").select("id, employee_id, from_day, to_day, entries, final, finished_at, paid_on");
  const monthly = supabase.from("payslips").select("employee_id, from_day, to_day, entries, final").not("final", "is", null).gte("to_day", `${inMonthOf}-01`).lt("to_day", nextMonth(inMonthOf));
  const shared = supabase.from("benefits").select("employee_id, kind, employee_share");
  const [employees, slips, inMonth, benefits, types, totals, advances, dtrs] = await Promise.all([
    employeeId ? people.eq("id", employeeId) : people,
    (employeeId ? rows.eq("employee_id", employeeId) : rows).lte("from_day", range.to).gte("to_day", range.from).returns<SlipRow[]>(),
    (employeeId ? monthly.eq("employee_id", employeeId) : monthly).returns<SlipRow[]>(),
    (employeeId ? shared.eq("employee_id", employeeId) : shared).returns<(Benefit & { employee_id: string })[]>(),
    supabase.from("holiday_types").select("name").order("percent", { ascending: false }).order("name"),
    getReport(supabase, range.from, range.to, true),
    getAdvances(supabase, employeeId),
    getDtrs(supabase, range),
  ]);
  const error = employees.error ?? slips.error ?? inMonth.error ?? benefits.error ?? types.error;
  if (error) throw error;
  const typeNames = types.data!.map((t) => t.name as string);
  const isThis = (s: SlipRow) => s.from_day === range.from && s.to_day === range.to;

  return employees.data!.map((person) => {
    const shifts = totals.find((t) => t.id === person.id)?.shifts ?? [];
    // Without attendance there is no time record to approve.
    const dtr = shifts.length > 0 ? dtrState(shifts, dtrs.get(person.id)) : null;
    const mine = slips.data!.filter((s) => s.employee_id === person.id);
    const row = mine.find(isThis);
    const finished = inMonth.data!.filter((s) => s.employee_id === person.id && !isThis(s));
    const month: Month = {
      gross: finished.reduce((sum, s) => sum + s.final!.gross, 0), basic: finished.reduce((sum, s) => sum + (s.final!.base ?? s.final!.gross), 0),
      shares: Object.fromEntries(BENEFITS.map(({ kind }) => {
        const fixed = benefits.data!.find((b) => b.employee_id === person.id && b.kind === kind)?.employee_share ?? null;
        return [kind, { fixed: fixed === null ? null : centavos(fixed), already: finished.reduce((sum, s) => sum + (s.entries[kind] ?? 0), 0) }];
      })),
    };
    // Without what this payslip itself takes.
    const advance = settle(advances.byEmployee.get(person.id) ?? [], (advances.taken.get(person.id) ?? 0) - (row?.entries.cash ?? 0), range.to);
    const build = (typed: Entries) => completeSlip(person, range, shifts, typeNames, typed, month);
    const { entries, slip: now } = build(row?.entries ?? (advance.due > 0 ? { cash: advance.due } : {}));
    return {
      person, shifts, row, others: mine.filter((s) => s !== row), month, owed: advance.balance, entries, build, typeNames, dtr,
      /** As it would be with today's attendance. */
      now,
      /** The finished payslip, or how it looks now. */
      slip: row?.final ?? now,
      problems: [...slipProblems(shifts, now, dtr),
        ...(!row?.final && (entries.cash ?? 0) > advance.balance ? ["The cash advance on it is more than what is left to repay."] : [])],
      minutes: shifts.reduce((sum, s) => sum + (s.minutes ?? 0), 0),
    };
  });
}
export type Found = Awaited<ReturnType<typeof getSlips>>[number];

/** Those who belong on the payroll of these dates. */
export const onPayroll = (all: Found[]) => all.filter((e) => e.shifts.length > 0 || e.row || e.others.length > 0 || e.person.status === "active");

export type PayState = "paid" | "finished" | "other" | "fix" | "dtr" | "draft" | "ready" | "none";
export const payState = (e: Found): PayState =>
  e.row?.final ? (e.row.paid_on ? "paid" : "finished")
  : !e.row && e.others.length > 0 ? "other"
  : e.problems.length > 0 && (e.shifts.length > 0 || e.row) ? (e.problems.length === 1 && dtrProblem(e.dtr) ? "dtr" : "fix")
  : e.row ? "draft" : e.minutes > 0 ? "ready" : "none";

export const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}-01`;
};
