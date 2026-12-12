export type DemoAngle = "front" | "left" | "right";
export type DemoPhotos = Partial<Record<DemoAngle, string>>;

export const DEMO_ANGLES: readonly { angle: DemoAngle; label: string; hint: string }[] = [
  { angle: "front", label: "Front", hint: "Looking straight at the camera" },
  { angle: "left", label: "Left side", hint: "Head turned to your left, about halfway" },
  { angle: "right", label: "Right side", hint: "Head turned to your right, about halfway" },
];

const storageKey = (owner: string) => "statueto.draft.v2:" + owner;
const MAX_EDGE = 1600;
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export function loadDemoPhotos(owner: string): DemoPhotos {
  try {
    const raw = sessionStorage.getItem(storageKey(owner));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object") return {};
    const out: DemoPhotos = {};
    for (const { angle } of DEMO_ANGLES) {
      const v = (parsed as Record<string, unknown>)[angle];
      if (typeof v === "string" && v.startsWith("data:image/")) out[angle] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveDemoPhotos(owner: string, photos: DemoPhotos): void {
  sessionStorage.setItem(storageKey(owner), JSON.stringify(photos));
}

export function clearDemoPhotos(owner: string): void {
  sessionStorage.removeItem(storageKey(owner));
}

/** Plain-language problem with a file, or null when it can be used. */
export function checkUpload(file: { type: string; size: number }): string | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) return "Use a JPG, PNG or WebP photo.";
  if (file.size > MAX_UPLOAD_BYTES) return "That photo is over 15 MB. Use a smaller one.";
  return null;
}

/** Downscales to a small JPEG data URL so three photos fit in sessionStorage. */
export async function toDataUrl(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.94);
}
