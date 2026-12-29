import type { NextRequest } from "next/server";
import { getReport, readRange, STATUS } from "@/lib/report";
import { requireStaff } from "@/lib/supabase";
import { manilaClock, manilaDate } from "@/lib/time";

/** Quotes a value, and stops Excel from running one that looks like a formula. */
const cell = (value: string | number) => {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return `"${text.replace(/"/g, '""')}"`;
};
const decimal = (minutes: number) => (minutes / 60).toFixed(2);

export async function GET(request: NextRequest) {
  const { supabase } = await requireStaff();
  const asked = request.nextUrl.searchParams;
  const { from, to } = readRange({ from: asked.get("from") ?? undefined, to: asked.get("to") ?? undefined });
  const daily = asked.has("daily");
  const totals = await getReport(supabase, from, to);
  const rows = daily
    ? [["Employee number", "Name", "Date", "Store", "Time in", "Time out", "Time out date", "Minutes", "Hours", "Note"],
      ...totals.flatMap((t) => t.shifts.map((s) => [
        t.no, t.name, s.day, s.store, s.timeIn ? manilaClock(s.timeIn) : "", s.timeOut ? manilaClock(s.timeOut) : "",
        s.timeOut ? manilaDate(new Date(s.timeOut)) : "", s.minutes ?? "", s.minutes === null ? "" : decimal(s.minutes), STATUS[s.status],
      ]))]
    : [["Employee number", "Name", "From", "To", "Days", "Minutes", "Hours", "Records to fix"],
      ...totals.map((t) => [t.no, t.name, from, to, t.days, t.minutes, decimal(t.minutes), t.problems])];
  // The mark at the start makes Excel read names with ñ correctly.
  return new Response(`\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="attendance-${daily ? "daily" : "totals"}-${from}-to-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
