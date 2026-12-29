import type { SupabaseClient } from "@supabase/supabase-js";
import { BENEFITS, centavos, peso, type Benefit } from "./pay";
import { getReport, type Range, type Shift } from "./report";

/** Rows with a quantity and an amount. A minus amount is taken off the gross pay. */
export const TIME_ROWS = [
  { key: "ot", name: "OT hrs", unit: "Hours", minus: false },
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

/** What HR typed: amounts in centavos by key, and quantities by key with _qty behind it. */
export type Entries = Record<string, number>;
export type Slip = {
  no: string; name: string; from: string; to: string; stores: string;
  training: string; basic: string;
  /** Amounts are in centavos. Null shows a dash. */
  time: { name: string; training: string; basic: string; amount: number | null }[];
  extras: { name: string; amount: number | null }[];
  deductions: { name: string; amount: number | null }[];
  gross: number; compensation: number; deducted: number; net: number;
};
export type SlipRow = { id: string; employee_id: string; from_day: string; to_day: string; entries: Entries; final: Slip | null; finished_at: string | null };
type Person = { id: string; employee_no: string; first_name: string; last_name: string };
type Kind = "training" | "basic";

/** Minutes as hours with decimals, as on the payslip. */
const decimal = (minutes: number) => (minutes / 60).toFixed(2);
const some = (minutes: number) => (minutes ? decimal(minutes) : "");
const total = (rows: { amount: number | null }[]) => rows.reduce((sum, r) => sum + (r.amount ?? 0), 0);

export function buildSlip(person: Person, range: Range, shifts: Shift[], types: string[], entries: Entries): Slip {
  const paid = shifts.filter((s) => s.pay !== undefined);
  const minutes = (list: Shift[], kind?: Kind) => list.reduce((sum, s) => sum + (kind && s.rate!.kind !== kind ? 0 : s.minutes!), 0);
  const row = (name: string, list: Shift[]) => ({
    name, training: some(minutes(list, "training")), basic: some(minutes(list, "basic")),
    amount: list.length ? list.reduce((sum, s) => sum + s.pay!, 0) : null,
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
  const [ot, ...rest] = TIME_ROWS;
  const time = [
    { name: "Hourly wage", training: wage("training"), basic: wage("basic"), amount: null },
    row("Regular hrs", paid.filter((s) => !s.holiday)),
    typed(ot),
    ...names.map((n) => row(n, worked.get(n) ?? [])),
    ...rest.map(typed),
  ];
  const money = (list: readonly { key: string; name: string }[]) => list.map(({ key, name }) => ({ name, amount: entries[key] || null }));
  const extras = money(EXTRAS), deductions = money(DEDUCTIONS);
  const gross = total(time), compensation = total(extras), deducted = total(deductions);
  // The store with the most hours first.
  const stores = [...Map.groupBy(shifts, (s) => s.store)].sort((a, b) => b[1].length - a[1].length).map(([name]) => name).join(", ");
  return {
    no: person.employee_no, name: `${person.first_name} ${person.last_name}`, ...range, stores,
    training: some(minutes(paid, "training")), basic: some(minutes(paid, "basic")),
    time, extras, deductions, gross, compensation, deducted, net: gross + compensation - deducted,
  };
}

/** Why a payslip can't be finished yet, in words for HR. */
export function slipProblems(shifts: Shift[], slip: Slip): string[] {
  const count = (test: (s: Shift) => boolean) => shifts.filter(test).length;
  const missing = count((s) => s.status === "no_in" || s.status === "no_out");
  return [
    missing > 0 && `${missing === 1 ? "1 time in or time out is" : `${missing} times in or out are`} missing, so those hours are not paid. Add them in Attendance.`,
    count((s) => s.status === "working") > 0 && "This employee is timed in right now. Wait for the time out.",
    count((s) => s.minutes !== null && !s.rate) > 0 && "Some hours have no wage. Set it, or an earlier start date, on the employee's page.",
    slip.net < 0 && "The deductions are more than the pay.",
  ].filter((p) => p !== false);
}

/** Everything needed for the payslips of these dates, for all employees or one. Only for HR and super admins. */
export async function getSlips(supabase: SupabaseClient, range: Range, employeeId?: string) {
  const people = supabase.from("employees").select("id, employee_no, first_name, last_name, status").order("last_name").order("first_name");
  // Payslips that touch these dates, and for one employee all those that end in the same month.
  const rows = supabase.from("payslips").select("id, employee_id, from_day, to_day, entries, final, finished_at");
  const [employees, slips, types, totals] = await Promise.all([
    employeeId ? people.eq("id", employeeId) : people,
    (employeeId ? rows.eq("employee_id", employeeId) : rows).lte("from_day", range.to).gte("to_day", range.from).returns<SlipRow[]>(),
    supabase.from("holiday_types").select("name").order("percent", { ascending: false }).order("name"),
    getReport(supabase, range.from, range.to, true),
  ]);
  const error = employees.error ?? slips.error ?? types.error;
  if (error) throw error;
  const typeNames = types.data!.map((t) => t.name as string);
  return employees.data!.map((person) => {
    const shifts = totals.find((t) => t.id === person.id)?.shifts ?? [];
    const mine = slips.data!.filter((s) => s.employee_id === person.id);
    const row = mine.find((s) => s.from_day === range.from && s.to_day === range.to);
    return {
      person, shifts, row, others: mine.filter((s) => s !== row),
      build: (entries: Entries) => buildSlip(person, range, shifts, typeNames, entries),
    };
  });
}

/** The monthly contributions that no other payslip ending in this month has taken yet. */
export async function getContributions(supabase: SupabaseClient, employeeId: string, range: Range) {
  const month = range.to.slice(0, 7);
  const [benefits, taken] = await Promise.all([
    supabase.from("benefits").select("kind, employee_share").eq("employee_id", employeeId).returns<Pick<Benefit, "kind" | "employee_share">[]>(),
    supabase.from("payslips").select("from_day, to_day, entries").eq("employee_id", employeeId)
      .gte("to_day", `${month}-01`).lt("to_day", nextMonth(month)).returns<SlipRow[]>(),
  ]);
  if (benefits.error ?? taken.error) throw benefits.error ?? taken.error;
  const others = taken.data!.filter((s) => s.from_day !== range.from || s.to_day !== range.to);
  return Object.fromEntries(BENEFITS.map(({ kind }) => {
    const share = centavos(benefits.data!.find((b) => b.kind === kind)?.employee_share ?? 0);
    const already = others.reduce((sum, s) => sum + (s.entries[kind] ?? 0), 0);
    return [kind, { share, already, left: Math.max(0, share - already) }];
  }));
}
const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}-01`;
};
