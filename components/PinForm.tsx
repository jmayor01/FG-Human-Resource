"use client";
import { useActionState } from "react";
import { setPin } from "@/app/employees/actions";

export function PinForm({ employeeId, isSet }: { employeeId: string; isSet: boolean }) {
  const [state, action, pending] = useActionState(setPin.bind(null, employeeId), null);
  const field = { type: "password", inputMode: "numeric", pattern: "\\d{4,6}", minLength: 4, maxLength: 6, autoComplete: "off", required: true } as const;
  return (
    <form action={action} className="grid2">
      <label className="field">{isSet ? "New PIN" : "PIN"} (4 to 6 digits)<input name="pin" {...field} /></label>
      <label className="field">Same PIN again<input name="again" {...field} /></label>
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && <p role="status">{state.ok}</p>}
      <button className="btn plain" disabled={pending}>{isSet ? "Change PIN" : "Save PIN"}</button>
    </form>
  );
}
