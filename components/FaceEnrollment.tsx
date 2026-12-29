"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { enrollFace } from "@/app/(staff)/employees/actions";
import { CONSENT_NOTICE } from "@/lib/consent";
import type { FaceSample } from "@/lib/face";
import { FaceCapture } from "./FaceCapture";

export function FaceEnrollment({ employeeId, add }: { employeeId: string; add: boolean }) {
  const router = useRouter();
  const [signedName, setSignedName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [samples, setSamples] = useState<FaceSample[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!samples) return;
    setSaving(true);
    setError(null);
    try {
      const problem = await enrollFace(employeeId, signedName, samples, add);
      // Stays on "Saving…" until the employee page opens, so it can't be saved twice.
      if (!problem) return router.push(`/employees/${employeeId}?done=${add ? "added" : "face"}`);
      setError(problem);
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    }
    setSaving(false);
  }

  if (samples) {
    return (
      <section className="card">
        <h2>Face scan complete</h2>
        <p>{add ? "Save it to add this scan." : `Save it to finish registering ${signedName.trim()}.`}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button className="btn" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save face"}</button>
          <button className="btn plain" disabled={saving} onClick={() => { setSamples(null); setError(null); }}>Scan again</button>
        </div>
      </section>
    );
  }

  if (scanning) return <FaceCapture onDone={setSamples} />;

  if (add) {
    return (
      <section className="card">
        <p>This adds a scan from this phone&apos;s camera and keeps the earlier ones. It helps when the attendance device can&apos;t recognise someone who was registered on another phone.</p>
        <p>Do it in the light where they will time in. They already agreed to face attendance.</p>
        <button className="btn" onClick={() => setScanning(true)}>Start face scan</button>
      </section>
    );
  }

  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); setScanning(true); }}>
      <p className="handover"><strong>Please hand this device to the employee.</strong> They read this and agree by themselves.</p>
      <ul className="notice">{CONSENT_NOTICE.map((line) => <li key={line}>{line}</li>)}</ul>
      <label className="check">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required />
        <span>I have read this and I agree to my face being used for attendance.</span>
      </label>
      <label className="field">Type your full name to sign
        <input value={signedName} onChange={(e) => setSignedName(e.target.value)} maxLength={200} autoComplete="off" required />
      </label>
      <div className="row">
        <button className="btn" disabled={!agreed || !signedName.trim()}>Agree and start face scan</button>
        <Link className="btn plain" href={`/employees/${employeeId}`}>I don&apos;t agree</Link>
      </div>
    </form>
  );
}
