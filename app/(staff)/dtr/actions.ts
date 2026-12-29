"use server";
import { revalidatePath } from "next/cache";
import { dtrState, getDtrs, isCurrent, printOf } from "@/lib/dtr";
import { getShifts, readRange, type Range } from "@/lib/report";
import { requireHr, requireStaff } from "@/lib/supabase";
import { decideBreak } from "../attendance/actions";

/** An employee, with the attendance that was on the screen. */
type Seen = { id: string; print: string }[];
const CHANGED = "The attendance changed meanwhile. Reload the page and check it again.";
const FAILED = "Couldn't save this. Please try again.";

const isRange = (asked: Range) => {
  const range = readRange(asked);
  return range.from === asked.from && range.to === asked.to;
};

/** A manager sends the time records that they checked to HR. */
export async function submitDtrs(range: Range, seen: Seen): Promise<string | null> {
  const { supabase, staff } = await requireStaff();
  if (staff.role === "hr") return "A manager submits this first. Then you can approve it.";
  if (!isRange(range) || !seen.length) return FAILED;
  const [shifts, dtrs] = await Promise.all([getShifts(supabase, range.from, range.to), getDtrs(supabase, range)]);
  for (const { id, print } of seen) {
    const mine = shifts.filter((s) => s.employeeId === id);
    if (!mine.length || printOf(mine) !== print || dtrState(mine, dtrs.get(id)) !== "open") return CHANGED;
  }
  const { error } = await supabase.rpc("submit_dtrs", { p_from: range.from, p_to: range.to, p_rows: seen });
  if (error) return FAILED;
  revalidatePath("/", "layout");
  return null;
}

/** HR approves them, with the breaks in them that a manager checked. */
export async function approveDtrs(range: Range, seen: Seen): Promise<string | null> {
  const { supabase } = await requireHr();
  if (!isRange(range) || !seen.length) return FAILED;
  const [shifts, dtrs] = await Promise.all([getShifts(supabase, range.from, range.to), getDtrs(supabase, range)]);
  const people = seen.map(({ id, print }) => ({ print, dtr: dtrs.get(id), shifts: shifts.filter((s) => s.employeeId === id) }));
  if (people.some((p) => printOf(p.shifts) !== p.print || !isCurrent(p.shifts, p.dtr) || dtrState(p.shifts, p.dtr) !== "submitted")) return CHANGED;
  // The time record stays the same with these, so if one fails, HR can simply approve again.
  for (const s of people.flatMap((p) => p.shifts)) {
    const problem = s.check && (await decideBreak(s.employeeId, s.day, s.check.at!, null));
    if (problem) return problem;
  }
  const { error } = await supabase.rpc("approve_dtrs", { p_from: range.from, p_to: range.to, p_rows: seen });
  if (error) return error.message.includes("Changed") ? CHANGED : FAILED;
  revalidatePath("/", "layout");
  return null;
}

/** HR sends one back to the manager, with what to check. */
export async function sendBackDtr(range: Range, id: string, reason: string): Promise<string | null> {
  const { supabase } = await requireHr();
  if (!reason.trim()) return "A reason is needed.";
  const { error } = await supabase.rpc("send_back_dtr", { p_employee_id: id, p_from: range.from, p_to: range.to, p_reason: reason });
  if (error) return error.message.includes("Changed") ? CHANGED : FAILED;
  revalidatePath("/", "layout");
  return null;
}
