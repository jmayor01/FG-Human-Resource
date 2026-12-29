"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";

type Props = {
  label: ReactNode;
  className?: string;
  title: string;
  children?: ReactNode;
  /** The button that goes ahead. Says what it does, not "OK". */
  confirm: string;
  danger?: boolean;
  /** Asks for a reason, with this as the question. */
  reason?: string;
  /** More to fill in, kept by the caller. */
  fields?: ReactNode;
  /** A word they have to type before they can go ahead. */
  typed?: string;
  /** Returns what went wrong, or nothing. */
  run: (reason: string) => Promise<string | null | void>;
};

/** A button that explains what will happen, and asks before it does it. */
export function Ask({ label, className = "btn plain", title, children, confirm, danger, reason, fields, typed, run }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [word, setWord] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className={className} onClick={() => { setError(null); setWord(""); dialog.current?.showModal(); }}>{label}</button>
      <dialog ref={dialog} className="ask" aria-label={title} data-ask onCancel={(e) => pending && e.preventDefault()}>
        <form className="stack" onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const why = String(new FormData(form).get("reason") ?? "").trim();
          start(async () => {
            const problem = await run(why).catch(() => "Couldn't reach the server. Please try again.");
            setError(problem ?? null);
            if (problem) return;
            form.reset();
            dialog.current?.close();
          });
        }}>
          <h2>{title}</h2>
          {children && <p>{children}</p>}
          {fields}
          {reason && <label className="field">{reason}<input name="reason" maxLength={200} autoComplete="off" required /></label>}
          {typed && (
            <label className="field"><span>Type <strong>{typed}</strong> to confirm</span>
              <input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} required />
            </label>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row end">
            <button type="button" className="btn plain" disabled={pending} onClick={() => dialog.current?.close()}>Go back</button>
            <button className={danger ? "btn red" : "btn"} disabled={pending || (!!typed && word.trim().toLowerCase() !== typed)}>{pending ? "Please wait…" : confirm}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
