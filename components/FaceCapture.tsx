"use client";
import { useEffect, useRef, useState } from "react";
import { cameraError, openCamera } from "@/lib/camera";
import { distance, faceProblem, loadFaceReader, MATCH_DISTANCE, type FaceSample } from "@/lib/face";

type ScanStep = "front" | "side" | "otherSide";

/** Either side may come first. */
const STEPS: ScanStep[] = ["front", "side", "otherSide", "front"];

const PROMPTS: Record<ScanStep, string> = {
  front: "Look straight at the camera",
  side: "Slowly turn your head to one side",
  otherSide: "Now turn to the other side",
};

// How far the head may be turned, on the scale of Reading.turn.
const FRONT_MAX = 0.2;
const SIDE_MIN = 0.3;
const SIDE_MAX = 0.75;

type Props = { onDone: (samples: FaceSample[]) => void };

/** Guided face scan for registration. The callback is read once, when the scan starts. */
export function FaceCapture(props: Props) {
  const latest = useRef(props);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const [hint, setHint] = useState<string | null>("Starting the camera…");
  const [error, setError] = useState<string | null>(null);
  const [ratio, setRatio] = useState(4 / 3);

  useEffect(() => {
    const { onDone } = latest.current;
    let stopped = false;
    let stream: MediaStream | undefined;

    async function run() {
      const [readFaces, media] = await Promise.all([
        loadFaceReader(),
        openCamera().then((s) => {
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

      while (!stopped) {
        if (media.getVideoTracks()[0].readyState === "ended") throw new Error("camera stopped");
        const faces = await readFaces(video);
        if (stopped) return;
        let problem = faceProblem(faces);
        if (!problem) {
          const { turn, embedding } = faces[0];
          const want = STEPS[samples.length];
          const side = Math.sign(turn);
          const asked = want === "otherSide" ? -firstSide : side;
          if (want === "front") {
            if (Math.abs(turn) > FRONT_MAX) problem = "Face the camera";
          } else if (Math.abs(turn) >= SIDE_MIN && side !== asked) {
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
            if (want === "front" && samples.length > 0 && distance(samples[0].embedding, embedding) > MATCH_DISTANCE) {
              samples = [];
              problem = "That didn't look like the same person. Let's start again.";
            } else {
              if (want === "side") firstSide = side;
              samples = [...samples, { pose: want === "front" ? "front" : "side", embedding }];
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
  }, [attempt]);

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
      <p className="prompt" aria-live="polite">{PROMPTS[STEPS[step]]}</p>
      <div className="camera" style={{ aspectRatio: ratio, width: `min(100%, ${65 * ratio}vh)` }}>
        <video ref={videoRef} playsInline muted />
        <div className={hint ? "oval" : "oval ok"} />
      </div>
      <progress max={STEPS.length} value={step} aria-label="Face scan progress" />
      <p className="muted" style={{ textAlign: "center", minHeight: "1.5em" }}>{hint ?? "Good, hold still"}</p>
    </section>
  );
}
