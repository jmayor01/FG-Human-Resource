"use client";
import { PasswordField } from "@/components/PasswordField";
import { useKeptForm } from "@/components/useKeptForm";
import { signIn } from "./actions";

export function LoginForm() {
  const [error, submit, pending] = useKeptForm(signIn, null, (e) => !!e);
  return (
    <form onSubmit={submit} className="card">
      <label className="field">Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <PasswordField label="Password" name="password" autoComplete="current-password" required />
      <label className="check">
        <input type="checkbox" name="remember" />
        <span>Remember me<br /><span className="muted">Stay signed in on this device. Leave it off on a shared one.</span></span>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
