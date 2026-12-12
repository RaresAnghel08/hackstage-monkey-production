// Glasses hint for live capture. MediaPipe Face Landmarker does not report glasses, and no
// open-source browser model with a commercial-safe license covers it, so this uses the classic
// nose-bridge cue: the bridge of a pair of glasses draws sharp horizontal edges across the top
// of the nose, where skin is smooth. It is a hint that pauses auto-capture, never a verdict:
// the person can dismiss it (docs/adr/0009).

import type { Gray } from "./checks";

/** A landmark in normalized image coordinates (0..1), as MediaPipe returns it. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

// MediaPipe face mesh indices.
const RIGHT_EYE_INNER = 133;
const LEFT_EYE_INNER = 362;
const BROW_MID = 168; // between the eyebrows, top of the nose bridge
const BRIDGE_MID = 6; // middle of the nose bridge

const BINS = 16;

/**
 * Edge strength across the nose bridge. Each row of the band between the inner eye corners is
 * averaged (which cancels camera noise but keeps a horizontal bar), the rows are resampled to
 * 16 bins (so the score does not depend on face size), and the score is the mean step between
 * bins, divided by the band's mean luma (so lighting matters less), times 100.
 * Skin gives a low value; a glasses bridge gives a high one. Returns null when the band is too
 * small to measure (face too far or turned too much).
 */
export function bridgeEdgeScore(gray: Gray, landmarks: readonly Point[]): number | null {
  const r = landmarks[RIGHT_EYE_INNER];
  const l = landmarks[LEFT_EYE_INNER];
  const top = landmarks[BROW_MID];
  const mid = landmarks[BRIDGE_MID];
  if (!r || !l || !top || !mid) return null;

  const W = gray.width;
  const H = gray.height;
  const cx = ((r.x + l.x) / 2) * W;
  const halfWidth = (Math.abs(l.x - r.x) * W * 0.6) / 2;
  const y0 = Math.round(top.y * H - (mid.y - top.y) * H * 0.3);
  const y1 = Math.round(mid.y * H);
  const x0 = Math.round(cx - halfWidth);
  const x1 = Math.round(cx + halfWidth);
  if (x1 - x0 < 6 || y1 - y0 < BINS || x0 < 0 || y0 < 0 || x1 > W || y1 > H) return null;

  const rows: number[] = [];
  let luma = 0;
  for (let y = y0; y < y1; y++) {
    let sum = 0;
    for (let x = x0; x < x1; x++) sum += gray.data[y * W + x] ?? 0;
    rows.push(sum / (x1 - x0));
    luma += sum;
  }
  const meanLuma = luma / ((y1 - y0) * (x1 - x0));
  if (meanLuma < 1) return null;

  const bins: number[] = [];
  for (let k = 0; k < BINS; k++) {
    const a = Math.floor((k * rows.length) / BINS);
    const z = Math.max(a + 1, Math.floor(((k + 1) * rows.length) / BINS));
    let sum = 0;
    for (let i = a; i < z; i++) sum += rows[i] ?? 0;
    bins.push(sum / (z - a));
  }
  let steps = 0;
  for (let k = 1; k < BINS; k++) steps += Math.abs((bins[k] ?? 0) - (bins[k - 1] ?? 0));
  return (steps / (BINS - 1) / meanLuma) * 100;
}

/**
 * Above this score the bridge looks like it carries glasses. Calibrated on the 35 fictional
 * portraits in public/faces (12 wear glasses), at face sizes of 1.6x and 2.2x the stored
 * images, with and without camera-like noise: glasses scored 1.63 or more, bare faces 1.38
 * or less. Below a 260 px face the capture is rejected as too far anyway. See docs/adr/0009.
 */
export const GLASSES_THRESHOLD = 1.55;

export function looksLikeGlasses(score: number | null): boolean | null {
  return score === null ? null : score > GLASSES_THRESHOLD;
}

/** Median of recent scores, so a single noisy frame neither raises nor clears the hint. */
export function medianScore(scores: readonly number[]): number | null {
  if (scores.length === 0) return null;
  const sorted = [...scores].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? null) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}
