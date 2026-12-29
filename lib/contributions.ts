import type { SupabaseClient } from "@supabase/supabase-js";
import { BENEFITS, centavos, contribution, type Benefit } from "./pay";
import { nextMonth, type SlipRow } from "./payslip";

type Person = { id: string; employee_no: string; first_name: string; last_name: string };

/** A month from the address, or this one. */
export const readMonth = (asked: string | null | undefined, today: string) => (asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : today.slice(0, 7));

/**
 * What finished payslips that end in a month took for each contribution, with the company's part.
 * In centavos. Only for HR and super admins.
 */
export async function getMonth(supabase: SupabaseClient, month: string) {
  const [people, benefits, slips] = await Promise.all([
    supabase.from("employees").select("id, employee_no, first_name, last_name").order("last_name").order("first_name").returns<Person[]>(),
    supabase.from("benefits").select("employee_id, kind, number, employee_share, company_share").returns<(Benefit & { employee_id: string })[]>(),
    supabase.from("payslips").select("employee_id, entries, final").not("final", "is", null).gte("to_day", `${month}-01`).lt("to_day", nextMonth(month)).returns<SlipRow[]>(),
  ]);
  const error = people.error ?? benefits.error ?? slips.error;
  if (error) throw error;
  return people.data!.flatMap((person) => {
    const mine = slips.data!.filter((s) => s.employee_id === person.id);
    if (!mine.length) return [];
    const gross = mine.reduce((sum, s) => sum + s.final!.gross, 0), basic = mine.reduce((sum, s) => sum + (s.final!.base ?? s.final!.gross), 0);
    const parts = BENEFITS.map(({ kind }) => {
      const benefit = benefits.data!.find((b) => b.employee_id === person.id && b.kind === kind);
      const computed = contribution(kind, gross, basic);
      // An amount that HR set for the employee goes before the computed one.
      const share = (set: number | null | undefined, otherwise: number) => (set === null || set === undefined ? otherwise : centavos(set));
      return {
        kind, number: benefit?.number ?? "",
        employee: mine.reduce((sum, s) => sum + (s.entries[kind] ?? 0), 0),
        company: share(benefit?.company_share, computed.company),
        /** The monthly amount, to compare with what was taken. */
        expected: share(benefit?.employee_share, computed.employee),
      };
    });
    return [{ person, parts }];
  });
}
