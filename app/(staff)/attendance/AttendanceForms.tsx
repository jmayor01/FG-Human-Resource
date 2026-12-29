"use client";
import { useRef, useState } from "react";
import type { FormResult } from "@/app/(staff)/employees/actions";
import { Ask } from "@/components/Ask";
import { Icon } from "@/components/Icon";
import { useKeptForm } from "@/components/useKeptForm";
import type { BreakCheck } from "@/lib/report";
import { addDays, hours, manilaClock } from "@/lib/time";
import { addRecord, cancelRecord, checkBreak, decideBreak } from "./actions";

type Option = { id: string; name: string };
type Props = {
  label: string;
  employees: Option[];
  locations: Option[];
  day: string;
  /** The store to start with. */
  storeId?: string;
  /** What is already known when a certain record is missing. */
  missing?: { employeeId: string; kind: "in" | "out" | "back"; locationId?: string };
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
            <select name="kind" defaultValue={missing?.kind ?? "in"}><option value="in">Time in</option><option value="out">Time out</option><option value="break">Start break</option><option value="back">End break</option></select>
          </label>
          <label className="field">Date and time
            <input name="at" type="datetime-local" defaultValue={`${day}T${missing?.kind === "out" ? "17" : missing?.kind === "back" ? "13" : "08"}:00`} required />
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

type BreakProps = {
  employeeId: string; day: string; check: BreakCheck;
  /** When the first shift of the day started. */
  startedAt: string;
  /** Who checked it. */
  by: string;
  canCheck: boolean; canApprove: boolean;
  /** Said when this person can't approve it here. */
  waits?: string;
};

/** A full day without a break: first a manager says what happened, then HR approves it. */
export function BreakSteps({ employeeId, day, check, startedAt, by, canCheck, canApprove, waits = "Waiting for HR to approve" }: BreakProps) {
  const [times, setTimes] = useState({ start: "12:00", end: "13:00" });
  // On a night shift, a time before the start of the shift is on the next day.
  const at = (clock: string) => {
    const on = (date: string) => new Date(`${date}T${clock}:00+08:00`);
    return (on(day) < new Date(startedAt) ? on(addDays(day, 1)) : on(day)).toISOString();
  };
  if (check.state === "approve") {
    const said = check.start
      ? `Break from ${manilaClock(check.start)} to ${manilaClock(check.end!)} (${hours(Math.round((Date.parse(check.end!) - Date.parse(check.start)) / 60000))}).` : "No break was taken.";
    return (
      <div className="warning">
        <p><strong>{canApprove ? "Approve the break" : waits}</strong></p>
        <p>{by} checked it: {said}{check.note && ` ${check.note}`}</p>
        {canApprove && (
          <div className="row">
            <Ask label="Approve" className="btn" title="Approve this?" confirm="Approve" run={() => decideBreak(employeeId, day, check.at!, null)}>
              {said} {check.start ? "This time is taken off the hours." : "All the hours are counted as work."}
            </Ask>
            <Ask label="Send back" title="Send it back to the manager?" confirm="Send back" reason="What should be checked again?"
              run={(reason) => decideBreak(employeeId, day, check.at!, reason)} />
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="warning">
      <p><strong>No break logged on this full day</strong></p>
      {check.sentBack && <p>HR sent it back: {check.sentBack}</p>}
      {canCheck ? (
        <>
          <p>Ask the employee what happened. HR approves it after you.</p>
          <div className="row">
            <Ask label="Add the break" className="btn" title="When was the break?" confirm="Send to HR"
              run={() => (times.start && times.end ? checkBreak(employeeId, day, at(times.start), at(times.end), "") : Promise.resolve("Fill in both times."))}
              fields={
                <div className="pair">
                  <label className="field">Started<input type="time" value={times.start} onChange={(e) => setTimes({ ...times, start: e.target.value })} required /></label>
                  <label className="field">Ended<input type="time" value={times.end} onChange={(e) => setTimes({ ...times, end: e.target.value })} required /></label>
                </div>
              } />
            <Ask label="No break was taken" title="No break was taken?" confirm="Send to HR" reason="Why was there no break?"
              run={(reason) => checkBreak(employeeId, day, null, null, reason)}>
              All the hours will count as work.
            </Ask>
          </div>
        </>
      ) : <p>A manager has to check it first. Then you can approve it.</p>}
    </div>
  );
}
