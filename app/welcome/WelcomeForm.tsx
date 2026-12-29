"use client";
import { PasswordField } from "@/components/PasswordField";
import { useKeptForm } from "@/components/useKeptForm";
import { setFirstPassword } from "./actions";

export function WelcomeForm({ userId, token, email }: { userId: string; token: string; email: string }) {
  const [error, submit, pending] = useKeptForm(setFirstPassword.bind(null, userId, token), null, (e) => !!e);
  return (
    <form onSubmit={submit} className="card">
      {/* So that a password manager saves the password with the right email. */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <PasswordField label="New password (at least 10 characters)" name="password" autoComplete="new-password" minLength={10} maxLength={72} required />
      <PasswordField label="New password again" name="again" autoComplete="new-password" maxLength={72} required />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save and sign in"}</button>
    </form>
  );
}
