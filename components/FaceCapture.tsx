"use client";
import { useEffect, useRef, useState } from "react";
import { distance, faceProblem, loadFaceReader, MATCH_DISTANCE, type FaceSample } from "@/lib/face";

const STEPS = [
  "Look straight at the camera",
  "Slowly turn your head to one side",
  "Now turn to the other side",
  "Look straight at the camera again",
];
// How far the head may be turned, on the scale of Reading.turn.
const FRONT_MAX = 0.2;
const SIDE_MIN = 0.3;
const SIDE_MAX = 0.75;

function cameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "The camera is blocked. Allow camera access for this site in the browser settings, then try again.";
  if (name === "NotFoundError") return "No camera was found on this device.";
  if (name === "NotReadableError") return "Another app is using the camera. Close it, then try again.";
  if (!navigator.mediaDevices) return "The camera only works on a secure (https) address.";
  return "Couldn't start the face scan. Check the connection, then try again.";
}

/**
 * Guided scan: front, one side, the other side, front again. Turning the head
 * shows it isn't a still photo, and the two front views must be the same person.
 * It is not a defence against a video replay; HR is present during registration.
 */
export function FaceCapture({ onDone }: { onDone: (samples: FaceSample[]) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const [hint, setHint] = useState<string | null>("Starting the camera…");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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

      let samples: FaceSample[] = [];
      let firstSide = 0;
      let steady = 0;

      while (!stopped) {
        if (media.getVideoTracks()[0].readyState === "ended") throw new Error("camera stopped");
        const faces = await readFaces(video);
        if (stopped) return;

        let problem = faceProblem(faces);
        if (!problem) {
          const { turn, embedding } = faces[0];
          const front = samples.length === 0 || samples.length === 3;
          if (front) {
            if (Math.abs(turn) > FRONT_MAX) problem = "Face the camera";
          } else if (samples.length === 2 && Math.sign(turn) === firstSide) {
            problem = "Turn the other way";
          } else if (Math.abs(turn) < SIDE_MIN) {
            problem = "Turn a little more";
          } else if (Math.abs(turn) > SIDE_MAX) {
            problem = "Too far, turn back a little";
          }

          // Two good frames in a row, so a single misread frame isn't saved.
          steady = problem ? 0 : steady + 1;
          if (steady >= 2) {
            steady = 0;
            if (samples.length === 3 && distance(samples[0].embedding, embedding) > MATCH_DISTANCE) {
              samples = [];
              problem = "That didn't look like the same person. Let's start again.";
            } else {
              if (samples.length === 1) firstSide = Math.sign(turn);
              samples = [...samples, { pose: front ? "front" : "side", embedding }];
              if (samples.length === STEPS.length) return onDone(samples);
            }
            setStep(samples.length);
          }
        } else {
          steady = 0;
        }
        setHint(problem);
        await new Promise((resolve) => setTimeout(resolve, 60));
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
    // onDone is a state setter and never changes.
  }, [attempt, onDone]);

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
      <p className="prompt" aria-live="polite">{STEPS[step]}</p>
      <div className="camera">
        <video ref={videoRef} playsInline muted />
        <div className={hint ? "oval" : "oval ok"} />
      </div>
      <progress max={STEPS.length} value={step} aria-label="Face scan progress" />
      <p className="muted" style={{ textAlign: "center", minHeight: "1.5em" }}>{hint ?? "Good, hold still"}</p>
    </section>
  );
}
