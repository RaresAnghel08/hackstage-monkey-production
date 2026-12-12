// Loads MediaPipe Face Landmarker in the browser (Apache-2.0, docs/adr/0008).
// The WebAssembly runtime is served from our own origin (scripts/copy-mediapipe.mjs). The model
// file is Google's published Face Landmarker model. Video frames never leave the browser: only
// these two files are fetched.

import type { FaceLandmarker } from "@mediapipe/tasks-vision";

export const WASM_BASE = "/mediapipe/wasm";
export const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export type { FaceLandmarker };

/**
 * MediaPipe's WebAssembly runtime prints its own info lines through console.error, for example
 * "INFO: Created TensorFlow Lite XNNPACK delegate for CPU." on the first detection. They are not
 * errors, but the Next.js dev overlay reports them as one. This drops only lines that start with
 * "INFO: " and passes everything else, real errors included, to the original console.error.
 */
export function isMediaPipeInfoLog(args: readonly unknown[]): boolean {
  return typeof args[0] === "string" && args[0].startsWith("INFO: ");
}

let infoFilterInstalled = false;

function filterMediaPipeInfoLogs(): void {
  if (infoFilterInstalled || typeof console === "undefined") return;
  infoFilterInstalled = true;
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (!isMediaPipeInfoLog(args)) original(...args);
  };
}

export async function createFaceLandmarker(runningMode: "VIDEO" | "IMAGE" = "VIDEO"): Promise<FaceLandmarker> {
  filterMediaPipeInfoLogs();
  const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode,
    numFaces: 2, // two, so a second person in frame can be reported
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
    // Below MediaPipe's 0.5 default so a face turned 45-60 degrees stays tracked; the checks still judge it.
    minFaceDetectionConfidence: 0.3,
    minFacePresenceConfidence: 0.3,
    minTrackingConfidence: 0.3,
  });
  try {
    return await FaceLandmarker.createFromOptions(fileset, options("GPU"));
  } catch {
    return FaceLandmarker.createFromOptions(fileset, options("CPU"));
  }
}
