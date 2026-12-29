"use client";
import { Ask } from "@/components/Ask";
import type { Range } from "@/lib/report";
import { approveDtrs, sendBackDtr, submitDtrs } from "./actions";

type Props = { range: Range; seen: { id: string; print: string }[]; label: string; /** Who or how many it is about. */ what: string; early?: boolean };

export const SubmitButton = ({ range, seen, label, what, early }: Props) => (
  <Ask label={label} className="btn" title={`Submit ${what} to HR?`} confirm="Submit to HR" run={() => submitDtrs(range, seen)}>
    {early && <><strong>This pay period is not over yet.</strong> When more attendance comes in, it has to be submitted again. </>}
    You confirm that the days, times and breaks are right. HR approves it after you.
  </Ask>
);

export const ApproveButton = ({ range, seen, label, what }: Props) => (
  <Ask label={label} className="btn" title={`Approve ${what}?`} confirm="Approve" run={() => approveDtrs(range, seen)}>
    The payslip can be finished after this. If the attendance changes later, a manager has to submit it again.
  </Ask>
);

export const SendBackButton = ({ range, id, what }: { range: Range; id: string; what: string }) => (
  <Ask label="Send back" title={`Send ${what} back to the manager?`} confirm="Send back" reason="What should be checked again?" run={(reason) => sendBackDtr(range, id, reason)} />
);
