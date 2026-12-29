"use client";
import { useEffect, useRef, useState } from "react";
import { cameraError, openCamera } from "@/lib/camera";
import { distance, faceProblem, loadFaceReader, MATCH_DISTANCE, type Box, type FaceSample } from "@/lib/face";
import { blinkWatcher, jumped, loadEyeReader, type Sight } from "@/lib/liveness";

const BLINKS = 2;
/** Only recent blinks count, so a photo can't collect odd misreadings over time. */
const MEMORY_MS = 8_000;
/** Without the blinks by then, the box turns red. */
const DOUBT_MS = 6_000;
/** A face may be missed for this long, for example in one bad frame. */
const LOST_MS = 400;

type Props = {
  /** Set once the person is identified. The camera then only checks that they are still there. */
  name?: string;
  /** Every view of the person who just finished, who is skipped until they step away. */
  skip?: number[][];
  /** Called with a live person's face. Returns what to say if they weren't recognised. */
  onPerson: (samples: FaceSample[]) => Promise<string | null>;
  /** The identified person walked away. */
  onLeave: () => void;
};

/** A picture of a face that has just blinked, kept in memory only. */
type Shot = { sight: Sight; picture: HTMLCanvasElement };
type Mark = { box: Box; colour: "" | "good" | "bad"; label: string };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The attendance camera. It stays on, and gives no name until the face has
 * blinked, which a photo can't do. The person is identified from pictures taken
 * at the blinks, so a photo can't take the place of whoever blinked.
 */
export function LiveScan(props: Props) {
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });
  const videoRef = useRef<HTMLVideoElement>(null);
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
      // The first reading is slow, so it is done before anyone needs it.
      await readFaces(video);
      if (stopped) return;

      let skip = latest.current.skip;
      let last: Sight | undefined;
      let shots: Shot[] = [];
      let blinked = blinkWatcher();
      let since = 0;
      /** Set just after a blink, so the picture is taken with the eyes open again. */
      let take = 0;
      const startAgain = () => {
        shots = [];
        take = 0;
        blinked = blinkWatcher();
        since = performance.now();
      };
      const takeShot = (sight: Sight): Shot => {
        const picture = document.createElement("canvas");
        picture.width = video.videoWidth;
        picture.height = video.videoHeight;
        picture.getContext("2d")!.drawImage(video, 0, 0);
        return { sight, picture };
      };
      /** The numbers of the face in a picture, or null if it isn't good enough. */
      const readNumbers = async ({ sight, picture }: Shot) => {
        const [face] = await readFaces(picture);
        return face && !jumped(sight, { ...face, width: sight.width, height: sight.height }) && Math.abs(face.turn) <= 0.2
          ? face.embedding : null;
      };

      while (!stopped) {
        if (stream.getVideoTracks()[0].readyState === "ended") throw new Error("camera stopped");
        await new Promise((resolve) => setTimeout(resolve, last ? 15 : 150));
        if (stopped) return;
        const faces = readEyes(video);
        const { name } = latest.current;
        const face = faces[0];

        if (!face) {
          if (last && performance.now() - last.at < LOST_MS) continue;
          if (name) return latest.current.onLeave();
          last = undefined;
          skip = undefined;
          startAgain();
          setMark(null);
          setPrompt("Look at the camera");
          continue;
        }
        const swapped = !last || jumped(last, face);
        last = face;
        if (name) {
          if (swapped) return latest.current.onLeave();
          setMark({ box: face, colour: "good", label: name });
          setPrompt("");
          continue;
        }
        if (swapped) startAgain();

        const problem = faceProblem(faces);
        if (problem) {
          startAgain();
          setMark({ box: face, colour: "", label: "" });
          setPrompt(problem);
          continue;
        }

        if (skip) {
          const numbers = await readNumbers(takeShot(face));
          if (numbers && skip.every((view) => distance(view, numbers) > MATCH_DISTANCE)) skip = undefined;
          else {
            setMark({ box: face, colour: "", label: "" });
            setPrompt("All done. Next person, please step up");
            await pause(200);
          }
          startAgain();
          continue;
        }

        const waited = performance.now() - since;
        setMark(waited > DOUBT_MS
          ? { box: face, colour: "bad", label: "Not a live person" }
          : { box: face, colour: "", label: "Checking…" });
        setPrompt(waited > DOUBT_MS ? "Blink twice. Photos are not accepted." : "Look at the camera and blink twice");

        if (take > 0) {
          shots.push(takeShot(face));
          take -= 1;
        }
        shots = shots.filter((shot) => face.at - shot.sight.at <= MEMORY_MS);
        // Two pictures after the last blink, because matching needs three views.
        if (blinked(face)) take = shots.length >= BLINKS - 1 ? 2 : 1;
        if (shots.length <= BLINKS) continue;

        const samples: FaceSample[] = [];
        for (const shot of shots) {
          const numbers = await readNumbers(shot);
          if (stopped) return;
          if (!numbers || (samples[0] && distance(samples[0].embedding, numbers) > MATCH_DISTANCE)) break;
          samples.push({ pose: "front", embedding: numbers });
        }
        if (samples.length < shots.length) { startAgain(); continue; }
        const retry = await latest.current.onPerson(samples);
        if (stopped) return;
        if (retry) {
          setMark({ box: last, colour: "bad", label: "Not recognised" });
          setPrompt(retry);
          await pause(2500);
          last = undefined;
        } else {
          while (!stopped && !latest.current.name) await pause(20);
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

  // Nobody watches this device, so it recovers by itself.
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => { setError(null); setAttempt((n) => n + 1); }, 10_000);
    return () => clearTimeout(timer);
  }, [error]);

  if (error) {
    return (
      <section className="card">
        <p className="error" role="alert">{error}</p>
        <button className="btn" onClick={() => { setError(null); setAttempt(attempt + 1); }}>Try again</button>
      </section>
    );
  }

  const box = mark?.box;
  return (
    <section className="card">
      {!props.name && <p className="prompt" aria-live="polite">{prompt}</p>}
      <div className="camera" style={{ aspectRatio: ratio, width: `min(100%, ${(props.name ? 45 : 60) * ratio}vh)` }}>
        <video ref={videoRef} playsInline muted />
        {mark && box && (
          // The picture is mirrored, so the box is measured from the right.
          <div className={`box ${mark.colour}`} style={{
            right: `${(box.centreX - box.width / 2) * 100}%`, top: `${(box.centreY - box.height / 2) * 100}%`,
            width: `${box.width * 100}%`, height: `${box.height * 100}%`,
          }}>{mark.label && <span>{mark.label}</span>}</div>
        )}
      </div>
    </section>
  );
}
