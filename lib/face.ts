import type * as FaceApi from "@vladmandic/face-api";

/** Saved with every template: templates from different models cannot be compared. */
export const FACE_MODEL = "face-api-1.7.15";
export const EMBEDDING_SIZE = 128;
/**
 * Two faces closer than this count as the same person. Stricter than the
 * library's usual 0.6, because attendance feeds payroll. Tune with real staff.
 */
export const MATCH_DISTANCE = 0.45;
export type FaceSample = { pose: "front" | "side"; embedding: number[] };

/** Where a face is. Positions are fractions of the frame, 0 to 1. */
export type Box = { centreX: number; centreY: number; width: number; height: number };

/** One face in one frame. */
export type Reading = Box & {
  /** 0 facing the camera, towards 1 as they turn to their own left, -1 to their right. */
  turn: number;
  embedding: number[];
};

let loading: Promise<(picture: HTMLVideoElement | HTMLCanvasElement) => Promise<Reading[]>> | undefined;

/** Loads the face library once, in the browser only, and returns a reader that lists the nearest face first. */
export function loadFaceReader() {
  loading ??= (async () => {
    const url = "/face/face-api.esm.js";
    const api: typeof FaceApi = await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ url);
    await Promise.all([
      api.nets.tinyFaceDetector.loadFromUri("/face"),
      api.nets.faceLandmark68Net.loadFromUri("/face"),
      api.nets.faceRecognitionNet.loadFromUri("/face"),
    ]);
    const options = new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
    return async (picture: HTMLVideoElement | HTMLCanvasElement) => {
      const faces = await api.detectAllFaces(picture, options).withFaceLandmarks().withFaceDescriptors();
      return faces.map(({ detection, landmarks, descriptor }): Reading => {
        const { x, y, width, height } = detection.relativeBox;
        const points = landmarks.positions;
        // Compares the nose tip's distance to each edge of the face.
        const left = points[30].x - points[0].x;
        const right = points[16].x - points[30].x;
        return {
          centreX: x + width / 2,
          centreY: y + height / 2,
          width,
          height,
          turn: Math.max(-1, Math.min(1, (left - right) / (left + right || 1))),
          embedding: Array.from(descriptor),
        };
      }).sort((a, b) => b.height - a.height);
    };
  })().catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));

/**
 * Says what is wrong with the picture, or null when the face is usable. When the screen cuts off
 * the edges of the frame, `shown` is how much of it people can see.
 */
export function faceProblem(faces: Box[], shown = { width: 1, height: 1 }): string | null {
  if (faces.length === 0) return "Move your face into the picture";
  // People further back, such as a queue, are ignored.
  if (faces.length > 1 && faces[1].height > faces[0].height * 0.6) return "Only one person at a time, please";
  const [{ centreX, centreY, height }] = faces;
  if (height < 0.27) return "Come a little closer";
  if (height > 0.85 * shown.height) return "Move back a little";
  if (Math.abs(centreX - 0.5) > Math.min(0.18, 0.25 * shown.width) || Math.abs(centreY - 0.5) > Math.min(0.22, 0.25 * shown.height)) return "Move your face to the middle";
  return null;
}
