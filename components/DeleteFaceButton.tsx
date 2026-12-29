"use client";
import { withdrawConsent } from "@/app/(staff)/employees/actions";
import { Ask } from "./Ask";

export function DeleteFaceButton({ employeeId }: { employeeId: string }) {
  return (
    <Ask label="Withdraw consent and delete face" className="btn danger" danger confirm="Delete face"
      title="Delete this employee's face?" run={() => withdrawConsent(employeeId)}>
      They can&apos;t time in with their face until it is registered again. Their attendance records stay.
    </Ask>
  );
}
