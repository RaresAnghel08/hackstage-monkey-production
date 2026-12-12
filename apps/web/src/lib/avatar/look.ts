/**
 * Avatar look: which filler body, hair and clothes a creator pairs with their
 * scanned face in Model Studio. It is a styling choice, not identity data, so it
 * lives in plain local storage next to the encrypted scan.
 */

export type Category = "hair" | "top" | "bottom" | "shoes";
export type ManifestItem = { category: Category; id: string; label: string; group: "" | "men" | "women"; node: string; hideBit?: number };
export type Vec3 = [number, number, number];
export type Preset = {
  id: string; label: string; file: string; height: number; skinAverage: Vec3 | null;
  anchors: { eyeLeft: Vec3; eyeRight: Vec3; noseTip: Vec3; chin: Vec3; headTop: Vec3 };
  faceParts: string[]; items: ManifestItem[];
};
export type Manifest = { source: string; presets: Preset[] };

export const NONE = "none";
export const CATEGORIES: { id: Category; label: string; optional: boolean }[] = [
  { id: "hair", label: "Hair", optional: true },
  { id: "top", label: "Top", optional: true },
  { id: "bottom", label: "Bottom", optional: true },
  { id: "shoes", label: "Shoes", optional: true },
];

export type Look = {
  preset: string;
  /** -1 shortest .. 1 tallest */
  height: number;
  /** -1 slim .. 1 broad */
  build: number;
  /** "match" takes the tone from the scanned face. */
  skin: string;
  pick: Record<Category, string>;
  /** "" keeps the asset's own colors. */
  color: Record<Category, string>;
};

export const SKIN_TONES = ["#f3d3bd", "#e5b796", "#c99470", "#a8724f", "#7c5136", "#55382a"];
export const HAIR_COLORS = ["#1c1714", "#4a3021", "#7a4a2b", "#9a4a24", "#c8a46a", "#b8b4ae"];
export const CLOTH_COLORS = ["#f4f3f1", "#2a2a2c", "#2b3a5a", "#9e2f35", "#5d6540", "#cbb592", "#b9b2d8"];

const DEFAULTS: Record<string, Omit<Look, "preset" | "height" | "build" | "skin">> = {
  male: { pick: { hair: "short02", top: "tshirt_tucked", bottom: "cargo", shoes: "sneaker_white" }, color: { hair: "", top: "#f4f3f1", bottom: "", shoes: "" } },
  female: { pick: { hair: "long01", top: "tshirt_female", bottom: "wool", shoes: "sneaker_white" }, color: { hair: "", top: "#b9b2d8", bottom: "#2b3a5a", shoes: "" } },
  neutral: { pick: { hair: "short01", top: "polo", bottom: "cargo", shoes: "sneaker_grey" }, color: { hair: "", top: "#5d6540", bottom: "", shoes: "" } },
};

export function defaultLook(preset = "male"): Look {
  const base = DEFAULTS[preset] ?? DEFAULTS.male!;
  return { preset, height: 0, build: 0, skin: "match", pick: { ...base.pick }, color: { ...base.color } };
}

/** Switch body preset, keeping the creator's own choices where they still apply. */
export function withPreset(look: Look, preset: string): Look {
  const next = defaultLook(preset);
  return { ...next, height: look.height, build: look.build, skin: look.skin };
}

const key = (owner: string) => "statueto.avatar-look." + owner;

function valid(value: unknown): value is Look {
  const v = value as Look;
  return !!v && typeof v.preset === "string" && typeof v.height === "number" && typeof v.build === "number"
    && typeof v.skin === "string" && !!v.pick && !!v.color
    && CATEGORIES.every(c => typeof v.pick[c.id] === "string" && typeof v.color[c.id] === "string");
}

export function loadLook(owner: string): Look | null {
  try {
    const raw = localStorage.getItem(key(owner));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return valid(parsed) ? { ...parsed, height: clamp(parsed.height), build: clamp(parsed.build) } : null;
  } catch { return null; }
}

export function saveLook(owner: string, look: Look) {
  try { localStorage.setItem(key(owner), JSON.stringify(look)); } catch { /* storage full or blocked: the look stays in memory */ }
}

export const clearLook = (owner: string) => { try { localStorage.removeItem(key(owner)); } catch { /* ignore */ } };

export const clamp = (n: number) => Math.max(-1, Math.min(1, Number.isFinite(n) ? n : 0));

export async function loadManifest(): Promise<Manifest> {
  const response = await fetch("/avatar/manifest.json");
  if (!response.ok) throw new Error("Avatar assets are missing");
  return response.json() as Promise<Manifest>;
}
