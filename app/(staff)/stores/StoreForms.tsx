"use client";
import { useActionState, useState, useTransition } from "react";
import { addStore, disconnectDevice, setUpDevice } from "./actions";

export function AddStoreForm() {
  const [error, action, pending] = useActionState(addStore, null);
  return (
    <form action={action} className="card">
      <label className="field">New store
        <input name="name" maxLength={100} autoComplete="off" required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Adding…" : "Add store"}</button>
    </form>
  );
}

type ButtonProps = { label: string; className: string; question: string; run: () => Promise<string | null> };

function ConfirmButton({ label, className, question, run }: ButtonProps) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button className={className} disabled={pending} onClick={() => {
        if (confirm(question)) start(async () => setError((await run()) ?? null));
      }}>{pending ? "Please wait…" : label}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}

export function UseHereButton({ id, store }: { id: string; store: string }) {
  return <ConfirmButton label="Use this phone here" className="btn plain" run={() => setUpDevice(id)}
    question={`Use this phone for attendance at ${store}? You will be signed out, and the app will open on the face scan.`} />;
}

export function DisconnectButton({ id, store }: { id: string; store: string }) {
  return <ConfirmButton label="Disconnect" className="btn danger" run={() => disconnectDevice(id)}
    question={`Disconnect this device from ${store}? It won't record attendance until it is set up again.`} />;
}
