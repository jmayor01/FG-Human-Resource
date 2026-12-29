"use client";
import { useState, useTransition } from "react";
import { useKeptForm } from "@/components/useKeptForm";
import { addRecord, cancelRecord } from "./actions";

type Option = { id: string; name: string };

export function AddRecordForm({ employees, locations, day }: { employees: Option[]; locations: Option[]; day: string }) {
  const [state, submit, pending] = useKeptForm(addRecord, null, (r) => !!r?.error);
  return (
    <details className="card">
      <summary>Add a missing record</summary>
      <form onSubmit={submit} className="grid2">
        <label className="field">Employee
          <select name="employee_id" required defaultValue="">
            <option value="">Choose an employee</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        <label className="field">Type
          <select name="kind"><option value="in">Time in</option><option value="out">Time out</option></select>
        </label>
        <label className="field">Date and time
          <input name="at" type="datetime-local" defaultValue={`${day}T08:00`} required />
        </label>
        <label className="field">Store
          <select name="location_id" required defaultValue="">
            <option value="">Choose a store</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="field">Reason<input name="reason" maxLength={200} required /></label>
        {state?.error && <p className="error" role="alert">{state.error}</p>}
        {state?.ok && <p role="status">{state.ok}</p>}
        <button className="btn" disabled={pending}>{pending ? "Adding…" : "Add record"}</button>
      </form>
    </details>
  );
}

export function CancelButton({ id }: { id: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button className="btn danger" disabled={pending} onClick={() => {
        const reason = prompt("Why is this record wrong? It will stay in the list, crossed out.");
        if (reason !== null) start(async () => setError(await cancelRecord(id, reason)));
      }}>Cancel record</button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
