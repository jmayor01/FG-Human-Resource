"use client";
import { useState, useTransition } from "react";
import { useKeptForm } from "@/components/useKeptForm";
import { ROLE_NAME, type Role } from "@/lib/roles";
import { createUser, resetPassword, setEnabled, type UserResult } from "./actions";

function Result({ result }: { result: UserResult }) {
  if (result?.error) return <p className="error" role="alert">{result.error}</p>;
  if (!result?.password) return null;
  return (
    <div className="notebox" role="status">
      <p>Give these to the user privately. The password is shown only now, and they must change it when they first sign in.</p>
      <dl><dt>Email</dt><dd>{result.email}</dd><dt>Temporary password</dt><dd><code>{result.password}</code></dd></dl>
    </div>
  );
}

export function CreateUserForm({ roles }: { roles: Role[] }) {
  const [result, submit, pending] = useKeptForm(createUser, null, (r) => !!r?.error);
  return (
    <form onSubmit={submit} className="card">
      <h2>Create a user</h2>
      <div className="grid2">
        <label className="field">Full name<input name="name" maxLength={200} autoComplete="off" required /></label>
        <label className="field">Email<input name="email" type="email" autoComplete="off" required /></label>
        <label className="field">Role
          <select name="role">{roles.map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}</select>
        </label>
      </div>
      <Result result={result} />
      <button className="btn" disabled={pending}>{pending ? "Creating…" : "Create user"}</button>
    </form>
  );
}

export function UserButtons({ id, name, enabled }: { id: string; name: string; enabled: boolean }) {
  const [result, setResult] = useState<UserResult>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <div className="row">
        {enabled && (
          <button className="btn plain" disabled={pending} onClick={() => {
            if (confirm(`Give ${name} a new temporary password? Their current one will stop working.`)) {
              start(async () => setResult(await resetPassword(id)));
            }
          }}>Reset password</button>
        )}
        <button className={enabled ? "btn danger" : "btn plain"} disabled={pending} onClick={() => {
          if (!enabled || confirm(`Stop ${name} from using the app?`)) {
            start(async () => setResult(await setEnabled(id, !enabled)));
          }
        }}>{enabled ? "Turn off" : "Turn on"}</button>
      </div>
      <Result result={result} />
    </>
  );
}
