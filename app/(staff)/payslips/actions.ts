"use server";
import { revalidatePath } from "next/cache";
import { BENEFITS, peso } from "@/lib/pay";
import { DEDUCTIONS, EXTRAS, getSlips, onPayroll, payState, readEntry, slipProblems, TIME_ROWS, type Entries } from "@/lib/payslip";
import { readRange, type Range } from "@/lib/report";
import { requireHr } from "@/lib/supabase";
import type { FormResult } from "../employees/actions";

const FAILED = "Couldn't save the payslip. Please try again.";

/** Saves what HR typed, and with the Finish button also keeps the payslip as it is now. */
export async function saveSlip(employeeId: string, asked: Range, _: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const range = readRange(asked);
  if (range.from !== asked.from || range.to !== asked.to) return { error: "These dates are not valid." };

  const entries: Entries = {};
  const read = (field: string, name: string) => {
    const value = readEntry(field, String(form.get(field) ?? ""));
    if (value === undefined) return `Check ${name}. Type numbers only, such as 250 or 250.50.`;
    if (value !== null) entries[field] = value;
    return null;
  };
  const wrong = TIME_ROWS.map((r) => read(`${r.key}_qty`, r.name) ?? read(r.key, r.name))
    .concat([...EXTRAS, ...DEDUCTIONS].map((r) => read(r.key, r.name))).find((e) => e);
  if (wrong) return { error: wrong };
  // Those that HR didn't type are computed below.
  for (const { kind } of BENEFITS) if (form.get(`${kind}_own`) === "1") entries[`${kind}_own`] = 1;

  const [found] = await getSlips(supabase, range, employeeId);
  if (!found) return { error: "This employee no longer exists." };
  if (found.row?.final) return { error: "This payslip is already finished. Reload the page." };
  const finish = form.get("finish") === "1";
  if ((entries.cash ?? 0) > found.owed) {
    return { error: found.owed > 0
      ? `Only ${peso(found.owed)} of cash advances is left to repay.`
      : "This employee has no cash advance to repay. Record it under Cash advances first." };
  }
  const { entries: complete, slip } = found.build(entries);
  if (finish) {
    const [problem] = slipProblems(found.shifts, slip, found.dtr);
    if (problem) return { error: `Not finished. ${problem}` };
  }
  const values = { entries: complete, final: finish ? slip : null };
  const { data, error } = found.row
    ? await supabase.from("payslips").update(values).eq("id", found.row.id).select("id")
    : await supabase.from("payslips").insert({ employee_id: employeeId, from_day: range.from, to_day: range.to, ...values }).select("id");
  if (error?.code === "23P01") return { error: "There is already a payslip for some of these days." };
  if (error || !data.length) return { error: FAILED };
  revalidatePath("/payslips", "layout");
  return { ok: finish ? "Payslip finished." : "Saved." };
}

/** Finishes every payslip that has no problems, with what is filled in now. */
export async function finishAll(asked: Range): Promise<FormResult> {
  const { supabase } = await requireHr();
  const range = readRange(asked);
  if (range.from !== asked.from || range.to !== asked.to) return { error: "These dates are not valid." };
  const ready = onPayroll(await getSlips(supabase, range)).filter((e) => ["ready", "draft"].includes(payState(e)));
  if (!ready.length) return { error: "No payslip is ready to finish." };
  const results = await Promise.all(ready.map((e) => {
    const values = { entries: e.entries, final: e.now };
    return e.row
      ? supabase.from("payslips").update(values).eq("id", e.row.id).select("id")
      : supabase.from("payslips").insert({ employee_id: e.person.id, from_day: range.from, to_day: range.to, ...values }).select("id");
  }));
  revalidatePath("/payslips", "layout");
  const failed = results.filter((r) => r.error || !r.data?.length).length;
  if (failed) return { error: `${failed} of ${ready.length} payslips could not be finished. Reload the page and try again.` };
  return { ok: ready.length === 1 ? "1 payslip finished." : `${ready.length} payslips finished.` };
}

/** Marks finished payslips as paid on a date, or as not paid. */
export async function setPaid(ids: string[], day: string | null): Promise<string | null> {
  const { supabase } = await requireHr();
  if (day !== null && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "Choose the date.";
  const { data, error } = await supabase.from("payslips").update({ paid_on: day }).in("id", ids).not("final", "is", null).select("id");
  if (error || !data.length) return "Couldn't save this. Please try again.";
  revalidatePath("/payslips", "layout");
  return null;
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
