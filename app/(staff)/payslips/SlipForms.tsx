"use client";
import { useRef, useState, useTransition } from "react";
import { Ask } from "@/components/Ask";
import { useKeptForm } from "@/components/useKeptForm";
import { peso } from "@/lib/pay";
import { DEDUCTIONS, EXTRAS, TIME_ROWS, type Entries } from "@/lib/payslip";
import type { Range } from "@/lib/report";
import { finishAll, removeSlip, reopenSlip, saveSlip, setPaid } from "./actions";

type Props = {
  employeeId: string;
  range: Range;
  entries: Entries;
  /** The monthly contributions, and what other payslips of the month already took. */
  shares: Record<string, { share: number; already: number }>;
  /** Cash advances still to repay. */
  owed: number;
};

export function SlipForm({ employeeId, range, entries, shares, owed }: Props) {
  const [state, submit, pending] = useKeptForm(saveSlip.bind(null, employeeId, range), null, (r) => !!r?.error);
  const amount = (key: string, label: string, hint?: string) => (
    <label className="field" key={key}>{label}
      <input name={key} inputMode={key === "adjustment" ? "text" : "decimal"} autoComplete="off" placeholder="0.00" defaultValue={entries[key] ? (entries[key] / 100).toFixed(2) : ""} />
      {hint && <span className="muted">{hint}</span>}
    </label>
  );
  return (
    <form onSubmit={submit} className="card noprint">
      <h2>Fill in the payslip</h2>
      <p className="muted">Hours, wages and holidays are filled in from attendance. Leave a box empty if there is nothing to add. Amounts are in pesos.</p>
      <fieldset>
        <legend>Compensation</legend>
        <div className="grid2">{EXTRAS.map((r) => amount(r.key, r.name, r.key === "adjustment" ? "Type a minus, such as -50, to take off." : undefined))}</div>
      </fieldset>
      <fieldset>
        <legend>Deductions</legend>
        <div className="grid2">
          {DEDUCTIONS.map((r) => {
            const of = shares[r.key];
            return amount(r.key, r.name, r.key === "cash" ? (owed > 0 ? `${peso(owed)} left to repay` : "No cash advance to repay") : of && (of.share === 0 ? "No monthly amount set" : `${peso(of.share)} a month${of.already ? `, ${peso(of.already)} on another payslip` : ""}`));
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend>Overtime, leave and lates</legend>
        <p className="muted">Hours worked are already paid at the normal wage, overtime too. For overtime, type only the extra on top.
          Time not worked is already unpaid, so give lates, undertime or absences an amount only for an extra deduction.</p>
        {TIME_ROWS.map((r) => (
          <div className="pair" key={r.key} role="group" aria-label={r.name}>
            <label className="field">{r.name.replace(/ \(.*| hrs$/, "").replace("OT", "Overtime")}: {r.unit.toLowerCase()}
              <input name={`${r.key}_qty`} inputMode="decimal" autoComplete="off" placeholder="0" defaultValue={entries[`${r.key}_qty`] || ""} />
            </label>
            {amount(r.key, r.minus ? "Deduct" : r.key === "ot" ? "Extra pay" : "Pay")}
          </div>
        ))}
      </fieldset>
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && !pending && <p className="success" role="status">{state.ok}</p>}
      <div className="row">
        <button className="btn plain" disabled={pending}>{pending ? "Saving…" : "Save draft"}</button>
        <button className="btn" name="finish" value="1" disabled={pending}>Finish payslip</button>
      </div>
    </form>
  );
}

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
