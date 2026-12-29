import type { SupabaseClient } from "@supabase/supabase-js";

export type Rate = { id: string; employee_id: string; starts_on: string; kind: "basic" | "training"; hourly_rate: number };
export type Benefit = { kind: string; number: string | null; employee_share: number | null; company_share: number | null };

/** The government contributions, and how many digits each number has. */
export const BENEFITS = [
  { kind: "sss", name: "SSS", numberName: "SSS number", digits: 10 },
  { kind: "philhealth", name: "PhilHealth", numberName: "PhilHealth number", digits: 12 },
  { kind: "pagibig", name: "Pag-IBIG", numberName: "Pag-IBIG MID number", digits: 12 },
];

/** Money is added up in whole centavos, so nothing is lost to rounding. */
export const centavos = (pesos: number) => Math.round(pesos * 100);
export const peso = (amount: number) =>
  `₱${(amount / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Wages, newest first. Only HR and super admins get any. */
export async function getRates(supabase: SupabaseClient, employeeId?: string): Promise<Rate[]> {
  const query = supabase.from("pay_rates").select("id, employee_id, starts_on, kind, hourly_rate").order("starts_on", { ascending: false });
  const { data, error } = await (employeeId ? query.eq("employee_id", employeeId) : query);
  if (error) throw error;
  return data;
}

/** The wage that applies on a day, out of one employee's wages, newest first. */
export const rateOn = (rates: Rate[], day: string) => rates.find((r) => r.starts_on <= day);

/** The percentage is of the hourly wage, for hours worked that day. */
export type Holiday = { day: string; name: string; percent: number; type: { name: string } };

/** Holidays from one date to another. Only HR and super admins get any. */
export async function getHolidays(supabase: SupabaseClient, from: string, to: string): Promise<Holiday[]> {
  const { data, error } = await supabase.from("holidays").select("day, name, percent, type:holiday_types(name)")
    .gte("day", from).lte("day", to).order("day").returns<Holiday[]>();
  if (error) throw error;
  return data;
}

/** Pay for one shift, rounded to the centavo. */
export const shiftPay = (minutes: number, rate: Rate, percent = 100) =>
  Math.round((minutes * centavos(rate.hourly_rate) * percent) / 6000);
