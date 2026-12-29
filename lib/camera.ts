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
