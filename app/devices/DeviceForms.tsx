"use client";
import { useActionState, useState, useTransition } from "react";
import { disconnectDevice, setUpDevice } from "./actions";

export function SetUpForm({ locations }: { locations: { id: string; name: string }[] }) {
  const [error, action, pending] = useActionState(setUpDevice, null);
  return (
    <form action={action} className="card">
      <h2>Use this device for attendance</h2>
      <p className="muted">Do this on the phone or tablet itself. You will be signed out, and it will only show the scan screen.</p>
      <div className="grid2">
        <label className="field">Where is this device?
          <select name="location_id" required defaultValue="">
            <option value="">Choose a location</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="field">Device name
          <input name="name" maxLength={100} placeholder="Front door" required />
        </label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Setting up…" : "Start attendance on this device"}</button>
    </form>
  );
}

export function DisconnectButton({ id, name }: { id: string; name: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button className="btn danger" disabled={pending} onClick={() => {
        if (confirm(`Disconnect ${name}? It won't record attendance until HR sets it up again.`)) {
          start(async () => setError(await disconnectDevice(id)));
        }
      }}>Disconnect</button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
