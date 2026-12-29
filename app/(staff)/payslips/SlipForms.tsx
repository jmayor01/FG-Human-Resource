"use client";
import { useRef, useState, useTransition } from "react";
import { Ask } from "@/components/Ask";
import type { Range } from "@/lib/report";
import { finishAll, removeSlip, reopenSlip, setPaid } from "./actions";

export const ReopenButton = ({ id }: { id: string }) => (
  <Ask label="Reopen to change" title="Reopen this payslip?" confirm="Reopen payslip" run={() => reopenSlip(id)}>
    It becomes a draft again, with the hours and wages as they are now. If the employee already has a copy, give them the new one.
  </Ask>
);

/** Asks for the date, then marks one or more finished payslips as paid. */
export function PaidButton({ ids, today, label }: { ids: string[]; today: string; label: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className="btn plain" onClick={() => dialog.current?.showModal()}>{label}</button>
      <dialog ref={dialog} className="ask" aria-label="Mark as paid">
        <form className="stack" onSubmit={(e) => {
          e.preventDefault();
          const day = String(new FormData(e.currentTarget).get("day"));
          start(async () => {
            const problem = await setPaid(ids, day).catch(() => "Couldn't reach the server. Please try again.");
            setError(problem);
            if (!problem) dialog.current?.close();
          });
        }}>
          <h2>{ids.length === 1 ? "Mark this payslip as paid?" : `Mark ${ids.length} payslips as paid?`}</h2>
          <p>This only keeps a note of the date. The app does not send any money.</p>
          <label className="field">Paid on<input type="date" name="day" defaultValue={today} required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row end">
            <button type="button" className="btn plain" onClick={() => dialog.current?.close()}>Go back</button>
            <button className="btn" disabled={pending}>{pending ? "Please wait…" : "Mark as paid"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export const NotPaidButton = ({ id }: { id: string }) => (
  <Ask label="Not paid" className="linklike" title="Remove the paid date?" confirm="Remove paid date" run={() => setPaid([id], null)}>
    The payslip stays finished.
  </Ask>
);

export const FinishAllButton = ({ range, count, early }: { range: Range; count: number; early: boolean }) => (
  <Ask label={`Finish ${count} ready`} className="btn" title={count === 1 ? "Finish 1 payslip?" : `Finish ${count} payslips?`} confirm="Finish payslips"
    run={async () => (await finishAll(range))?.error ?? null}>
    {early && <><strong>This pay period is not over yet.</strong> Later hours would not be on these payslips. </>}
    They are finished with what is filled in now, such as contributions and cash advances. Those marked To fix are left out. You can still reopen any of them.
  </Ask>
);

export const RemoveDraftButton = ({ id }: { id: string }) => (
  <Ask label="Remove this draft" className="linklike bad" danger title="Remove this draft?" confirm="Remove draft" run={() => removeSlip(id)}>
    What was typed on it is lost. Attendance and wages stay as they are.
  </Ask>
);

export const PrintSlips = ({ label }: { label: string }) => <button className="btn noprint" onClick={() => print()}>{label}</button>;
