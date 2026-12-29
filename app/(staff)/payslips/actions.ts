"use server";
import { revalidatePath } from "next/cache";
import { DEDUCTIONS, EXTRAS, getSlips, slipProblems, TIME_ROWS, type Entries } from "@/lib/payslip";
import { readRange, type Range } from "@/lib/report";
import { requireHr } from "@/lib/supabase";
import type { FormResult } from "../employees/actions";

const LIMIT = 999999;
const FAILED = "Couldn't save the payslip. Please try again.";

/** Saves what HR typed, and with the Finish button also keeps the payslip as it is now. */
export async function saveSlip(employeeId: string, asked: Range, _: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const range = readRange(asked);
  if (range.from !== asked.from || range.to !== asked.to) return { error: "These dates are not valid." };

  const entries: Entries = {};
  const read = (field: string, name: string, minus = false) => {
    const text = String(form.get(field) ?? "").trim().replace(/,/g, "");
    if (!text) return null;
    if (!(minus ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/).test(text) || Math.abs(Number(text)) > LIMIT) return `Check ${name}. Type numbers only, such as 250 or 250.50.`;
    // Amounts in centavos, quantities as typed.
    entries[field] = field.endsWith("_qty") ? Number(text) : Math.round(Number(text) * 100);
    return null;
  };
  const wrong = TIME_ROWS.map((r) => read(`${r.key}_qty`, r.name) ?? read(r.key, r.name))
    .concat([...EXTRAS, ...DEDUCTIONS].map((r) => read(r.key, r.name, r.key === "adjustment"))).find((e) => e);
  if (wrong) return { error: wrong };

  const [found] = await getSlips(supabase, range, employeeId);
  if (!found) return { error: "This employee no longer exists." };
  if (found.row?.final) return { error: "This payslip is already finished. Reload the page." };
  const finish = form.get("finish") === "1";
  const slip = found.build(entries);
  if (finish) {
    const [problem] = slipProblems(found.shifts, slip);
    if (problem) return { error: `Not finished. ${problem}` };
  }
  const values = { entries, final: finish ? slip : null };
  const { data, error } = found.row
    ? await supabase.from("payslips").update(values).eq("id", found.row.id).select("id")
    : await supabase.from("payslips").insert({ employee_id: employeeId, from_day: range.from, to_day: range.to, ...values }).select("id");
  if (error?.code === "23P01") return { error: "There is already a payslip for some of these days." };
  if (error || !data.length) return { error: FAILED };
  revalidatePath("/payslips", "layout");
  return { ok: finish ? "Payslip finished." : "Saved." };
}

export async function reopenSlip(id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { error } = await supabase.from("payslips").update({ final: null }).eq("id", id);
  if (error) return "Couldn't reopen the payslip. Please try again.";
  revalidatePath("/payslips", "layout");
  return null;
}

export async function removeSlip(id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { error } = await supabase.from("payslips").delete().eq("id", id);
  if (error) return "Couldn't remove the draft. Please try again.";
  revalidatePath("/payslips", "layout");
  return null;
}
