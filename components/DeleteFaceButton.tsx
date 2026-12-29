"use client";
import { useState, useTransition } from "react";
import { withdrawConsent } from "@/app/(staff)/employees/actions";

export function DeleteFaceButton({ employeeId }: { employeeId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button className="btn danger" disabled={pending} onClick={() => {
        if (!confirm("Withdraw consent and permanently delete this employee's face data?")) return;
        start(async () => setError(await withdrawConsent(employeeId)));
      }}>
        Withdraw consent and delete face
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
