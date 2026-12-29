"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { PasswordField } from "@/components/PasswordField";
import { changePassword, newPin } from "./actions";

export function OverridePin() {
  const [pin, setPin] = useState<{ pin: string; expiresAt: string } | null>(null);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!pin) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((Date.parse(pin.expiresAt) - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [pin]);

  return (
    <section className="card">
      <h2>Attendance PIN</h2>
      <p className="muted">
        Use it on the attendance device when it can&apos;t recognise an employee. It works once, for 10 minutes,
        and your name is saved with the record. Type it in yourself and don&apos;t share it.
      </p>
      {pin && left > 0 && (
        <div className="pin" role="status">
          <strong>{pin.pin.slice(0, 3)} {pin.pin.slice(3)}</strong>
          <span>Expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
        </div>
      )}
      {pin && left === 0 && <p>This PIN has expired.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={pending} onClick={() => start(async () => {
        const result = await newPin();
        if ("error" in result) return setError(result.error);
        setError(null);
        setLeft(600);
        setPin(result);
      })}>{pin ? "Create a new PIN" : "Create a PIN"}</button>
    </section>
  );
}

export function PasswordForm({ temporary }: { temporary: boolean }) {
  const [state, action, pending] = useActionState(changePassword, null);
  return (
    <form action={action} className="card">
      <h2>{temporary ? "Choose your own password" : "Change password"}</h2>
      {temporary && <p>You signed in with a temporary password. Choose your own to continue.</p>}
      <PasswordField label={temporary ? "Temporary password" : "Current password"} name="current" autoComplete="current-password" required />
      <PasswordField label="New password (at least 10 characters)" name="password" autoComplete="new-password" minLength={10} maxLength={72} required />
      <PasswordField label="New password again" name="again" autoComplete="new-password" maxLength={72} required />
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && <p className="success" role="status">{state.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save password"}</button>
    </form>
  );
}
