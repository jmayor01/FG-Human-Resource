"use client";
import { useRef, useState } from "react";
import type { FormResult } from "@/app/(staff)/employees/actions";
import { Ask } from "@/components/Ask";
import { Icon } from "@/components/Icon";
import { useKeptForm } from "@/components/useKeptForm";
import { addRecord, cancelRecord } from "./actions";

type Option = { id: string; name: string };
type Props = {
  label: string;
  employees: Option[];
  locations: Option[];
  day: string;
  /** The store to start with. */
  storeId?: string;
  /** What is already known when a certain record is missing. */
  missing?: { employeeId: string; kind: "in" | "out"; locationId?: string };
};

export function AddRecordButton({ label, employees, locations, day, storeId, missing }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, submit, pending] = useKeptForm(async (before: FormResult, form: FormData) => {
    const after = await addRecord(before, form);
    if (after?.ok) dialog.current?.close();
    return after;
  }, null, (r) => !!r?.error);
  return (
    <>
      <button type="button" className="btn plain" onClick={() => dialog.current?.showModal()}><Icon name="plus" />{label}</button>
      {state?.ok && <span className="muted" role="status">{state.ok}</span>}
      <dialog ref={dialog} className="ask" aria-label={label}>
        <form onSubmit={submit} className="stack">
          <h2>{label}</h2>
          <label className="field">Employee
            <select name="employee_id" required defaultValue={missing?.employeeId ?? ""}>
              <option value="">Choose an employee</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
          <label className="field">Type
            <select name="kind" defaultValue={missing?.kind ?? "in"}><option value="in">Time in</option><option value="out">Time out</option></select>
          </label>
          <label className="field">Date and time
            <input name="at" type="datetime-local" defaultValue={`${day}T${missing?.kind === "out" ? "17" : "08"}:00`} required />
          </label>
          <label className="field">Store
            <select name="location_id" required defaultValue={missing?.locationId ?? storeId ?? (locations.length === 1 ? locations[0].id : "")}>
              <option value="">Choose a store</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <label className="field">Reason<input name="reason" maxLength={200} placeholder="Example: forgot to time out" autoComplete="off" required /></label>
          {state?.error && <p className="error" role="alert">{state.error}</p>}
          <div className="row end">
            <button type="button" className="btn plain" onClick={() => dialog.current?.close()}>Go back</button>
            <button className="btn" disabled={pending}>{pending ? "Adding…" : "Add record"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function CancelButton({ id, what }: { id: string; what: string }) {
  return (
    <Ask label="Cancel record" className="linklike bad" title={`Cancel ${what}?`} danger confirm="Cancel this record"
      reason="Why is it wrong?" run={(reason) => cancelRecord(id, reason)}>
      It no longer counts, but stays in the list, crossed out, with your name and reason.
    </Ask>
  );
}

/** Opens the chosen day at once, with no button to press. */
export function DayPicker({ day, today }: { day: string; today: string }) {
  const [value, setValue] = useState(day);
  return (
    <input type="date" name="day" aria-label="Day" value={value} max={today} required
      onChange={(e) => {
        setValue(e.target.value);
        // A date typed by hand passes through years like 0002 first.
        if (e.target.value > "2020" && e.target.validity.valid) e.target.form?.requestSubmit();
      }} />
  );
}
