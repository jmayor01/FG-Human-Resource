import type { SupabaseClient } from "@supabase/supabase-js";

export const readYear = (asked: string | null | undefined, today: string) => (asked && /^20\d\d$/.test(asked) ? Number(asked) : Number(today.slice(0, 4)));

/** A twelfth of the basic pay on finished payslips that end in a year, in centavos. Only for HR and super admins. */
export async function getThirteenth(supabase: SupabaseClient, year: number) {
  const [people, totals] = await Promise.all([
    supabase.from("employees").select("id, employee_no, first_name, last_name").order("last_name").order("first_name"),
    supabase.from("year_basic").select("employee_id, payslips, basic").eq("year", year),
  ]);
  const error = people.error ?? totals.error;
  if (error) throw error;
  return people.data!.flatMap((person) => {
    const mine = totals.data!.find((t) => t.employee_id === person.id);
    return mine ? [{ person, payslips: mine.payslips as number, basic: mine.basic as number, amount: Math.round((mine.basic as number) / 12) }] : [];
  });
}
