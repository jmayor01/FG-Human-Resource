"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import type { Store } from "@/lib/stores";

/** Shows one store or all of them. The other choices on the page stay as they are. */
export function StorePicker({ stores, store }: { stores: Store[]; store?: Store }) {
  const router = useRouter();
  const path = usePathname();
  const asked = useSearchParams();
  const [pending, start] = useTransition();
  if (stores.length < 2) return null;
  return (
    <label className="field storepicker">Store
      <select key={store?.id ?? ""} defaultValue={store?.id ?? ""} aria-busy={pending} onChange={(e) => {
        const next = new URLSearchParams(asked);
        if (e.target.value) next.set("store", e.target.value);
        else next.delete("store");
        next.delete("who");
        start(() => router.push(`${path}?${next}`));
      }}>
        <option value="">All stores</option>
        {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>
  );
}
