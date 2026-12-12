// Live capture guidance for the "Become a model" page: the three-photo capture (front, left,
// right). The rules follow the three-photo prototype spec (docs/adr/0009): neutral front view,
// each side turned about 45-60 degrees, soft even light, and a retake when a shot is blurry,
// shadowed, clipped or outside its angle. They decide when to take each photo and what to tell
// the person. The numbers are starting values; calibrate them on real captures.

export const THRESHOLDS_VERSION = "web-capture/v2";

export const THRESHOLDS = {
  minSharpness: 100, // variance of the 4-neighbour Laplacian on the grayscale face crop
  minMeanLuma: 70,
  maxMeanLuma: 190,
  maxClippedFraction: 0.05,
  minLightingRatio: 0.6, // darker half / brighter half, front only (a turned face is lit unevenly by nature)
  minFaceHeightPx: 260,
  minLandmarkVisibility: 0.8,
  maxExpression: 0.3, // jawOpen, mouthSmileLeft, mouthSmileRight
  maxAbsPitch: 15,
  maxAbsRoll: 20,
} as const;

export type Angle = "front" | "left" | "right";

/** Inclusive yaw range in degrees for each photo. Positive yaw is the person's own left. */
export const YAW_BINS: Record<Angle, readonly [number, number]> = {
  front: [-10, 10],
  left: [45, 60],
  right: [-60, -45],
};

export interface Pose {
  /** Degrees. Positive means the person turned toward their own left. */
  readonly yaw: number;
  /** Degrees. Positive means chin up. */
  readonly pitch: number;
  readonly roll: number;
}

/**
 * Yaw, pitch and roll from MediaPipe's facial transformation matrix, decomposed as
 * R = Ry(yaw) * Rx(b) * Rz(roll). `data` is the 16 values MediaPipe returns for the web, which are
 * column-major: element (row r, column c) is data[c * 4 + r]. Checked against the real model on
 * the 35 fictional portraits and their mirror images: yaw is positive when the nose points to
 * the image right of an unmirrored frame, which is the person's own left.
 */
export function poseFromMatrix(data: readonly number[]): Pose {
  if (data.length < 16) throw new Error(`expected a 4x4 matrix, got ${data.length} values`);
  const at = (r: number, c: number) => data[c * 4 + r] ?? 0;
  const norms = [0, 1, 2].map((c) => Math.hypot(at(0, c), at(1, c), at(2, c)));
  if (norms.some((n) => n === 0)) throw new Error("degenerate rotation matrix");
  const r = (row: number, col: number) => at(row, col) / (norms[col] ?? 1);
  const deg = (rad: number) => (rad * 180) / Math.PI;
  return {
    yaw: deg(Math.atan2(r(0, 2), r(2, 2))),
    pitch: deg(Math.asin(Math.min(1, Math.max(-1, r(1, 2))))),
    roll: deg(Math.atan2(r(1, 0), r(1, 1))),
  };
}

/** Which photo a pose fits, or null between ranges or when the head is tilted. */
export function classifyAngle(pose: Pose): Angle | null {
  if (Math.abs(pose.pitch) > THRESHOLDS.maxAbsPitch || Math.abs(pose.roll) > THRESHOLDS.maxAbsRoll) return null;
  for (const [angle, [lo, hi]] of Object.entries(YAW_BINS) as [Angle, readonly [number, number]][]) {
    if (pose.yaw >= lo && pose.yaw <= hi) return angle;
  }
  return null;
}

/** A grayscale image: one 0-255 value per pixel, row by row. */
export interface Gray {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

/** Luma of RGBA pixels (Rec. 601 weights 0.299, 0.587, 0.114). */
export function grayFromRgba(rgba: ArrayLike<number>, width: number, height: number): Gray {
  const data = new Float32Array(width * height);
  for (let i = 0; i < data.length; i++) {
    data[i] = 0.299 * (rgba[i * 4] ?? 0) + 0.587 * (rgba[i * 4 + 1] ?? 0) + 0.114 * (rgba[i * 4 + 2] ?? 0);
  }
  return { width, height, data };
}

/** Variance of the 4-neighbour Laplacian. Higher is sharper. */
export function sharpness(g: Gray): number {
  const { width: w, height: h, data } = g;
  // Measure edges at a fixed fraction of face height. A one-pixel step
  // otherwise penalizes larger captures. Interpolate between pixel offsets
  // so a small change in framing cannot suddenly double the step.
  const referenceHeight = 192; // evaluation scale, independent of minimum input size
  const step = Math.max(1, h / referenceHeight);
  const near = Math.floor(step), far = Math.ceil(step);
  const fraction = step - near;
  if (w <= 2 * far || h <= 2 * far) return 0;
  function neighbors(i: number, d: number) {
    return data[i - w*d]! + data[i + w*d]! + data[i - d]! + data[i + d]!;
  }
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = far; y < h - far; y++) {
    for (let x = far; x < w - far; x++) {
      const i = y * w + x;
      const lap = (1 - fraction) * neighbors(i, near) + fraction * neighbors(i, far) - 4 * data[i]!;
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

export interface Exposure {
  readonly mean: number;
  readonly clippedLow: number;
  readonly clippedHigh: number;
}

export function exposure(g: Gray): Exposure {
  let sum = 0;
  let low = 0;
  let high = 0;
  const n = g.width * g.height;
  for (let i = 0; i < n; i++) {
    const v = g.data[i] ?? 0;
    sum += v;
    if (v <= 5) low++;
    if (v >= 250) high++;
  }
  return n === 0 ? { mean: 0, clippedLow: 0, clippedHigh: 0 } : { mean: sum / n, clippedLow: low / n, clippedHigh: high / n };
}

/** Mean luma of the darker vertical half divided by the brighter half, 0 to 1. */
export function lightingRatio(g: Gray): number {
  const half = Math.floor(g.width / 2);
  if (half === 0) return 1;
  let left = 0;
  let right = 0;
  for (let y = 0; y < g.height; y++) {
    for (let x = 0; x < half; x++) {
      left += g.data[y * g.width + x] ?? 0;
      right += g.data[y * g.width + (g.width - half + x)] ?? 0;
    }
  }
  const brighter = Math.max(left, right);
  return brighter === 0 ? 1 : Math.min(left, right) / brighter;
}

export type Issue =
  | "no_face"
  | "several_faces"
  | "face_cut_off"
  | "too_far"
  | "head_tilted"
  | "turn_more"
  | "turn_less"
  | "look_straight"
  | "glasses"
  | "too_dark"
  | "too_bright"
  | "uneven_lighting"
  | "too_blurry"
  | "not_neutral";

/** Everything measured on one video frame. Pixel measures are null until they were computed. */
export interface FrameMeasure {
  readonly faces: number;
  readonly pose: Pose | null;
  readonly faceHeightPx: number;
  readonly landmarkVisibility: number;
  readonly expression: number;
  readonly sharpness: number | null;
  readonly exposure: Exposure | null;
  readonly lightingRatio: number | null;
  readonly glasses: boolean | null;
}

/**
 * What stops this frame from being a good photo of `target`, most important first. An empty
 * list means: take the photo. The order is the order the person should fix things in.
 */
export function issuesFor(target: Angle, m: FrameMeasure): Issue[] {
  if (m.faces === 0 || m.pose === null) return ["no_face"];
  if (m.faces > 1) return ["several_faces"];
  const issues: Issue[] = [];
  if (m.landmarkVisibility < THRESHOLDS.minLandmarkVisibility) issues.push("face_cut_off");
  if (m.faceHeightPx < THRESHOLDS.minFaceHeightPx) issues.push("too_far");
  if (m.glasses) issues.push("glasses");
  if (Math.abs(m.pose.pitch) > THRESHOLDS.maxAbsPitch || Math.abs(m.pose.roll) > THRESHOLDS.maxAbsRoll) {
    issues.push("head_tilted");
  } else {
    const [lo, hi] = YAW_BINS[target];
    const yaw = m.pose.yaw;
    if (target === "front") {
      if (yaw < lo || yaw > hi) issues.push("look_straight");
    } else {
      // Left bins are positive yaw, right bins negative. Compare magnitudes so one rule fits both.
      const want = Math.sign(lo + hi);
      const turned = yaw * want;
      const [min, max] = [Math.min(Math.abs(lo), Math.abs(hi)), Math.max(Math.abs(lo), Math.abs(hi))];
      if (turned < min) issues.push("turn_more");
      else if (turned > max) issues.push("turn_less");
    }
  }
  const e = m.exposure;
  if (e) {
    if (e.mean < THRESHOLDS.minMeanLuma || e.clippedLow > THRESHOLDS.maxClippedFraction) issues.push("too_dark");
    else if (e.mean > THRESHOLDS.maxMeanLuma || e.clippedHigh > THRESHOLDS.maxClippedFraction) issues.push("too_bright");
  }
  if (target === "front" && m.lightingRatio !== null && m.lightingRatio < THRESHOLDS.minLightingRatio) {
    issues.push("uneven_lighting");
  }
  if (m.sharpness !== null && m.sharpness < THRESHOLDS.minSharpness) issues.push("too_blurry");
  if (m.expression > THRESHOLDS.maxExpression) issues.push("not_neutral");
  return issues;
}

/** Plain-language cue for each issue (design-rules.md section 8: say what to do). */
export function cueFor(issue: Issue, target: Angle): string {
  const side = target === "left" ? "left" : "right";
  switch (issue) {
    case "no_face":
      return "Put your face inside the oval.";
    case "several_faces":
      return "Only one person in the frame, please.";
    case "face_cut_off":
      return "Keep your whole face in view.";
    case "too_far":
      return "Move a little closer.";
    case "head_tilted":
      return "Keep your head level.";
    case "turn_more":
      return `Turn your head a little more to your ${side}.`;
    case "turn_less":
      return `A bit too far. Turn back slightly to your ${side === "left" ? "right" : "left"}.`;
    case "look_straight":
      return "Look straight at the camera.";
    case "glasses":
      return "Take off your glasses for this scan.";
    case "too_dark":
      return "Too dark. Face a window or a lamp.";
    case "too_bright":
      return "Too bright. Move away from direct light.";
    case "uneven_lighting":
      return "Light is uneven. Face the light so both sides are lit.";
    case "too_blurry":
      return "Hold still for a moment.";
    case "not_neutral":
      return "Keep a neutral expression, mouth closed.";
  }
}
