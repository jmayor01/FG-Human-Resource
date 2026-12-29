"use client";
import { useState, type ReactNode } from "react";
import { Icon } from "./Icon";

/** Keeps a form out of the way until it is wanted. */
export function Disclosure({ label, defaultOpen = false, children }: { label: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  if (open) return children;
  return <button type="button" className="btn plain wide" onClick={() => setOpen(true)}><Icon name="plus" />{label}</button>;
}
