/** Longest side of a saved picture. Enough to see the person and what is around the face, at about 40 KB. */
const PICTURE_SIZE = 640;

/** The whole camera picture as a JPEG in base64, or undefined if the browser can't make one. */
export function takePicture(video: HTMLVideoElement) {
  const scale = Math.min(1, PICTURE_SIZE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  const [type, data] = canvas.toDataURL("image/jpeg", 0.6).split(",");
  return type.startsWith("data:image/jpeg") ? data : undefined;
}

/** A wide screen asks for the wide picture laptop cameras give, whole: a squarer one is cut from it, which looks zoomed in. */
export const openCamera = () => navigator.mediaDevices.getUserMedia({
  audio: false,
  video: {
    facingMode: "user",
    ...(matchMedia("(orientation: landscape)").matches
      ? { width: { ideal: 1280 }, height: { ideal: 720 }, resizeMode: { ideal: "none" } }
      : { width: { ideal: 1280 }, height: { ideal: 960 } }),
  },
});

export function cameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "The camera is blocked. Allow camera access for this site in the browser settings, then try again.";
  if (name === "NotFoundError") return "No camera was found on this device.";
  if (name === "NotReadableError") return "Another app is using the camera. Close it, then try again.";
  if (!navigator.mediaDevices) return "The camera only works on a secure (https) address.";
  return "Couldn't start the face scan. Check the connection, then try again.";
}
