// Serves the face library and its models from our own site, so the browser
// never fetches them from (or reports to) a third party.
import { cp, mkdir, rm } from "node:fs/promises";

const from = new URL("../node_modules/@vladmandic/face-api/", import.meta.url);
const to = new URL("../public/face/", import.meta.url);

await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });

const vision = new URL("../node_modules/@mediapipe/tasks-vision/", import.meta.url);
await cp(new URL("vision_bundle.mjs", vision), new URL("vision.js", to));
for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  await cp(new URL(`wasm/${file}`, vision), new URL(`wasm/${file}`, to));
}
await cp(new URL("../models/face_landmarker.task", import.meta.url), new URL("face_landmarker.task", to));

await cp(new URL("dist/face-api.esm.js", from), new URL("face-api.esm.js", to));
for (const model of ["tiny_face_detector", "face_landmark_68", "face_recognition"]) {
  for (const file of [`${model}_model.bin`, `${model}_model-weights_manifest.json`]) {
    await cp(new URL(`model/${file}`, from), new URL(file, to));
  }
}
