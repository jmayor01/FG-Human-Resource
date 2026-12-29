import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DAY_MINUTES, getHolidays, getRates, HOLIDAY_OVERTIME_PERCENT, OVERTIME_PERCENT, rateOn, shiftPay, type Holiday, type Rate,
} from "./pay";
import { addDays, manilaDate } from "./time";

/** One time in with its time out, or a record whose partner is missing. */
export type Shift = {
  employeeId: string;
  employeeNo: string;
  name: string;
  /** The Philippine date the work started. After a break or a move past midnight that is still the first day. */
  day: string;
  store: string;
  storeId: string;
  timeIn: string | null;
  timeOut: string | null;
  minutes: number | null;
  status: "ok" | "working" | "on_break" | "no_out" | "no_in" | "no_back";
  /** It ended with the start of a break, or started with the end of one. */
  break: boolean;
  back: boolean;
  /** Minutes of the break that ended when this shift started. They are not in the hours. */
  rest: number;
  /** When and where that break started, also when the shift before it is left out of the list. */
  restFrom?: string;
  restAt?: string;
  /** Only on the last shift of a full day without a break. */
  check?: BreakCheck;
  /** How many of the minutes are overtime, in full hours a day, and how many are past the last full hour and not paid. */
  overtime: number;
  unpaid: number;
  /** Only when pay was asked for. Without one, no wage was set for that day. */
  rate?: Rate;
  holiday?: Holiday;
  /** In centavos. With the holiday extra and the pay for overtime, which are also given apart. */
  pay?: number;
  holidayPay?: number;
  overtimePay?: number;
};
type CheckRow = {
  employee_id: string; day: string; break_start: string | null; break_end: string | null; note: string | null;
  checked_by: string | null; checked_at: string | null; sent_back: string | null; approved_at: string | null;
};
/** First a manager says what happened, then HR approves it. Without a start there was no break. */
export type BreakCheck = {
  state: "check" | "approve"; start: string | null; end: string | null; note: string | null; by: string | null; at: string | null; sentBack: string | null;
};
export type Total = { id: string; no: string; name: string; days: number; minutes: number; overtime: number; unpaid: number; problems: number; breaks: number;
  /** Minutes of break. */
  rest: number; shifts: Shift[];
  /** Pay in centavos, how much of it is extra for holidays and pay for overtime, and the minutes left out of it because no wage was set for that day. */
  pay: number; holidayPay: number; overtimePay: number; noWage: number };

export const STATUS = { ok: "", working: "Still working", no_out: "No time out", no_in: "No time in", on_break: "On break", no_back: "Break not ended" };
/** A record is missing, so the hours are not right. */
export const isProblem = (s: Shift) => s.status === "no_in" || s.status === "no_out" || s.status === "no_back";
export const atWork = (s: Shift) => s.status === "working" || s.status === "on_break";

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
  const [{ data, error }, checks] = await Promise.all([
    supabase.rpc("attendance_report", { p_from: from, p_to: to }),
    supabase.from("break_checks").select("employee_id, day, break_start, break_end, note, checked_by, checked_at, sent_back, approved_at")
      .gte("day", from).lte("day", to).returns<CheckRow[]>(),
  ]);
  if (error ?? checks.error) throw error ?? checks.error;
  for (const day of Map.groupBy(data as Shift[], (s) => `${s.employeeId} ${s.day}`).values()) {
    day.forEach((s, i) => {
      const before = day[i - 1];
      s.rest = 0;
      if (!before?.break) return;
      if (s.back) [s.rest, s.restFrom, s.restAt] = [clockMinutes(before.timeOut!, s.timeIn!), before.timeOut!, before.store];
      // They timed out without ending their break, so that is what is missing.
      else if (s.status === "no_in") s.status = "no_back";
    });
    markOvertime(day);
    markBreak(day, checks.data!.find((c) => c.employee_id === day[0].employeeId && c.day === day[0].day));
  }
  return data;
}

/** From one clock minute to the other, as the database counts work. */
export const clockMinutes = (from: string, to: string) => Math.floor(Date.parse(to) / 60000) - Math.floor(Date.parse(from) / 60000);

export type Step = { kind: "work" | "break" | "away"; from: string | null; to: string | null; minutes: number | null; place: string; missing?: "in" | "out" | "back" };

/** One employee's day, or their part of it at one store: the totals, and each step of it in order. */
export function readDay(shifts: Shift[]) {
  const steps: Step[] = [], add = (key: "minutes" | "rest" | "overtime") => shifts.reduce((total, s) => total + (s[key] ?? 0), 0);
  shifts.forEach((s, i) => {
    const before = shifts[i - 1];
    if (s.rest) steps.push({ kind: "break", from: s.restFrom!, to: s.timeIn, minutes: s.rest, place: s.restAt! });
    // Time away that nobody called a break. A move takes no time.
    else if (before?.timeOut && !before.break && s.timeIn && clockMinutes(before.timeOut, s.timeIn) > 0)
      steps.push({ kind: "away", from: before.timeOut, to: s.timeIn, minutes: clockMinutes(before.timeOut, s.timeIn), place: "" });
    steps.push({ kind: "work", from: s.timeIn, to: s.timeOut, minutes: s.minutes, place: s.store, missing: !s.timeIn ? "in" : s.status === "no_out" ? "out" : undefined });
    const unended = s.break && (s.status === "no_back" || shifts[i + 1]?.status === "no_back");
    if (s.status === "on_break" || unended) steps.push({ kind: "break", from: s.timeOut, to: null, minutes: null, place: s.store, missing: unended ? "back" : undefined });
  });
  const last = shifts.at(-1);
  return {
    steps, breaks: steps.filter((s) => s.kind === "break"),
    timeIn: shifts[0]?.timeIn ?? null,
    // The start of a break is not the end of the day.
    timeOut: last && !last.break ? last.timeOut : null,
    minutes: add("minutes"), rest: add("rest"), overtime: add("overtime"),
    stores: [...new Set(shifts.map((s) => s.store))].join(", "),
  };
}

/** Time away between two shifts that counts as a break, when the employee timed out for it. */
const AWAY_MINUTES = 30;
const minutesTo = (from: Shift, to: Shift) => (Date.parse(to.timeIn!) - Date.parse(from.timeOut!)) / 60000;

/** Marks the full hours after a normal day as overtime, on the last shifts of one employee's day. */
function markOvertime(day: Shift[]) {
  let left = DAY_MINUTES;
  let full = Math.floor(Math.max(0, day.reduce((sum, s) => sum + (s.minutes ?? 0), 0) - left) / 60) * 60;
  for (const shift of day) {
    const over = Math.max(0, (shift.minutes ?? 0) - left);
    left = Math.max(0, left - (shift.minutes ?? 0));
    shift.overtime = Math.min(over, full);
    shift.unpaid = over - shift.overtime;
    full -= shift.overtime;
  }
}

/** A full day without a break has to be checked by a manager and approved by HR. It is marked on the last shift. */
function markBreak(day: Shift[], row?: CheckRow) {
  const worked = day.reduce((sum, s) => sum + (s.minutes ?? 0), 0);
  if (worked < DAY_MINUTES || day.some((s) => s.status !== "ok" || s.back)) return;
  if (day.slice(1).some((s, i) => minutesTo(day[i], s) >= AWAY_MINUTES)) return;
  // An approved break that is no longer in the attendance was cancelled, so it starts again.
  if (row?.approved_at && !row.break_start) return;
  const waiting = row?.checked_at && !row.approved_at ? row : undefined;
  day.at(-1)!.check = {
    state: waiting ? "approve" : "check", start: waiting?.break_start ?? null, end: waiting?.break_end ?? null,
    note: waiting?.note ?? null, by: waiting?.checked_by ?? null, at: waiting?.checked_at ?? null, sentBack: row?.sent_back ?? null,
  };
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
      ?? { id: shift.employeeId, no: shift.employeeNo, name: shift.name, days: 0, minutes: 0, overtime: 0, unpaid: 0, problems: 0, breaks: 0, rest: 0, shifts: [], pay: 0, holidayPay: 0, overtimePay: 0, noWage: 0 };
    totals.set(shift.employeeId, total);
    total.shifts.push(shift);
    total.minutes += shift.minutes ?? 0;
    total.overtime += shift.overtime;
    total.rest += shift.rest;
    total.unpaid += shift.unpaid;
    shift.holiday = holidayOn.get(shift.day);
    if (withPay && shift.minutes !== null) {
      shift.rate = rateOn(wages.get(shift.employeeId) ?? [], shift.day);
      if (shift.rate) {
        const normal = shift.minutes - shift.overtime - shift.unpaid, percent = shift.holiday?.percent ?? 100;
        const extra = shift.holiday ? HOLIDAY_OVERTIME_PERCENT : OVERTIME_PERCENT;
        const pay = shiftPay(normal, shift.rate, percent);
        shift.holidayPay = pay - shiftPay(normal, shift.rate);
        shift.overtimePay = shiftPay(shift.overtime, shift.rate, (percent * (100 + extra)) / 100);
        shift.pay = pay + shift.overtimePay;
        total.pay += shift.pay;
        total.holidayPay += shift.holidayPay;
        total.overtimePay += shift.overtimePay;
      } else total.noWage += shift.minutes;
    }
    if (isProblem(shift)) total.problems += 1;
    if (shift.check) total.breaks += 1;
  }
  for (const total of totals.values()) total.days = new Set(total.shifts.map((s) => s.day)).size;
  return [...totals.values()];
}
