import type * as Vision from "@mediapipe/tasks-vision";
import type { Box } from "./face";

/** One face in one camera frame. */
export type Sight = Box & {
  /** When the frame was read, in milliseconds. */
  at: number;
  /** How closed both eyes are, 0 open to 1 closed. */
  closed: number;
};

let loading: Promise<(video: HTMLVideoElement) => Sight[]> | undefined;

/** Loads the eye tracker once. It is quick enough to read every frame, which a blink needs. */
export function loadEyeReader() {
  loading ??= (async () => {
    const url = "/face/vision.js";
    const vision: typeof Vision = await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ url);
    const reader = await vision.FaceLandmarker.createFromOptions(
      await vision.FilesetResolver.forVisionTasks("/face/wasm"),
      {
        baseOptions: { modelAssetPath: "/face/face_landmarker.task", delegate: "CPU" },
        runningMode: "VIDEO", numFaces: 2, outputFaceBlendshapes: true,
      },
    );
    return (video: HTMLVideoElement) => {
      const at = performance.now();
      const { faceLandmarks, faceBlendshapes } = reader.detectForVideo(video, at);
      return faceLandmarks.map((points, i): Sight => {
        const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
        const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
        const eye = (name: string) => faceBlendshapes[i]?.categories.find((c) => c.categoryName === name)?.score ?? 0;
        return {
          at,
          centreX: (left + right) / 2, centreY: (top + bottom) / 2, width: right - left, height: bottom - top,
          closed: Math.min(eye("eyeBlinkLeft"), eye("eyeBlinkRight")),
        };
      }).sort((a, b) => b.height - a.height);
    };
  })().catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

/** True when this can't be the same face a moment later, such as one photo swapped for another. */
export function jumped(before: Box, now: Box) {
  const size = now.height / before.height;
  return Math.hypot((now.centreX - before.centreX) / before.width, (now.centreY - before.centreY) / before.height) > 0.4
    || size > 1.3 || size < 1 / 1.3;
}

// How much the eyes must close, compared with a moment before. Together with the
// limits below, 153 simulated photo tricks gave no blink, while nearly all quick
// and slow blinks were seen. Looser limits let some tilted photos through.
const RISE = 0.25;
const CLOSED = 0.28;
/** A natural blink takes 0.1 to 0.4 seconds, but people asked to blink do it slowly. */
const MAX_BLINK_MS = 1500;
/** Frames further apart than this could hide what happened between them. */
const MAX_GAP_MS = 350;

/**
 * Reports each time one face finishes a blink. A tilted, moved or blurred photo can
 * also change the eye reading, so the face must keep its size, shape and place during a blink.
 */
export function blinkWatcher() {
  let seen: Sight[] = [];
  return (now: Sight) => {
    if (seen.length && now.at - seen[seen.length - 1].at > MAX_GAP_MS) seen = [];
    seen = [...seen.filter((s) => now.at - s.at <= MAX_BLINK_MS), now];
    const peak = seen.reduce((a, b) => (b.closed > a.closed ? b : a));
    const open = (s: Sight) => s.closed <= peak.closed - RISE;
    const start = seen.findLastIndex((s) => s.at < peak.at && open(s));
    if (peak.closed < CLOSED || start < 0 || !open(now)) return false;
    const during = seen.slice(start);
    const still = during.every((s) =>
      Math.abs(s.height / now.height - 1) < 0.05 && Math.abs(s.width / now.width - 1) < 0.05
      && Math.hypot(s.centreX - now.centreX, s.centreY - now.centreY) < now.width * 0.12);
    seen = [now];
    return still;
  };
}
