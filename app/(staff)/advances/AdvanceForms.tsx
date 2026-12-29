"use client";
import { useState } from "react";
import { Ask } from "@/components/Ask";
import { useKeptForm } from "@/components/useKeptForm";
import { addAdvance, removeAdvance } from "./actions";

export function AdvanceForm({ employees, today }: { employees: { id: string; name: string }[]; today: string }) {
  const [state, submit, pending] = useKeptForm(addAdvance, null, (r) => !!r?.error);
  const [kind, setKind] = useState("advance");
  return (
    <form onSubmit={submit} onReset={() => setKind("advance")} className="card">
      <h2>Record a cash advance</h2>
      <label className="field">Employee
        <select name="employee_id" required defaultValue="">
          <option value="">Choose an employee</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>
      <label className="field">Type
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="advance">Cash advance given</option>
          <option value="repayment">Repaid in cash, not from pay</option>
        </select>
      </label>
      <div className="pair">
        <label className="field">Date<input type="date" name="day" defaultValue={today} required /></label>
        <label className="field">Amount<input name="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" required /></label>
      </div>
      {kind === "advance" && (
        <label className="field">Take from each payslip
          <input name="per_payday" inputMode="decimal" autoComplete="off" placeholder="Everything at once" />
          <span className="muted">Example: 500 takes ₱500 each payday until it is repaid.</span>
        </label>
      )}
      <label className="field">Note (optional)<input name="note" maxLength={200} autoComplete="off" /></label>
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && !pending && <p className="success" role="status">{state.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}

export const RemoveAdvanceButton = ({ employeeId, id, what }: { employeeId: string; id: string; what: string }) => (
  <Ask label="Remove" className="linklike bad" danger title="Remove this record?" confirm="Remove record" run={() => removeAdvance(employeeId, id)}>{what}</Ask>
);
