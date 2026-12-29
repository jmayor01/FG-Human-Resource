import type { NextRequest } from "next/server";
import { csvFile, pesos } from "@/lib/csv";
import { DEDUCTIONS, EXTRAS, getSlips, onPayroll, payState, type Slip } from "@/lib/payslip";
import { readRange } from "@/lib/report";
import { requireHr } from "@/lib/supabase";

const STATE = { dtr: "Waiting for the DTR", paid: "Paid", finished: "Finished", fix: "To fix", draft: "Draft", ready: "Not started" };

/** Overtime hours. Payslips finished before hours per store were kept have only their overtime row. */
const overtime = (s: Slip) => {
  const row = s.time.find((r) => r.name === "OT hrs");
  return (Number(row?.training || 0) + Number(row?.basic || 0)).toFixed(2);
};

/** The whole payroll of these dates, one employee per row. */
export async function GET(request: NextRequest) {
  const { supabase } = await requireHr();
  const asked = request.nextUrl.searchParams;
  const range = readRange({ from: asked.get("from") ?? undefined, to: asked.get("to") ?? undefined });
  const rows = onPayroll(await getSlips(supabase, range)).flatMap((e) => {
    const state = payState(e);
    if (state === "other" || state === "none") return [];
    const s = e.slip;
    return [[s.no, s.name, s.stores, s.from, s.to, s.training || "0.00", s.basic || "0.00", overtime(s), (s.byStore ?? []).map((p) => `${p.name} ${p.total}`).join(", "), pesos(s.gross),
      ...s.extras.map((r) => pesos(r.amount ?? 0)), pesos(s.compensation), ...s.deductions.map((r) => pesos(r.amount ?? 0)), pesos(s.deducted),
      pesos(s.net), STATE[state], e.row?.paid_on ?? ""]];
  });
  return csvFile(`payroll-${range.from}-to-${range.to}`, [
    ["Employee number", "Name", "Store", "From", "To", "Training hours", "Basic hours", "Overtime hours", "Hours per store", "Total gross pay",
      ...EXTRAS.map((r) => r.name), "Total compensation", ...DEDUCTIONS.map((r) => r.name), "Total deduction", "Net pay", "Status", "Paid on"],
    ...rows,
  ]);
}
