"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { approveByPin, identify, lockDevice, record, type Choice, type KioskError, type Match } from "@/app/kiosk/actions";
import { Icon } from "./Icon";
import { hours, manilaClock, manilaDate, manilaTime, shortDay } from "@/lib/time";
import { LiveScan } from "./LiveScan";

type View =
  | { at: "scan" }
  | { at: "pin"; error?: string; no?: string; reason?: string }
  | { at: "busy" }
  // live: the camera saw them, and stays on for the next person. photo: what it saw.
  | { at: "choose"; match: Match; live?: boolean; photo?: string; saving?: boolean }
  | { at: "done"; kind: "in" | "out"; text: string; bye: string; detail: string; before?: string; name: string; live?: boolean }
  | { at: "problem"; text: string };

const PROBLEMS: Record<KioskError["error"], string> = {
  device: "This device is no longer set up. Please tell HR.",
  unknown: "We couldn't recognise you.",
  pin: "That PIN is wrong, already used or expired.",
  employee: "There is no active employee with that number.",
  locked: "Too many wrong PINs. PIN entry is locked for 15 minutes. Face scan still works.",
  expired: "That took too long. Please start again.",
  duplicate: "Already recorded",
  server: "Couldn't reach the server. Nothing was recorded.",
};
/** What a record is called, and how to say that they made it. */
const label = (kind: "in" | "out", isBreak: boolean) => (isBreak ? (kind === "out" ? "Break started" : "Break ended") : kind === "in" ? "Time in" : "Time out");
const did = (kind: "in" | "out", isBreak: boolean) => (isBreak ? (kind === "out" ? "started your break" : "ended your break") : kind === "in" ? "timed in" : "timed out");

export function Kiosk({ location, staffSignedIn }: { location: string; staffSignedIn: boolean }) {
  const [view, setView] = useState<View>({ at: "busy" });
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setView({ at: "scan" });
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Anyone can use this screen, so staff don't stay signed in behind it.
  useEffect(() => {
    if (staffSignedIn) lockDevice().catch(console.error);
  }, [staffSignedIn]);

  // Keeps the screen on. The browser drops this whenever the page is hidden.
  useEffect(() => {
    const keepOn = () => {
      if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").catch(() => {});
    };
    keepOn();
    document.addEventListener("visibilitychange", keepOn);
    return () => document.removeEventListener("visibilitychange", keepOn);
  }, []);

  // Goes back to the start by itself, so nobody is left identified on the screen.
  useEffect(() => {
    const seconds = view.at === "choose" && view.match.wait ? 5
      : { scan: 0, busy: 0, pin: 120, choose: 30, done: 2, problem: 8 }[view.at];
    if (!seconds) return;
    const timer = setTimeout(() => setView({ at: "scan" }), seconds * 1000);
    return () => clearTimeout(timer);
  }, [view]);

  const home = () => setView({ at: "scan" });

  async function ask<T extends object>(request: Promise<T | KioskError>): Promise<T | KioskError> {
    setView({ at: "busy" });
    try {
      return await request;
    } catch {
      return { error: "server" };
    }
  }

  async function choose(match: Match, kind: Choice, live?: boolean, photo?: string) {
    setView({ at: "choose", match, live, photo, saving: true });
    const result = await record(match.scanId, kind, photo).catch((): KioskError => ({ error: "server" }));
    if ("error" in result) {
      const at = result.at ? ` at ${manilaClock(result.at)}.` : "";
      return setView({ at: "problem", text: PROBLEMS[result.error] + at });
    }
    const now = kind === "move" ? "in" : kind === "break" ? "out" : kind;
    const isBreak = kind === "break" || (kind === "in" && match.onBreak);
    const what = result.minutes === null || kind === "move" ? location : `${hours(result.minutes)} ${isBreak ? "break" : "worked"}`;
    const detail = [match.name, manilaClock(result.at), what].join(" · ");
    const bye = kind === "break" ? "Scan again when you are back." : now === "in" ? (isBreak ? "Welcome back!" : "Have a good shift!") : "Thank you. Take care!";
    const before = kind === "move" ? `Timed out at ${match.openAt}, ${hours(result.minutes!)} worked.` : undefined;
    setView({ at: "done", kind: now, text: isBreak ? label(now, true) : `${label(now, false)} recorded`, bye, detail, before, name: match.name, live });
  }

  return (
    <main className="kiosk">
      <div className="kioskbar">
        <strong>{location}</strong>
        <span>{now && <><b>{manilaClock(now.toISOString())}</b> {shortDay(manilaDate(now))}</>}</span>
      </div>

      <LiveScan
        name={view.at === "choose" ? view.match.name : view.at === "done" ? view.name : undefined}
        paused={!(view.at === "scan" || ((view.at === "choose" || view.at === "done") && view.live))}
        onPerson={async (samples, photo) => {
          const result = await identify(samples).catch(() => ({ error: "server" as const }));
          if ("error" in result) {
            if (result.error === "unknown") return "We don't recognise you. Come closer and face the light.";
            setView((v) => (v.at === "scan" ? { at: "problem", text: PROBLEMS[result.error] } : v));
            return null;
          }
          // Unless they pressed something else meanwhile.
          setView((v) => (v.at === "scan" ? { at: "choose", match: result, live: true, photo } : v));
          return null;
        }}
        // While it is being recorded, or just was, the result still has to be shown.
        onLeave={() => setView((v) => (v.at === "choose" && !v.saving ? { at: "scan" } : v))}
      />
      {view.at === "scan" && (
        <div className="kioskfoot">
          <button className="btn glass" onClick={() => setView({ at: "pin" })}>Can&apos;t scan? Approve with a PIN</button>
          <Link href="/login">Staff sign in</Link>
        </div>
      )}

      {view.at === "pin" && (
        <form className="card" onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const no = String(form.get("no"));
          const reason = String(form.get("reason"));
          const result = await ask(approveByPin(no, String(form.get("pin")), reason));
          setView("error" in result ? { at: "pin", error: PROBLEMS[result.error], no, reason } : { at: "choose", match: result });
        }}>
          <h1>Approve with a PIN</h1>
          <p className="muted">For a manager, HR or super admin. Create the PIN on your own phone, under My profile.</p>
          <label className="field">Employee number<input name="no" defaultValue={view.no} autoComplete="off" required /></label>
          <label className="field">Why is a PIN needed?
            <textarea name="reason" defaultValue={view.reason} rows={2} maxLength={500} required />
          </label>
          <label className="field">Your PIN<input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={7} required /></label>
          {view.error && <p className="error" role="alert">{view.error}</p>}
          <button className="btn">Continue</button>
          <button className="btn plain" type="button" onClick={home}>Cancel</button>
        </form>
      )}

      {view.at === "busy" && <section className="card"><p className="prompt" role="status">Checking…</p></section>}

      {view.at === "choose" && view.match.wait && view.match.lastAt && (
        <section className={`card sheet done ${view.match.lastKind}`} role="status">
          <h1>{view.match.name}</h1>
          <p><strong>You {did(view.match.lastKind!, view.match.lastBreak)} at {manilaClock(view.match.lastAt)}.</strong></p>
          <p>Nothing more to do. Next person, please.</p>
        </section>
      )}

      {view.at === "choose" && !view.match.wait && (
        <section className="card sheet">
          <div>
            <h1>{view.match.name}</h1>
            <p className="muted">
              {view.match.openAt ? <>You are still timed in at <strong>{view.match.openAt}</strong> since {manilaClock(view.match.lastAt!)}.</>
                : view.match.onBreak ? <>You are on break since <strong>{manilaClock(view.match.lastAt!)}</strong>.</>
                : view.match.lastKind && view.match.lastAt
                ? `Last: ${label(view.match.lastKind, view.match.lastBreak).toLowerCase()}, ${manilaTime(view.match.lastAt)}`
                : "Welcome! This is your first record."}
            </p>
          </div>
          {view.match.missedOut && <p className="error">You didn&apos;t time out last time. Please tell HR, so your hours can be corrected.</p>}
          {view.match.openAt ? (
            <>
              <button className="btn big" disabled={view.saving} onClick={() => choose(view.match, "move", view.live, view.photo)}>Time in at {location}</button>
              <button className="btn plain" disabled={view.saving} onClick={() => choose(view.match, "out", view.live, view.photo)}>Time out only</button>
            </>
          ) : view.match.onBreak ? (
            <>
              <button className="btn big" disabled={view.saving} onClick={() => choose(view.match, "in", view.live, view.photo)}>End break</button>
              <button className="btn plain" disabled={view.saving} onClick={() => choose(view.match, "out", view.live, view.photo)}>Forgot to end it? Time out</button>
            </>
          ) : view.match.suggest === "out" ? (
            <div className="two">
              <button className="btn big rest" disabled={view.saving} onClick={() => choose(view.match, "break", view.live, view.photo)}>Start break</button>
              <button className="btn big out" disabled={view.saving} onClick={() => choose(view.match, "out", view.live, view.photo)}>Time out</button>
            </div>
          ) : (
            <button className="btn big in" disabled={view.saving} onClick={() => choose(view.match, "in", view.live, view.photo)}>Time in</button>
          )}
          {view.photo && <p className="muted">Your photo is saved with this record.</p>}
          <button className="linklike" disabled={view.saving} onClick={home}>That&apos;s not me</button>
        </section>
      )}

      {view.at === "done" && (
        <section className={`card sheet done ${view.kind}`} role="status">
          <span className="tick"><Icon name="check" /></span>
          <h1>{view.text}</h1><p>{view.detail}</p>{view.before && <p>{view.before}</p>}
          <p>{view.bye}</p>
        </section>
      )}

      {view.at === "problem" && (
        <section className="card">
          <p className="error" role="alert">{view.text}</p>
          <button className="btn" onClick={home}>OK</button>
          <button className="btn plain" onClick={() => setView({ at: "pin" })}>Can&apos;t scan? Approve with a PIN</button>
        </section>
      )}
    </main>
  );
}
