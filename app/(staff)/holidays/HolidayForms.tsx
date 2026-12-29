"use client";
import { useRef } from "react";
import { Ask } from "@/components/Ask";
import { useKeptForm } from "@/components/useKeptForm";
import type { FormResult } from "../employees/actions";
import { addHoliday, removeHoliday, removeType, saveType } from "./actions";

export type HolidayType = { id: string; name: string; percent: number };

export function AddHolidayForm({ types }: { types: HolidayType[] }) {
  const [state, submit, pending] = useKeptForm(addHoliday, null, (r) => !!r?.error);
  return (
    <form onSubmit={submit} className="card">
      <h2>Add a holiday</h2>
      <div className="grid2">
        <label className="field">Date<input name="day" type="date" required /></label>
        <label className="field">Name<input name="name" maxLength={100} placeholder="Example: New Year's Day" autoComplete="off" required /></label>
        <label className="field">Type
          <select name="type_id" required defaultValue="">
            <option value="">Choose a type</option>
            {types.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.percent}%)</option>)}
          </select>
        </label>
      </div>
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && !pending && <p className="success" role="status">{state.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? "Adding…" : "Add holiday"}</button>
    </form>
  );
}

/** Adds a type, or changes the percentage of the one given. */
export function TypeButton({ type }: { type?: HolidayType }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, submit, pending] = useKeptForm(async (before: FormResult, form: FormData) => {
    const after = await saveType(type?.id ?? null, before, form);
    if (after?.ok) dialog.current?.close();
    return after;
  }, null, (r) => !!r?.error);
  const title = type ? `Change ${type.name}` : "Add a holiday type";
  return (
    <>
      <button type="button" className={type ? "linklike" : "btn plain"} onClick={() => dialog.current?.showModal()}>{type ? "Change" : title}</button>
      <dialog ref={dialog} className="ask" aria-label={title}>
        <form onSubmit={submit} className="stack">
          <h2>{title}</h2>
          {!type && <label className="field">Name<input name="name" maxLength={100} placeholder="Example: Double holiday" autoComplete="off" required /></label>}
          <label className="field">Pay for hours worked (% of hourly wage)
            <input name="percent" type="number" inputMode="numeric" min="100" max="1000" step="1" defaultValue={type?.percent} required />
          </label>
          <p className="muted">100 is normal pay, 130 is 30% extra and 200 is double.{type && " The change counts for holidays from today on. Past holidays keep their percentage."}</p>
          {state?.error && <p className="error" role="alert">{state.error}</p>}
          <div className="row end">
            <button type="button" className="btn plain" onClick={() => dialog.current?.close()}>Go back</button>
            <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function RemoveTypeButton({ type }: { type: HolidayType }) {
  return (
    <Ask label="Remove" className="linklike bad" danger title={`Remove ${type.name}?`} confirm="Remove type" run={() => removeType(type.id)}>
      No holiday uses this type.
    </Ask>
  );
}

export function RemoveHolidayButton({ id, name, past }: { id: string; name: string; past: boolean }) {
  return (
    <Ask label="Remove" className="linklike bad" danger title={`Remove ${name}?`} confirm="Remove holiday" run={() => removeHoliday(id)}>
      Work on this date will be paid as a normal day.{past && " This also changes the pay in past reports."}
    </Ask>
  );
}
