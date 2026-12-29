"use client";
import { useEffect, useRef, useState } from "react";
import { distance, faceProblem, loadFaceReader, MATCH_DISTANCE, type FaceSample, type Reading } from "@/lib/face";

export type ScanStep = "front" | "side" | "otherSide" | "left" | "right";

/** Registration: staff are present, so either side may come first. */
export const REGISTER_STEPS: ScanStep[] = ["front", "side", "otherSide", "front"];

/**
 * Attendance: one turn, to a random side. A plain photo can't follow it, and a
 * wrong turn ends the scan. The turn is also followed frame by frame, see jumped().
 */
export function randomSteps(strict: boolean): ScanStep[] {
  const turn = (): ScanStep => (crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? "left" : "right");
  const first = turn();
  // After a failed scan it asks for two turns, so trying again with a video gets harder.
  return strict ? ["front", "front", first, "front", turn(), "front"] : ["front", "front", first, first];
}

const PROMPTS: Record<ScanStep, string> = {
  front: "Look straight at the camera",
  side: "Slowly turn your head to one side",
  otherSide: "Now turn to the other side",
  left: "← Slowly turn your head to your left",
  right: "Slowly turn your head to your right →",
};

// How far the head may be turned, on the scale of Reading.turn.
const FRONT_MAX = 0.2;
const SIDE_MIN = 0.3;
const SIDE_MAX = 0.75;

/**
 * True when the face moved further between two frames than a head can. That is
 * what happens when one photo is swapped for another instead of a person turning.
 */
function jumped(before: Reading, now: Reading) {
  const size = now.height / before.height;
  return Math.abs(now.turn - before.turn) > 0.2
    || Math.hypot((now.centreX - before.centreX) / before.width, (now.centreY - before.centreY) / before.height) > 0.5
    || size > 1.4 || size < 1 / 1.4;
}

function cameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "The camera is blocked. Allow camera access for this site in the browser settings, then try again.";
  if (name === "NotFoundError") return "No camera was found on this device.";
  if (name === "NotReadableError") return "Another app is using the camera. Close it, then try again.";
  if (!navigator.mediaDevices) return "The camera only works on a secure (https) address.";
  return "Couldn't start the face scan. Check the connection, then try again.";
}

type Props = {
  steps: ScanStep[];
  onDone: (samples: FaceSample[]) => void;
  /** Given for attendance: the camera stays on and a scan starts when someone steps up. */
  live?: {
    /** Looks up the name once the front views are read, before the head turn. */
    recognise: (front: FaceSample[]) => Promise<{ name: string } | { retry: string } | { fail: string }>;
    /** A wrong turn, a different face, or too slow. */
    onFail: (reason: string) => void;
    /** They walked away before finishing. */
    onLeave: () => void;
    /** Every view of the person who just finished, who is skipped until they step away. */
    skip?: number[][];
  };
};

/** 20 seconds for one turn, 30 for two. */
const SECONDS_PER_STEP = 5;

/** Guided face scan. The steps and callbacks are read once, when the scan starts. */
export function FaceCapture(props: Props) {
  const latest = useRef(props);
  const { steps } = latest.current;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const [hint, setHint] = useState<string | null>("Starting the camera…");
  const [error, setError] = useState<string | null>(null);
  const [box, setBox] = useState<Reading | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [ratio, setRatio] = useState(4 / 3);
  const live = !!latest.current.live;

  useEffect(() => {
    const { steps, onDone, live } = latest.current;
    let stopped = false;
    let stream: MediaStream | undefined;

    async function run() {
      const [readFaces, media] = await Promise.all([
        loadFaceReader(),
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
        }).then((s) => {
          stream = s;
          if (stopped) s.getTracks().forEach((t) => t.stop());
          return s;
        }),
      ]);
      const video = videoRef.current;
      if (stopped || !video) return;
      video.srcObject = media;
      await video.play();
      if (video.videoHeight) setRatio(video.videoWidth / video.videoHeight);

      let samples: FaceSample[] = [];
      let firstSide = 0;
      let steady = 0;
      let wrongWay = 0;
      let deadline = Infinity;
      let away = 0;
      let skip = live?.skip;
      /** The last sight of the person being followed, once they are recognised. */
      let last: Reading | undefined;
      let jumps = 0;
      const startAgain = async (message: string) => {
        samples = [];
        last = undefined;
        deadline = Infinity;
        steady = 0;
        wrongWay = 0;
        setName(null);
        setStep(0);
        setHint(message);
        await new Promise((resolve) => setTimeout(resolve, 1500));
      };

      while (!stopped) {
        if (media.getVideoTracks()[0].readyState === "ended") throw new Error("camera stopped");
        const faces = await readFaces(video);
        if (stopped) return;
        if (live) {
          setBox(faces[0] ?? null);
          if (performance.now() > deadline) return live.onFail("That took too long.");
          away = faces.length ? 0 : away + 1;
          if (away >= 3) {
            if (samples.length > 0) return live.onLeave();
            skip = undefined;
          }
          if (skip && faces.length) {
            if (skip.some((view) => distance(view, faces[0].embedding) <= MATCH_DISTANCE)) {
              setHint("All done. Next person, please step up");
              await new Promise((resolve) => setTimeout(resolve, 300));
              continue;
            }
            skip = undefined;
          }
          if (last && faces.length) {
            if (jumped(last, faces[0])) {
              if (++jumps >= 2) return live.onFail("Please turn your head slowly.");
              await startAgain("Please turn slowly. Let's start again.");
              continue;
            }
            last = faces[0];
          }
        }

        let problem = faceProblem(faces);
        if (!problem) {
          const { turn, embedding } = faces[0];
          const want = steps[samples.length];
          const side = Math.sign(turn);
          const asked = want === "left" ? 1 : want === "right" ? -1 : want === "otherSide" ? -firstSide : side;
          if (want === "front") {
            if (Math.abs(turn) > FRONT_MAX) problem = "Face the camera";
          } else if (Math.abs(turn) >= SIDE_MIN && side !== asked) {
            problem = "Turn the other way";
          } else if (Math.abs(turn) < SIDE_MIN) {
            problem = "Turn a little more";
          } else if (Math.abs(turn) > SIDE_MAX) {
            problem = "Too far, turn back a little";
          }

          wrongWay = problem === "Turn the other way" ? wrongWay + 1 : 0;
          if (live && wrongWay >= 2) return live.onFail("That was the other way.");

          // Two good frames in a row, so a single misread frame isn't saved.
          steady = problem ? 0 : steady + 1;
          if (steady >= 2) {
            steady = 0;
            if (want === "front" && samples.length > 0 && distance(samples[0].embedding, embedding) > MATCH_DISTANCE) {
              if (live) return live.onFail("The face changed during the scan.");
              samples = [];
              problem = "That didn't look like the same person. Let's start again.";
            } else {
              if (want === "side") firstSide = side;
              samples = [...samples, { pose: want === "front" ? "front" : "side", embedding }];
              if (samples.length === steps.length) return onDone(samples);
              if (live && want === "front" && samples.length === 2) {
                setHint("Checking…");
                const found = await live.recognise(samples);
                if (stopped) return;
                if ("fail" in found) return live.onFail(found.fail);
                if ("retry" in found) {
                  // Keeps looking, in case they come closer or someone else steps up.
                  await startAgain(found.retry);
                  continue;
                }
                setName(found.name);
                last = faces[0];
                deadline = performance.now() + steps.length * SECONDS_PER_STEP * 1000;
              }
            }
            setStep(samples.length);
          }
        } else {
          steady = 0;
          wrongWay = 0;
        }
        setHint(problem);
        await new Promise((resolve) => setTimeout(resolve, live && !faces.length ? 300 : 60));
      }
    }

    run().catch((e) => {
      console.error(e);
      if (!stopped) setError(cameraError(e));
    }).finally(() => stream?.getTracks().forEach((t) => t.stop()));

    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt]);

  // An attendance device has nobody watching it, so it recovers by itself.
  useEffect(() => {
    if (!error || !live) return;
    const timer = setTimeout(() => { setError(null); setStep(0); setName(null); setAttempt((n) => n + 1); }, 10_000);
    return () => clearTimeout(timer);
  }, [error, live]);

  if (error) {
    return (
      <section className="card">
        <p className="error" role="alert">{error}</p>
        <button className="btn" onClick={() => {
          setError(null); setStep(0); setHint("Starting the camera…"); setAttempt(attempt + 1);
        }}>Try again</button>
      </section>
    );
  }

  return (
    <section className="card">
      {name && <h1>{name}</h1>}
      <p className="prompt" aria-live="polite">{PROMPTS[steps[step]]}</p>
      <div className="camera" style={{ aspectRatio: ratio, width: `min(100%, ${65 * ratio}vh)` }}>
        <video ref={videoRef} playsInline muted />
        {!live && <div className={hint ? "oval" : "oval ok"} />}
        {live && box && (
          // The picture is mirrored, so the box is measured from the right.
          <div className={hint ? "box" : "box ok"} style={{
            right: `${(box.centreX - box.width / 2) * 100}%`, top: `${(box.centreY - box.height / 2) * 100}%`,
            width: `${box.width * 100}%`, height: `${box.height * 100}%`,
          }} />
        )}
      </div>
      <progress max={steps.length} value={step} aria-label="Face scan progress" />
      <p className="muted" style={{ textAlign: "center", minHeight: "1.5em" }}>{hint ?? "Good, hold still"}</p>
    </section>
  );
}
