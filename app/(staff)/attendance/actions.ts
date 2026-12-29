"use server";
import { revalidatePath } from "next/cache";
import type { FormResult } from "@/app/(staff)/employees/actions";
import { requireHr, requireStaff } from "@/lib/supabase";

export async function addRecord(_: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const at = new Date(`${text("at")}:00+08:00`); // typed as Philippine time
  if (!text("employee_id") || !text("location_id") || !text("reason") || Number.isNaN(at.getTime())) {
    return { error: "Fill in every field." };
  }
  if (at > new Date()) return { error: "The time can't be in the future." };
  const { error } = await supabase.rpc("add_attendance", {
    p_employee_id: text("employee_id"),
    p_kind: text("kind"),
    p_happened_at: at.toISOString(),
    p_location_id: text("location_id"),
    p_reason: text("reason"),
  });
  if (error) return { error: "Couldn't add the record. Please try again." };
  revalidatePath("/attendance");
  revalidatePath("/reports");
  return { ok: "Record added." };
}

export async function cancelRecord(id: string, reason: string): Promise<string | null> {
  const { supabase } = await requireHr();
  if (!reason.trim()) return "A reason is needed.";
  const { error } = await supabase.rpc("void_attendance", { p_id: id, p_reason: reason.trim() });
  if (error) return "Couldn't cancel the record. Please try again.";
  revalidatePath("/attendance");
  revalidatePath("/reports");
  return null;
}

/** What went wrong with a break check, in words. */
const breakError = (error: { message: string }) =>
  error.message.includes("Not at work") ? "The employee was not timed in for all of that time. Check the times."
  : error.message.includes("Nothing to approve") || error.message.includes("Already approved") ? "This was changed meanwhile. Reload the page."
  : "Couldn't save this. Please try again.";

/** A manager says what happened on a full day without a break. Without times there was none. */
export async function checkBreak(employeeId: string, day: string, start: string | null, end: string | null, note: string): Promise<string | null> {
  const { supabase, staff } = await requireStaff();
  if (staff.role === "hr") return "A manager checks this first. Then you can approve it.";
  if (!start && !note.trim()) return "A reason is needed.";
  if (start && (!end || !(end > start))) return "The break has to end after it starts.";
  const { error } = await supabase.rpc("check_break", { p_employee_id: employeeId, p_day: day, p_start: start, p_end: end, p_note: note.trim() || null });
  if (error) return breakError(error);
  revalidatePath("/", "layout");
  return null;
}

/** HR approves what the manager checked, or sends it back with a reason. */
export async function decideBreak(employeeId: string, day: string, checkedAt: string, sentBack: string | null): Promise<string | null> {
  const { supabase } = await requireHr();
  const { error } = await supabase.rpc("decide_break", { p_employee_id: employeeId, p_day: day, p_checked_at: checkedAt, p_sent_back: sentBack });
  if (error) return breakError(error);
  revalidatePath("/", "layout");
  return null;
}
