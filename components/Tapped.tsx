"use client";
import { useLinkStatus } from "next/link";

/** Put inside a link: shows at once that the tap worked, while the page loads. */
export function Tapped() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={pending ? "tapped on" : "tapped"} />;
}
