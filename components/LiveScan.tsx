"use client";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { challenge, FIRST_ACTIONS, MOST_ACTIONS } from "@/lib/challenge";
import { cameraError, openCamera } from "@/lib/camera";
import { distance, faceProblem, loadFaceReader, MATCH_DISTANCE, type FaceSample } from "@/lib/face";
import { blinkWatcher, drawFace, jumped, loadEyeReader, type Sight } from "@/lib/liveness";

/** Pictures needed to identify someone. The last one is taken after the actions. */
const PICTURES = 3;
/** Between readings, so there is time to see a blink. */
const READ_EVERY_MS = 250;
/** After mistakes, the next faces need more actions too, so leaving and coming back does not help. */
const REMEMBER_MS = 5 * 60_000;
/** A face may be missed for this long, for example in one bad frame. */
const LOST_MS = 400;

type Props = {
  /**
   * Set while the person is being served. The camera then only checks that they are
   * still there, and looks for the next person when this is cleared.
   */
  name?: string;
  /** Hides the camera and stops looking, but keeps it on so that it comes back at once. */
  paused: boolean;
  /** Called with a live person's face. Returns what to say if they weren't recognised. */
  onPerson: (samples: FaceSample[]) => Promise<string | null>;
  /** The person being served walked away. */
  onLeave: () => void;
};

type Mark = { box: Sight; colour: "" | "good" | "bad"; label: string };
const LINES = { "": "#ffffff", good: "#22c55e", bad: "#ef4444" };

/** The first reading on a page is slow, so it is done before anyone needs it. */
let warm = false;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The attendance camera. It stays on, and gives no name until the face has blinked,
 * which a photo can't do, and has done a few actions when asked, which a recording
 * can't time. To be quick, the face is read in between. The last picture must be of
 * the same person, so nothing can take the place of whoever did the actions.
 */
export function LiveScan(props: Props) {
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });
  const videoRef = useRef<HTMLVideoElement>(null);
  const linesRef = useRef<HTMLCanvasElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [prompt, setPrompt] = useState("Starting the camera…");
  const [mark, setMark] = useState<Mark | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ratio, setRatio] = useState(3 / 4);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;

    async function run() {
      const [readFaces, readEyes] = await Promise.all([
        loadFaceReader(), loadEyeReader(),
        openCamera().then((s) => {
          stream = s;
          if (stopped) s.getTracks().forEach((t) => t.stop());
        }),
      ]);
      const video = videoRef.current;
      if (stopped || !video || !stream) return;
      video.srcObject = stream;
      await video.play();
      if (video.videoHeight) setRatio(video.videoWidth / video.videoHeight);
      if (!warm) await readFaces(video);
      warm = true;
      if (stopped) return;

      let last: Sight | undefined;
      let samples: FaceSample[] = [];
      let blinked = blinkWatcher();
      let actions = challenge(FIRST_ACTIONS);
      let passed = false;
      let mistakes = 0;
      let mistakeAt = 0;
      let serving: string | undefined;
      let left = false;
      let hasBlinked = false;
      let readAt = 0;
      const askActions = () => {
        if (performance.now() - mistakeAt > REMEMBER_MS) mistakes = 0;
        actions = challenge(Math.min(FIRST_ACTIONS + mistakes, MOST_ACTIONS));
      };
      const startAgain = () => {
        samples = [];
        hasBlinked = false;
        blinked = blinkWatcher();
        passed = false;
        askActions();
      };
      /** Reads the followed face now. False if it isn't good enough, or is someone else. */
      const read = async (sight: Sight) => {
        const [face] = await readFaces(video);
        readAt = performance.now();
        if (!face || Math.abs(face.turn) > 0.2 || jumped(sight, { ...face, width: sight.width, height: sight.height })) return false;
        if (samples[0] && distance(samples[0].embedding, face.embedding) > MATCH_DISTANCE) return false;
        samples.push({ pose: "front", embedding: face.embedding });
        return true;
      };

      while (!stopped) {
        if (stream.getVideoTracks()[0].readyState === "ended") throw new Error("camera stopped");
        await new Promise((resolve) => setTimeout(resolve, last ? 15 : 150));
        if (stopped) return;
        if (latest.current.paused) {
          last = undefined;
          serving = undefined;
          setMark(null);
          await pause(100);
          continue;
        }
        // Some browsers stop a video while it is hidden.
        if (video.paused) await video.play();
        const faces = readEyes(video);
        const { name } = latest.current;
        const face = faces[0];

        if (name !== serving) {
          serving = name;
          left = false;
          if (!name) startAgain();
        }
        if (name && left) {
          await pause(50);
          continue;
        }
        const leave = () => {
          left = true;
          last = undefined;
          setMark(null);
          latest.current.onLeave();
        };

        if (!face) {
          if (last && performance.now() - last.at < LOST_MS) continue;
          if (name) { leave(); continue; }
          last = undefined;
          startAgain();
          setMark(null);
          setPrompt("Look at the camera");
          continue;
        }
        const swapped = !last || jumped(last, face);
        last = face;
        if (name) {
          if (swapped) { leave(); continue; }
          setMark({ box: face, colour: "good", label: name });
          setPrompt("");
          continue;
        }
        if (swapped) startAgain();

        const picture = video.parentElement!, stage = picture.parentElement!;
        const problem = faceProblem(faces, {
          width: Math.min(1, stage.clientWidth / picture.clientWidth), height: Math.min(1, stage.clientHeight / picture.clientHeight),
        });
        if (problem) {
          startAgain();
          setMark({ box: face, colour: "", label: "" });
          setPrompt(problem);
          continue;
        }

        hasBlinked = blinked(face) || hasBlinked;
        if (!passed) {
          const { state, say, resting } = actions(face);
          if (state === "wrong") {
            mistakes++;
            mistakeAt = performance.now();
            askActions();
            setMark({ box: face, colour: "bad", label: "" });
            setPrompt("Let's try again. Relax your face");
            continue;
          }
          passed = state === "passed";
          setMark({ box: face, colour: "", label: "" });
          if (!passed) {
            // Not while something is asked, because a reading can hide a quick answer.
            if (resting && samples.length < PICTURES - 1 && performance.now() - readAt > READ_EVERY_MS) await read(face);
            setPrompt(say);
            continue;
          }
        }
        if (!hasBlinked) {
          setMark({ box: face, colour: "", label: "" });
          setPrompt("Now blink");
          continue;
        }
        setMark({ box: face, colour: "", label: "Checking…" });
        setPrompt("Thank you");
        if (!await read(face)) { startAgain(); continue; }
        if (stopped) return;
        if (samples.length < PICTURES) continue;
        const retry = await latest.current.onPerson(samples);
        if (stopped) return;
        if (retry) {
          setMark({ box: last, colour: "bad", label: "Not recognised" });
          setPrompt(retry);
          await pause(2500);
          last = undefined;
        } else {
          mistakes = 0;
          while (!stopped && !latest.current.name && !latest.current.paused) await pause(20);
        }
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

  // Together with the label, before the browser shows either.
  useLayoutEffect(() => {
    if (linesRef.current) drawFace(linesRef.current, mark?.box, LINES[mark?.colour ?? ""]);
  }, [mark]);

  // Nobody watches this device, so it recovers by itself.
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => { setError(null); setAttempt((n) => n + 1); }, 10_000);
    return () => clearTimeout(timer);
  }, [error]);

  if (error) {
    return (
      <section className="card" hidden={props.paused}>
        <p className="error" role="alert">{error}</p>
        <button className="btn" onClick={() => { setError(null); setAttempt(attempt + 1); }}>Try again</button>
      </section>
    );
  }

  const box = mark?.box;
  return (
    <div className="stage" hidden={props.paused}>
      {/* Covers an upright stage, and fits inside a wide one. The lines and the label share its size, so they stay on the face. */}
      <div className="camera" style={{ "--ratio": ratio } as CSSProperties}>
        <video ref={videoRef} playsInline muted />
        <canvas ref={linesRef} />
        {mark && box && (
          // Holds the label above the face. The picture is mirrored, so it is measured from the right.
          <div className={`box ${mark.colour}`} style={{
            right: `${(box.centreX - box.width / 2) * 100}%`, top: `${(box.centreY - box.height / 2) * 100}%`,
            width: `${box.width * 100}%`, height: `${box.height * 100}%`,
          }}>{mark.label && <span>{mark.label}</span>}</div>
        )}
      </div>
      {!props.name && <p className="prompt" aria-live="polite">{prompt}</p>}
    </div>
  );
}
