import type { SupabaseClient } from "@supabase/supabase-js";
import { atWork, isProblem, type Range, type Shift } from "./report";

/** A daily time record: what a manager submitted for one employee and pay period, and what HR did with it. */
export type Dtr = {
  employee_id: string; print: string; submitted_by: string | null; submitted_at: string | null;
  sent_back: string | null; sent_back_by: string | null; approved_by: string | null; approved_at: string | null;
};
/**
 * fix: a record is missing. working: still at work. check: a full day without a break is not checked.
 * open: ready to submit. submitted: HR has to approve it.
 */
export type DtrState = "fix" | "working" | "check" | "open" | "submitted" | "approved";

const minute = (time: string | null) => (time ? Math.floor(Date.parse(time) / 60000).toString(36) : "?");

/**
 * The attendance as text, to see whether it changed since it was submitted. A break that a manager gave is already
 * in it, so that the text stays the same once HR approves the break.
 */
export const printOf = (shifts: Shift[]) => {
  const given = shifts.flatMap((s) => (s.check?.state === "approve" && s.check.start ? [s.check] : []));
  return shifts.flatMap((s) => {
    const inside = given.find((c) => s.timeIn && s.timeOut && s.timeIn < c.start! && s.timeOut > c.end!);
    const part = (from: string | null, to: string | null) => `${s.storeId} ${minute(from)} ${minute(to)}`;
    return inside ? [part(s.timeIn, inside.start), part(inside.end, s.timeOut)] : [part(s.timeIn, s.timeOut)];
  }).join("\n");
};

export const isCurrent = (shifts: Shift[], dtr?: Dtr) => !!dtr && dtr.print === printOf(shifts);

export const dtrState = (shifts: Shift[], dtr?: Dtr): DtrState =>
  shifts.some(isProblem) ? "fix" : shifts.some(atWork) ? "working" : shifts.some((s) => s.check?.state === "check") ? "check"
  : dtr?.submitted_at && isCurrent(shifts, dtr) ? (dtr.approved_at ? "approved" : "submitted") : "open";

/** Why the payslip has to wait, in words for HR. Missing records and breaks are told apart from this. */
export const dtrProblem = (state: DtrState | null) =>
  state === "open" ? "A manager has not submitted the DTR of these dates yet." : state === "submitted" ? "The DTR is waiting for your approval. Open DTR approval." : null;

/** The time records of exactly these dates. */
export async function getDtrs(supabase: SupabaseClient, range: Range) {
  const { data, error } = await supabase.from("dtrs")
    .select("employee_id, print, submitted_by, submitted_at, sent_back, sent_back_by, approved_by, approved_at")
    .eq("from_day", range.from).eq("to_day", range.to).returns<Dtr[]>();
  if (error) throw error;
  return new Map(data.map((d) => [d.employee_id, d]));
}
