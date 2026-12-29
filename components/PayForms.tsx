"use client";
import { useRef } from "react";
import type { FormResult } from "@/app/(staff)/employees/actions";
import { addWage, removeWage, saveBenefits } from "@/app/(staff)/employees/pay";
import { BENEFITS, type Benefit } from "@/lib/pay";
import { Ask } from "./Ask";
import { useKeptForm } from "./useKeptForm";

export function WageButton({ employeeId, label, startsOn }: { employeeId: string; label: string; startsOn: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, submit, pending] = useKeptForm(async (before: FormResult, form: FormData) => {
    const after = await addWage(employeeId, before, form);
    if (after?.ok) dialog.current?.close();
    return after;
  }, null, (r) => !!r?.error);
  return (
    <>
      <button type="button" className="btn plain" onClick={() => dialog.current?.showModal()}>{label}</button>
      <dialog ref={dialog} className="ask" aria-label={label}>
        <form onSubmit={submit} className="stack">
          <h2>{label}</h2>
          <label className="field">Hourly wage (₱)
            <input name="hourly_rate" type="number" inputMode="decimal" min="0.01" max="999999" step="0.01" autoComplete="off" required />
          </label>
          <label className="field">Type
            <select name="kind"><option value="basic">Basic</option><option value="training">Training</option></select>
          </label>
          <label className="field">Starts on<input name="starts_on" type="date" defaultValue={startsOn} required /></label>
          <p className="muted">Work on and after this date uses this wage. Work before it is not changed.</p>
          {state?.error && <p className="error" role="alert">{state.error}</p>}
          <div className="row end">
            <button type="button" className="btn plain" onClick={() => dialog.current?.close()}>Go back</button>
            <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save wage"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function RemoveWageButton({ employeeId, id, wage }: { employeeId: string; id: string; wage: string }) {
  return (
    <Ask label="Remove" className="linklike bad" title="Remove this wage?" confirm="Remove wage" danger
      run={() => removeWage(employeeId, id)}>
      {wage}. Pay in the reports changes too. Use this only for a mistake. For a raise, add a new wage instead.
    </Ask>
  );
}

export function BenefitsForm({ employeeId, saved }: { employeeId: string; saved: Benefit[] }) {
  const [state, submit, pending] = useKeptForm(saveBenefits.bind(null, employeeId), null, (r) => !!r?.error);
  const money = (name: string, label: string, value?: number | null) => (
    <label className="field">{label}
      <input name={name} type="number" inputMode="decimal" min="0" max="999999" step="0.01" defaultValue={value?.toFixed(2) ?? ""} placeholder="Computed" autoComplete="off" />
    </label>
  );
  return (
    <form onSubmit={submit} className="stack">
      {BENEFITS.map(({ kind, name, numberName, digits }) => {
        const row = saved.find((b) => b.kind === kind);
        return (
          <fieldset key={kind}>
            <legend>{name}</legend>
            <label className="field">{numberName}
              <input name={`${kind}_number`} inputMode="numeric" defaultValue={row?.number ?? ""} placeholder={`${digits} digits`} maxLength={20} autoComplete="off" />
            </label>
            <div className="pair">
              {money(`${kind}_employee`, "Employee pays", row?.employee_share)}
              {money(`${kind}_company`, "Company pays", row?.company_share)}
            </div>
          </fieldset>
        );
      })}
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && !pending && <p className="success" role="status">{state.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save benefits"}</button>
    </form>
  );
}
