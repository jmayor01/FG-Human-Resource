import type { NextRequest } from "next/server";
import { getReport, readRange, STATUS } from "@/lib/report";
import { isHr } from "@/lib/roles";
import { getStores } from "@/lib/stores";
import { requireStaff } from "@/lib/supabase";
import { manilaClock, manilaDate } from "@/lib/time";

/** Quotes a value, and stops Excel from running one that looks like a formula. */
const cell = (value: string | number) => {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return `"${text.replace(/"/g, '""')}"`;
};
const decimal = (minutes: number) => (minutes / 60).toFixed(2);

export async function GET(request: NextRequest) {
  const { supabase, staff } = await requireStaff();
  const asked = request.nextUrl.searchParams;
  const { from, to } = readRange({ from: asked.get("from") ?? undefined, to: asked.get("to") ?? undefined });
  const daily = asked.has("daily");
  const pay = asked.has("pay") && isHr(staff.role);
  const { store } = await getStores(supabase, asked.get("store"));
  const totals = await getReport(supabase, from, to, pay, store?.name);
  const pesos = (amount?: number) => amount === undefined ? "" : (amount / 100).toFixed(2);
  const rows = daily
    ? [["Employee number", "Name", "Date", "Store", "Time in", "Time out", "Time out date", "Minutes", "Hours", "Note", ...(pay ? ["Wage type", "Hourly wage", "Holiday", "Holiday type", "Holiday %", "Basic pay", "Holiday extra", "Total pay"] : [])],
      ...totals.flatMap((t) => t.shifts.map((s) => [
        t.no, t.name, s.day, s.store, s.timeIn ? manilaClock(s.timeIn) : "", s.timeOut ? manilaClock(s.timeOut) : "",
        s.timeOut ? manilaDate(new Date(s.timeOut)) : "", s.minutes ?? "", s.minutes === null ? "" : decimal(s.minutes), STATUS[s.status],
        ...(pay ? [s.rate ? (s.rate.kind === "training" ? "Training" : "Basic") : "", s.rate?.hourly_rate.toFixed(2) ?? "",
          s.holiday?.name ?? "", s.holiday?.type.name ?? "", s.holiday?.percent ?? "",
          ...(s.pay === undefined ? ["", "", ""] : [pesos(s.pay - s.holidayPay!), pesos(s.holidayPay), pesos(s.pay)])] : []),
      ]))]
    : [["Employee number", "Name", "Store", "From", "To", "Days", "Minutes", "Hours", "Records to fix", ...(pay ? ["Basic pay", "Holiday extra", "Total pay", "Hours without a wage"] : [])],
      ...totals.map((t) => [t.no, t.name, store?.name ?? "All stores", from, to, t.days, t.minutes, decimal(t.minutes), t.problems,
        ...(pay ? [pesos(t.pay - t.holidayPay), pesos(t.holidayPay), pesos(t.pay), decimal(t.noWage)] : [])])];
  const place = store ? `${store.name.replace(/[^A-Za-z0-9]+/g, "-")}-` : "";
  // The mark at the start makes Excel read names with ñ correctly.
  return new Response(`\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="attendance-${place}${daily ? "daily" : "totals"}-${from}-to-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
