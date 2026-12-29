"use client";
import { useEffect } from "react";

/** Printing includes every employee's days, also the ones that are closed on the screen. */
export function PrintButton() {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const open = () => {
      opened = [...document.querySelectorAll<HTMLDetailsElement>(".report details:not([open])")];
      opened.forEach((d) => { d.open = true; });
    };
    const close = () => opened.forEach((d) => { d.open = false; });
    addEventListener("beforeprint", open);
    addEventListener("afterprint", close);
    return () => {
      removeEventListener("beforeprint", open);
      removeEventListener("afterprint", close);
    };
  }, []);
  return <button className="btn" onClick={() => print()}>Print or save as PDF</button>;
}
