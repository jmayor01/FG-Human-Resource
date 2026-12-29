"use client";
import { useActionState } from "react";
import { addLocation } from "./actions";

export function LocationForm() {
  const [error, action, pending] = useActionState(addLocation, null);
  return (
    <form action={action} className="card">
      <label className="field">New location
        <input name="name" maxLength={100} required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={pending}>Add location</button>
    </form>
  );
}
