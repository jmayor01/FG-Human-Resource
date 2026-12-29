"use client";
import { useState } from "react";
import { Ask } from "@/components/Ask";
import { useKeptForm } from "@/components/useKeptForm";
import { ROLE_NAME, type Role } from "@/lib/roles";
import { createUser, resetPassword, sendLink, setEnabled, type UserResult } from "./actions";

function Result({ result }: { result: UserResult }) {
  if (result?.error) return <p className="error" role="alert">{result.error}</p>;
  if (result?.emailed === "sent") {
    return <p className="success" role="status"><strong>We emailed {result.email} a link to set their password.</strong> It works for 3 days. Ask them to look in the spam folder too.</p>;
  }
  if (!result?.password) return null;
  return (
    <div className="notebox" role="status">
      {result.emailed === "failed" && <p><strong>The account is ready, but the email could not be sent.</strong></p>}
      {result.emailed === "off" && <p><strong>The account is ready. No email was sent, because email is not set up yet.</strong></p>}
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
  const run = async (action: Promise<UserResult>) => {
    const after = await action;
    if (!after?.error) setResult(after);
    return after?.error ?? null;
  };
  return (
    <>
      <div className="row links">
        {enabled && (
          <Ask label="Email a link" className="linklike" title={`Email ${name} a link?`} confirm="Send link" run={() => run(sendLink(id))}>
            They can set a new password with it. An older link stops working.
          </Ask>
        )}
        {enabled && (
          <Ask label="Reset password" className="linklike" title={`Reset the password of ${name}?`} confirm="Give a new password" run={() => run(resetPassword(id))}>
            Their current password stops working. You get a temporary one to give them.
          </Ask>
        )}
        {enabled ? (
          <Ask label="Turn off" className="linklike bad" danger title={`Turn off ${name}?`} confirm="Turn off user" run={() => run(setEnabled(id, false))}>
            They can&apos;t sign in until someone turns them on again.
          </Ask>
        ) : (
          <Ask label="Turn on" className="linklike" title={`Turn on ${name}?`} confirm="Turn on user" run={() => run(setEnabled(id, true))}>
            They can sign in again with their own password.
          </Ask>
        )}
      </div>
      <Result result={result} />
    </>
  );
}
