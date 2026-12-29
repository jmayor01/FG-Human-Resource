"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { approveByPin, identify, lockDevice, recognise, record, type KioskError, type Match } from "@/app/kiosk/actions";
import { manilaClock, manilaTime } from "@/lib/time";
import { FaceCapture, randomSteps, type ScanStep } from "./FaceCapture";

type View =
  | { at: "scan"; id: number; steps: ScanStep[]; skip?: number[][] }
  | { at: "pin"; error?: string; no?: string; reason?: string }
  | { at: "busy" }
  | { at: "choose"; match: Match }
  | { at: "done"; text: string; detail: string }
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
/** After this many failed scans in a row, scanning pauses. A PIN still works. */
const MAX_FAILS = 3;
const PAUSE_MS = 30_000;
let scanCount = 0;
const LABEL = { in: "Time in", out: "Time out" };

export function Kiosk({ location, staffSignedIn }: { location: string; staffSignedIn: boolean }) {
  const [view, setView] = useState<View>({ at: "busy" });
  const [now, setNow] = useState<Date | null>(null);
  const [pausedUntil, setPausedUntil] = useState(0);
  const fails = useRef(0);
  /** Set by a failed scan, until someone is identified. */
  const strict = useRef(false);
  /** The face now being served, so it isn't scanned again straight after. */
  const face = useRef<number[][]>(undefined);

  /** Every scan gets new random turns. */
  const newScan = (skip?: number[][]): View => ({ at: "scan", id: ++scanCount, steps: randomSteps(strict.current), skip });

  useEffect(() => {
    setView(newScan());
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
    const seconds = { scan: 0, busy: 0, pin: 120, choose: 30, done: 4, problem: 8 }[view.at];
    if (!seconds) return;
    const timer = setTimeout(() => setView(newScan(view.at === "done" ? face.current : undefined)), seconds * 1000);
    return () => clearTimeout(timer);
  }, [view]);

  const home = () => setView(newScan());
  const paused = now !== null && now.getTime() < pausedUntil;

  function scanFailed(text: string) {
    fails.current += 1;
    strict.current = true;
    if (fails.current >= MAX_FAILS) {
      fails.current = 0;
      setPausedUntil(Date.now() + PAUSE_MS);
    }
    setView({ at: "problem", text });
  }

  async function ask<T extends object>(request: Promise<T | KioskError>): Promise<T | KioskError> {
    setView({ at: "busy" });
    try {
      return await request;
    } catch {
      return { error: "server" };
    }
  }

  async function choose(match: Match, kind: "in" | "out") {
    const result = await ask(record(match.scanId, kind));
    if ("error" in result) {
      const at = result.at ? ` at ${manilaClock(result.at)}.` : "";
      return setView({ at: "problem", text: PROBLEMS[result.error] + at });
    }
    setView({ at: "done", text: `${LABEL[kind]} recorded`, detail: `${match.name} · ${manilaClock(result.at)} · ${location}` });
  }

  return (
    <main className="kiosk">
      <div className="row between">
        <strong>{location}</strong>
        <span>{now && manilaTime(now.toISOString())}</span>
      </div>

      {view.at === "scan" && (
        <>
          {paused ? (
            <section className="card">
              <p className="prompt">Face scan starts again in {Math.ceil((pausedUntil - now.getTime()) / 1000)}s</p>
            </section>
          ) : <FaceCapture
            key={view.id}
            steps={view.steps}
            live={{
              recognise: async (front) => {
                const result = await recognise(front).catch(() => ({ error: "server" as const }));
                if (!("error" in result)) return result;
                return result.error === "unknown"
                  ? { retry: "We don't recognise you yet. Come closer and face the light." }
                  : { fail: PROBLEMS[result.error] };
              },
              onFail: scanFailed, onLeave: home, skip: view.skip,
            }}
            onDone={async (samples) => {
              face.current = samples.map((s) => s.embedding);
              const result = await ask(identify(samples));
              if (!("error" in result)) {
                fails.current = 0;
                strict.current = false;
                setView({ at: "choose", match: result });
              } else if (result.error === "unknown") scanFailed(PROBLEMS.unknown);
              else setView({ at: "problem", text: PROBLEMS[result.error] });
            }}
          />}
          <button className="btn plain" onClick={() => setView({ at: "pin" })}>Can&apos;t scan? Approve with a PIN</button>
          <Link className="muted" style={{ textAlign: "center" }} href="/login">Staff sign in</Link>
        </>
      )}

      {view.at === "pin" && (
        <form className="card" onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          face.current = undefined;
          const no = String(form.get("no"));
          const reason = String(form.get("reason"));
          const result = await ask(approveByPin(no, String(form.get("pin")), reason));
          setView("error" in result ? { at: "pin", error: PROBLEMS[result.error], no, reason } : { at: "choose", match: result });
        }}>
          <h1>Approve with a PIN</h1>
          <p className="muted">For a manager, HR or super admin. Create the PIN on your own phone, under My profile.</p>
          <label className="field">Employee number<input name="no" defaultValue={view.no} autoComplete="off" required /></label>
          <label className="field">Why is a PIN needed?
            <textarea name="reason" defaultValue={view.reason} rows={3} maxLength={500} required />
          </label>
          <label className="field">Your PIN<input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={7} required /></label>
          {view.error && <p className="error" role="alert">{view.error}</p>}
          <button className="btn">Continue</button>
          <button className="btn plain" type="button" onClick={home}>Cancel</button>
        </form>
      )}

      {view.at === "busy" && <section className="card"><p className="prompt" role="status">Checking…</p></section>}

      {view.at === "choose" && (
        <section className="card">
          <h1>{view.match.name}</h1>
          <p className="muted">
            {view.match.lastKind && view.match.lastAt
              ? `Last record: ${LABEL[view.match.lastKind]}, ${manilaTime(view.match.lastAt)}`
              : "No records yet"}
          </p>
          <div className="grid2">
            {(["in", "out"] as const).map((kind) => (
              <button key={kind} className={kind === view.match.suggest ? "btn big" : "btn big plain"}
                onClick={() => choose(view.match, kind)}>{LABEL[kind]}</button>
            ))}
          </div>
          <button className="btn plain" onClick={home}>That&apos;s not me</button>
        </section>
      )}

      {view.at === "done" && (
        <section className="card done" role="status"><h1>{view.text}</h1><p>{view.detail}</p></section>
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
