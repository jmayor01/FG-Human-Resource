"use client";
import { useKeptForm } from "@/components/useKeptForm";
import { signIn } from "./actions";

export function LoginForm() {
  const [error, submit, pending] = useKeptForm(signIn, null, (e) => !!e);
  return (
    <form onSubmit={submit} className="card">
      <label className="field">Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label className="field">Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
