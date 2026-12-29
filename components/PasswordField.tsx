"use client";
import { useId, useState, type ComponentProps } from "react";

export function PasswordField({ label, ...input }: { label: string } & ComponentProps<"input">) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="withbutton">
        <input {...input} id={id} type={shown ? "text" : "password"} />
        <button type="button" aria-pressed={shown} aria-controls={id} onClick={() => setShown(!shown)}>{shown ? "Hide" : "Show"}</button>
      </div>
    </div>
  );
}
