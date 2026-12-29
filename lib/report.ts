import type { SupabaseClient } from "@supabase/supabase-js";
import { getHolidays, getRates, rateOn, shiftPay, type Holiday, type Rate } from "./pay";
import { addDays, manilaDate } from "./time";

/** One time in with its time out, or a record whose partner is missing. */
export type Shift = {
  employeeId: string;
  employeeNo: string;
  name: string;
  /** The Philippine date it started. */
  day: string;
  store: string;
  timeIn: string | null;
  timeOut: string | null;
  minutes: number | null;
  status: "ok" | "working" | "no_out" | "no_in";
  /** Only when pay was asked for. Without one, no wage was set for that day. */
  rate?: Rate;
  holiday?: Holiday;
  /** In centavos. With the holiday part, which is also given apart. */
  pay?: number;
  holidayPay?: number;
};
export type Total = { id: string; no: string; name: string; days: number; minutes: number; problems: number; shifts: Shift[];
  /** Pay in centavos, how much of it is extra for holidays, and the minutes left out of it because no wage was set for that day. */
  pay: number; holidayPay: number; noWage: number };

export const STATUS = { ok: "", working: "Still working", no_out: "No time out", no_in: "No time in" };

const isDay = (text?: string): text is string =>
  !!text && /^\d{4}-\d{2}-\d{2}$/.test(text) && new Date(`${text}T00:00:00Z`).toJSON()?.slice(0, 10) === text;

export type Range = { from: string; to: string };
export const PERIODS = { week: "Weekly", half: "Twice a month", month: "Monthly" };
export type Period = keyof typeof PERIODS;

/** The week (Monday to Sunday), half month (1 to 15, or 16 to the end) or month a day is in. */
export function periodOf(period: Period, day: string): Range {
  if (period === "week") {
    const from = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
    return { from, to: addDays(from, 6) };
  }
  const month = day.slice(0, 8);
  if (period === "half" && Number(day.slice(8)) <= 15) return { from: `${month}01`, to: `${month}15` };
  const nextMonth = addDays(`${month}28`, 4).slice(0, 8);
  return { from: `${month}${period === "half" ? "16" : "01"}`, to: addDays(`${nextMonth}01`, -1) };
}

/** The latest periods up to today, oldest first. */
export function latestPeriods(period: Period) {
  const periods = [periodOf(period, manilaDate())];
  for (let more = period === "week" ? 3 : 1; more > 0; more--) periods.unshift(periodOf(period, addDays(periods[0].from, -1)));
  return periods;
}

/** The dates asked for in the address, or this half of the month. */
export function readRange(asked: { from?: string; to?: string }) {
  const { from, to } = asked;
  if (isDay(from) && isDay(to) && from <= to && addDays(from, 366) >= to) return { from, to };
  return periodOf("half", manilaDate());
}

/** Every shift that started from one Philippine date to another. */
export async function getShifts(supabase: SupabaseClient, from: string, to: string): Promise<Shift[]> {
  const { data, error } = await supabase.rpc("attendance_report", { p_from: from, p_to: to });
  if (error) throw error;
  return data;
}

/** With pay, only for HR and super admins. A store limits it to shifts that started there. */
export async function getReport(supabase: SupabaseClient, from: string, to: string, withPay = false, store?: string) {
  const [shifts, rates, holidays] = await Promise.all([
    getShifts(supabase, from, to), withPay ? getRates(supabase) : [], withPay ? getHolidays(supabase, from, to) : [],
  ]);
  const holidayOn = new Map(holidays.map((h) => [h.day, h]));
  const wages = Map.groupBy(rates, (r) => r.employee_id);
  const totals = new Map<string, Total>();
  for (const shift of shifts) {
    if (store && shift.store !== store) continue;
    const total = totals.get(shift.employeeId)
      ?? { id: shift.employeeId, no: shift.employeeNo, name: shift.name, days: 0, minutes: 0, problems: 0, shifts: [], pay: 0, holidayPay: 0, noWage: 0 };
    totals.set(shift.employeeId, total);
    total.shifts.push(shift);
    total.minutes += shift.minutes ?? 0;
    shift.holiday = holidayOn.get(shift.day);
    if (withPay && shift.minutes !== null) {
      shift.rate = rateOn(wages.get(shift.employeeId) ?? [], shift.day);
      if (shift.rate) {
        shift.pay = shiftPay(shift.minutes, shift.rate, shift.holiday?.percent);
        shift.holidayPay = shift.pay - shiftPay(shift.minutes, shift.rate);
        total.pay += shift.pay;
        total.holidayPay += shift.holidayPay;
      } else total.noWage += shift.minutes;
    }
    if (shift.status === "no_in" || shift.status === "no_out") total.problems += 1;
  }
  for (const total of totals.values()) total.days = new Set(total.shifts.map((s) => s.day)).size;
  return [...totals.values()];
}
