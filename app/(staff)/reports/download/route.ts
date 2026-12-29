import type { NextRequest } from "next/server";
import { csvFile, pesos } from "@/lib/csv";
import { getReport, readRange, STATUS } from "@/lib/report";
import { isHr } from "@/lib/roles";
import { getStores } from "@/lib/stores";
import { requireStaff } from "@/lib/supabase";
import { manilaClock, manilaDate } from "@/lib/time";

const decimal = (minutes: number) => (minutes / 60).toFixed(2);

export async function GET(request: NextRequest) {
  const { supabase, staff } = await requireStaff();
  const asked = request.nextUrl.searchParams;
  const { from, to } = readRange({ from: asked.get("from") ?? undefined, to: asked.get("to") ?? undefined });
  const daily = asked.has("daily");
  const pay = asked.has("pay") && isHr(staff.role);
  const { store } = await getStores(supabase, asked.get("store"));
  const totals = await getReport(supabase, from, to, pay, store?.name);
  const rows = daily
    ? [["Employee number", "Name", "Date", "Store", "Time in", "Time out", "Time out date", "Break before, minutes", "Minutes", "Hours", "Overtime hours", "Minutes not paid", "Note", ...(pay ? ["Wage type", "Hourly wage", "Holiday", "Holiday type", "Holiday %", "Basic pay", "Holiday extra", "Overtime pay", "Total pay"] : [])],
      ...totals.flatMap((t) => t.shifts.map((s) => [
        t.no, t.name, s.day, s.store, s.timeIn ? manilaClock(s.timeIn) : "", s.timeOut ? manilaClock(s.timeOut) : "",
        s.timeOut ? manilaDate(new Date(s.timeOut)) : "", s.rest || "", s.minutes ?? "", s.minutes === null ? "" : decimal(s.minutes), s.minutes === null ? "" : decimal(s.overtime), s.unpaid, s.check ? "No break logged" : STATUS[s.status],
        ...(pay ? [s.rate ? (s.rate.kind === "training" ? "Training" : "Basic") : "", s.rate?.hourly_rate.toFixed(2) ?? "",
          s.holiday?.name ?? "", s.holiday?.type.name ?? "", s.holiday?.percent ?? "",
          ...(s.pay === undefined ? ["", "", "", ""] : [pesos(s.pay - s.holidayPay! - s.overtimePay!), pesos(s.holidayPay), pesos(s.overtimePay), pesos(s.pay)])] : []),
      ]))]
    : [["Employee number", "Name", "Store", "From", "To", "Days", "Minutes", "Hours", "Overtime hours", "Break hours", "Minutes not paid", "Records to fix", ...(pay ? ["Basic pay", "Holiday extra", "Overtime pay", "Total pay", "Hours without a wage"] : [])],
      ...totals.map((t) => [t.no, t.name, store?.name ?? "All stores", from, to, t.days, t.minutes, decimal(t.minutes), decimal(t.overtime), decimal(t.rest), t.unpaid, t.problems,
        ...(pay ? [pesos(t.pay - t.holidayPay - t.overtimePay), pesos(t.holidayPay), pesos(t.overtimePay), pesos(t.pay), decimal(t.noWage)] : [])])];
  const place = store ? `${store.name.replace(/[^A-Za-z0-9]+/g, "-")}-` : "";
  return csvFile(`attendance-${place}${daily ? "daily" : "totals"}-${from}-to-${to}`, rows);
}
