import type { SupabaseClient } from "@supabase/supabase-js";
import { centavos } from "./pay";

export type Advance = { id: string; employee_id: string; kind: "advance" | "repayment"; day: string; amount: number; per_payday: number | null; note: string | null };
/** In centavos: what is still owed, and what the next payslip should take. */
export type Balance = { rows: Advance[]; balance: number; due: number };

const PAGE = 1000;

/** Repayments go to the oldest advance first. Advances after `until` are owed, but not due yet. */
export function settle(rows: Advance[], taken: number, until?: string): Balance {
  const sum = (kind: Advance["kind"]) => rows.reduce((total, r) => total + (r.kind === kind ? centavos(r.amount) : 0), 0);
  let repaid = taken + sum("repayment"), due = 0;
  const balance = sum("advance") - repaid;
  for (const row of rows.filter((r) => r.kind === "advance").sort((a, b) => a.day.localeCompare(b.day))) {
    const left = Math.max(0, centavos(row.amount) - repaid);
    repaid = Math.max(0, repaid - centavos(row.amount));
    if (!until || row.day <= until) due += row.per_payday === null ? left : Math.min(left, centavos(row.per_payday));
  }
  return { rows, balance, due };
}

/** All cash advances, and what payslips have taken for them, by employee. Only for HR and super admins. */
export async function getAdvances(supabase: SupabaseClient, employeeId?: string) {
  const rows: Advance[] = [];
  for (let page = 0; rows.length === page * PAGE; page++) {
    const query = supabase.from("cash_advances").select("id, employee_id, kind, day, amount, per_payday, note")
      .order("day", { ascending: false }).order("id").range(page * PAGE, (page + 1) * PAGE - 1);
    const { data, error } = await (employeeId ? query.eq("employee_id", employeeId) : query).returns<Advance[]>();
    if (error) throw error;
    if (data.length === 0) break;
    rows.push(...data);
  }
  const query = supabase.from("cash_repaid").select("employee_id, repaid");
  const { data, error } = await (employeeId ? query.eq("employee_id", employeeId) : query);
  if (error) throw error;
  return {
    byEmployee: Map.groupBy(rows, (r) => r.employee_id),
    taken: new Map(data.map((r) => [r.employee_id as string, r.repaid as number])),
  };
}
