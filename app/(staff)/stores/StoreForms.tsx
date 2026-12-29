"use client";
import { Ask } from "@/components/Ask";
import { useKeptForm } from "@/components/useKeptForm";
import { addStore, deleteStore, disconnectDevice, setUpDevice } from "./actions";

export function AddStoreForm() {
  const [error, submit, pending] = useKeptForm(addStore, null, (e) => !!e);
  return (
    <form onSubmit={submit} className="card">
      <label className="field">New store
        <input name="name" maxLength={100} placeholder="Example: Main branch" autoComplete="off" required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Adding…" : "Add store"}</button>
    </form>
  );
}

export function UseHereButton({ id, store }: { id: string; store: string }) {
  return (
    <Ask label="Use this device here" title={`Use this device for attendance at ${store}?`} confirm="Use this device" run={() => setUpDevice(id)}>
      You will be signed out, and this device will open on the face scan from now on.
    </Ask>
  );
}

export function DisconnectButton({ id, store }: { id: string; store: string }) {
  return (
    <Ask label="Disconnect" className="linklike bad" danger title={`Disconnect this device from ${store}?`} confirm="Disconnect device" run={() => disconnectDevice(id)}>
      It won&apos;t record attendance until it is set up again.
    </Ask>
  );
}

export function DeleteStoreButton({ id, store }: { id: string; store: string }) {
  return (
    <Ask label="Delete store" className="linklike bad" danger title={`Delete ${store}?`} confirm="Delete store" typed="delete" run={() => deleteStore(id)}>
      Its devices are disconnected, and employees who usually work there have no usual store until you choose another. Past attendance and pay are kept.
    </Ask>
  );
}
