"use client";
import { useActionState, useState } from "react";
import { saveEmployee } from "@/app/(staff)/employees/actions";

type Props = {
  id?: string;
  locations: { id: string; name: string }[];
  initial?: Record<string, string | null>;
};

export function EmployeeForm({ id, locations, initial }: Props) {
  const [state, action, pending] = useActionState(saveEmployee.bind(null, id ?? null), null);
  // A warning about a name no longer applies once the name is changed. Saving checks the new one.
  const [outdated, setOutdated] = useState<typeof state>(null);
  const nameChanged = () => { if (state?.sameName) setOutdated(state); };
  const problem = state === outdated ? null : state;
  const value = (key: string) => state?.values[key] ?? initial?.[key] ?? "";
  return (
    // The key makes the fields pick up the returned values after an error.
    <form action={action} className="card" key={state ? JSON.stringify(state.values) : "initial"}>
      <div className="grid2">
        <label className="field">Employee number
          <input name="employee_no" defaultValue={value("employee_no")} maxLength={50} required />
        </label>
        <label className="field">Usual store (optional)
          <select name="location_id" defaultValue={value("location_id")}>
            <option value="">Not set</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="field">First name
          <input name="first_name" defaultValue={value("first_name")} onChange={nameChanged} maxLength={100} required />
        </label>
        <label className="field">Last name
          <input name="last_name" defaultValue={value("last_name")} onChange={nameChanged} maxLength={100} required />
        </label>
        <label className="field">Department (optional)
          <input name="department" defaultValue={value("department")} maxLength={100} />
        </label>
        <label className="field">Position (optional)
          <input name="position" defaultValue={value("position")} maxLength={100} />
        </label>
        <label className="field">Date hired (optional)
          <input name="date_hired" type="date" defaultValue={value("date_hired")} />
        </label>
        {id && (
          <label className="field">Status
            <select name="status" defaultValue={value("status")}>
              <option value="active">Active</option>
              <option value="inactive">Inactive (deletes their face data)</option>
            </select>
          </label>
        )}
      </div>
      {problem && <p className="error" role="alert">{problem.error}</p>}
      {problem?.sameName && (
        <label className="check">
          <input type="checkbox" name="same_name_ok" required />
          <span>This is a different person with the same name.</span>
        </label>
      )}
      <button className="btn" disabled={pending}>
        {pending ? "Saving…" : id ? "Save changes" : "Save and continue to face scan"}
      </button>
    </form>
  );
}
