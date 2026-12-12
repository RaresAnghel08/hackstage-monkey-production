import { describe, expect, it } from "vitest";
import {
  THRESHOLDS,
  classifyAngle,
  cueFor,
  exposure,
  grayFromRgba,
  issuesFor,
  lightingRatio,
  poseFromMatrix,
  sharpness,
  type FrameMeasure,
  type Gray,
} from "./checks";
import { isMediaPipeInfoLog } from "./landmarker";
import { GLASSES_THRESHOLD, bridgeEdgeScore, looksLikeGlasses, medianScore, type Point } from "./glasses";

/** Column-major 4x4 of R = Ry(yaw) * Rx(-pitch) * Rz(roll), the inverse of poseFromMatrix. */
function matrix(yaw: number, pitch: number, roll: number): number[] {
  const [a, b, c] = [yaw, -pitch, roll].map((d) => (d * Math.PI) / 180) as [number, number, number];
  const ry = [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
  const rx = [[1, 0, 0], [0, Math.cos(b), -Math.sin(b)], [0, Math.sin(b), Math.cos(b)]];
  const rz = [[Math.cos(c), -Math.sin(c), 0], [Math.sin(c), Math.cos(c), 0], [0, 0, 1]];
  const mul = (p: number[][], q: number[][]) =>
    p.map((row, i) => q[0]!.map((_, j) => row.reduce((s, _v, k) => s + p[i]![k]! * q[k]![j]!, 0)));
  const r = mul(mul(ry, rx), rz);
  const out = new Array<number>(16).fill(0);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) out[col * 4 + row] = r[row]![col]!;
  out[15] = 1;
  out[14] = -30; // translation sits in the last column, as MediaPipe returns it
  return out;
}

const flat = (width: number, height: number, value: number): Gray => ({
  width,
  height,
  data: new Float32Array(width * height).fill(value),
});

const good: FrameMeasure = {
  faces: 1,
  pose: { yaw: 0, pitch: 0, roll: 0 },
  faceHeightPx: 400,
  landmarkVisibility: 1,
  expression: 0,
  sharpness: 500,
  exposure: { mean: 130, clippedLow: 0, clippedHigh: 0 },
  lightingRatio: 0.9,
  glasses: false,
};

describe("poseFromMatrix", () => {
  it("recovers yaw, pitch and roll from MediaPipe's column-major matrix", () => {
    const pose = poseFromMatrix(matrix(35, -8, 5));
    expect(pose.yaw).toBeCloseTo(35, 5);
    expect(pose.pitch).toBeCloseTo(-8, 5);
    expect(pose.roll).toBeCloseTo(5, 5);
  });

  it("rejects a short or degenerate matrix", () => {
    expect(() => poseFromMatrix([1, 2, 3])).toThrow();
    expect(() => poseFromMatrix(new Array<number>(16).fill(0))).toThrow();
  });
});

describe("classifyAngle (front, then each side turned 45-60 degrees)", () => {
  it.each([
    [0, "front"],
    [50, "left"],
    [-50, "right"],
    [45, "left"],
    [-60, "right"],
    [35, null],
    [70, null],
    [-20, null],
  ])("yaw %d -> %s", (yaw, angle) => {
    expect(classifyAngle({ yaw, pitch: 0, roll: 0 })).toBe(angle);
  });

  it("drops a tilted head", () => {
    expect(classifyAngle({ yaw: 0, pitch: THRESHOLDS.maxAbsPitch + 1, roll: 0 })).toBeNull();
    expect(classifyAngle({ yaw: 0, pitch: 0, roll: THRESHOLDS.maxAbsRoll + 1 })).toBeNull();
  });
});

describe("pixel metrics", () => {
  it("scores a flat image as not sharp and a checkerboard as sharp", () => {
    expect(sharpness(flat(20, 20, 128))).toBe(0);
    const data = new Float32Array(400).map((_, i) => ((i % 20) + Math.floor(i / 20)) % 2 ? 255 : 0);
    expect(sharpness({ width: 20, height: 20, data })).toBeGreaterThan(THRESHOLDS.minSharpness);
  });

  it("measures mean luma and clipped pixels", () => {
    expect(exposure(flat(4, 4, 255))).toEqual({ mean: 255, clippedLow: 0, clippedHigh: 1 });
    expect(exposure(flat(4, 4, 100)).mean).toBe(100);
  });

  it("compares the darker half of the face to the brighter half", () => {
    const data = new Float32Array(16).map((_, i) => (i % 4 < 2 ? 50 : 100));
    expect(lightingRatio({ width: 4, height: 4, data })).toBeCloseTo(0.5);
    expect(lightingRatio(flat(4, 4, 80))).toBe(1);
  });

  it("converts RGBA with Rec. 601 luma weights", () => {
    const g = grayFromRgba([255, 0, 0, 255, 0, 255, 0, 255], 2, 1);
    expect(g.data[0]).toBeCloseTo(0.299 * 255, 3);
    expect(g.data[1]).toBeCloseTo(0.587 * 255, 3);
  });
});

describe("issuesFor", () => {
  it("takes the photo when every check passes", () => {
    expect(issuesFor("front", good)).toEqual([]);
    expect(issuesFor("left", { ...good, pose: { yaw: 52, pitch: 0, roll: 0 } })).toEqual([]);
    expect(issuesFor("right", { ...good, pose: { yaw: -52, pitch: 0, roll: 0 } })).toEqual([]);
  });

  it("asks for a face first, and one face only", () => {
    expect(issuesFor("front", { ...good, faces: 0, pose: null })).toEqual(["no_face"]);
    expect(issuesFor("front", { ...good, faces: 2 })).toEqual(["several_faces"]);
  });

  it("tells the person which way to turn, using their own left and right", () => {
    expect(issuesFor("left", good)).toEqual(["turn_more"]);
    expect(issuesFor("left", { ...good, pose: { yaw: 35, pitch: 0, roll: 0 } })).toEqual(["turn_more"]);
    expect(issuesFor("left", { ...good, pose: { yaw: 70, pitch: 0, roll: 0 } })).toEqual(["turn_less"]);
    expect(issuesFor("right", { ...good, pose: { yaw: 50, pitch: 0, roll: 0 } })).toEqual(["turn_more"]);
    expect(issuesFor("front", { ...good, pose: { yaw: 20, pitch: 0, roll: 0 } })).toEqual(["look_straight"]);
    expect(cueFor("turn_more", "right")).toMatch(/to your right/);
    expect(cueFor("turn_less", "left")).toMatch(/to your right/);
  });

  it("flags distance, glasses, light, blur and expression", () => {
    const issues = issuesFor("front", {
      ...good,
      faceHeightPx: 100,
      glasses: true,
      exposure: { mean: 40, clippedLow: 0, clippedHigh: 0 },
      lightingRatio: 0.3,
      sharpness: 10,
      expression: 0.8,
    });
    expect(issues).toEqual(["too_far", "glasses", "too_dark", "uneven_lighting", "too_blurry", "not_neutral"]);
  });

  it("checks lighting balance on the front photo only, since a turned face is lit unevenly", () => {
    const m = { ...good, pose: { yaw: 52, pitch: 0, roll: 0 }, lightingRatio: 0.2 };
    expect(issuesFor("left", m)).toEqual([]);
    expect(issuesFor("front", { ...good, lightingRatio: 0.2 })).toEqual(["uneven_lighting"]);
  });

  it("waits for pixel checks that have not run yet", () => {
    expect(issuesFor("front", { ...good, sharpness: null, exposure: null, lightingRatio: null, glasses: null })).toEqual([]);
  });
});

describe("glasses hint", () => {
  // A 100x100 face: inner eye corners at x 0.4 / 0.6, bridge from y 0.3 to 0.6.
  const landmarks: Point[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  landmarks[133] = { x: 0.4, y: 0.4 };
  landmarks[362] = { x: 0.6, y: 0.4 };
  landmarks[168] = { x: 0.5, y: 0.3 };
  landmarks[6] = { x: 0.5, y: 0.6 };

  function face(withBridge: boolean): Gray {
    const data = new Float32Array(100 * 100);
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 100; x++) {
        const skin = 140 + y * 0.2; // gentle shading down the nose
        data[y * 100 + x] = withBridge && y >= 34 && y <= 37 ? 30 : skin;
      }
    }
    return { width: 100, height: 100, data };
  }

  it("scores smooth skin low and a dark bar across the bridge high", () => {
    const skin = bridgeEdgeScore(face(false), landmarks);
    const glasses = bridgeEdgeScore(face(true), landmarks);
    expect(skin).not.toBeNull();
    expect(skin!).toBeLessThan(GLASSES_THRESHOLD);
    expect(glasses!).toBeGreaterThan(GLASSES_THRESHOLD);
    expect(looksLikeGlasses(glasses)).toBe(true);
    expect(looksLikeGlasses(skin)).toBe(false);
  });

  it("returns null when the bridge is too small to measure", () => {
    expect(bridgeEdgeScore(face(true), landmarks.map(() => ({ x: 0.5, y: 0.5 })))).toBeNull();
    expect(looksLikeGlasses(null)).toBeNull();
  });

  it("smooths scores with a median", () => {
    expect(medianScore([])).toBeNull();
    expect(medianScore([1, 9, 2])).toBe(2);
    expect(medianScore([1, 2, 3, 10])).toBe(2.5);
  });
});

describe("isMediaPipeInfoLog", () => {
  it("matches MediaPipe's info lines only", () => {
    expect(isMediaPipeInfoLog(["INFO: Created TensorFlow Lite XNNPACK delegate for CPU."])).toBe(true);
    expect(isMediaPipeInfoLog(["Error: camera failed"])).toBe(false);
    expect(isMediaPipeInfoLog([new Error("INFO: not a string")])).toBe(false);
    expect(isMediaPipeInfoLog([])).toBe(false);
  });
});

it("accepts the same focused left view at two resolutions and rejects defocus", () => {
  function check(scale: number, softness: number) {
    const height = 260 * scale, width = 192 * scale;
    const data = Float32Array.from({ length: width * height }, (_, i) => {
      // Alternating contours with the same relative edge width at either resolution.
      const distance = Math.abs((i % width) / scale % 48 - 24) - 12;
      return 128 + 50 * Math.tanh(distance / softness);
    });
    return issuesFor("left", { ...good, pose: { yaw: 50, pitch: 0, roll: 0 },
      faceHeightPx: height, sharpness: sharpness({ width, height, data }) });
  }
  expect(check(1, .6)).toEqual([]);
  expect(check(1.5, .6)).toEqual([]);
  expect(check(3, .6)).toEqual([]);
  expect(check(3, 4)).toContain("too_blurry");
});
