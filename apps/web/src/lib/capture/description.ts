import { WASM_BASE } from "./landmarker";

type Point = { x: number; y: number };
const percent = (ratio: number) => Math.round(100 * ratio) + "%";
const band = (value: number, low: number, high: number, a: string, b: string, c: string) =>
  value < low ? a : value > high ? c : b;

// Use ratios within the leveled front view, never physical dimensions.
export function structure(points: Point[]) {
  const width = (a: number, b: number) => Math.abs(points[a]!.x - points[b]!.x);
  const height = (a: number, b: number) => Math.abs(points[a]!.y - points[b]!.y);
  const cheeks = width(234, 454);
  const length = height(10, 152);
  const jaw = width(172, 397) / cheeks;
  const eye = (width(33, 133) + width(362, 263)) / 2;
  const gap = width(133, 362) / eye;
  const tilt = ((points[33]!.y - points[133]!.y) + (points[263]!.y - points[362]!.y)) / (2 * eye);
  const nose = width(98, 327);
  const mouth = width(61, 291);
  const upper = height(0, 13);
  const lower = height(14, 17);
  return [
    `Face outline — The face appears ${band(length / cheeks, 1.15, 1.36, "broad", "slightly longer than wide", "elongated")}. Forehead to chin measures about ${percent(length / cheeks)} of the cheek-to-cheek width. At the temples the outline spans ${percent(width(127, 356) / cheeks)} of that width.`,
    `Jaw and chin — The lower face ${band(jaw, .72, .86, "narrows sharply", "tapers gradually", "stays broad")} from the cheeks to the jaw angles (${percent(jaw)} of cheek width). The span below the lower lip accounts for ${percent(height(17, 152) / length)} of face height.`,
    `Eyes and brows — The inner corners sit ${gap.toFixed(1)} eye widths apart. The outer corners ${band(tilt, -.05, .05, "slope down", "sit roughly level with the inner corners", "sweep upward")}. The average lid opening is ${percent((height(159, 145) + height(386, 374)) / (2 * eye))} of eye width. The brows sit about ${percent((height(105, 159) + height(334, 386)) / (2 * eye))} of an eye width above the upper lids.`,
    `Nose — The bridge to base spans ${percent(height(168, 2) / length)} of face height. The nose flares to ${percent(nose / cheeks)} of cheek width at the nostrils, ${band(nose / width(133, 362), .9, 1.1, "narrower than", "close to", "wider than")} the gap between the eyes.`,
    `Mouth — The mouth spans ${percent(mouth / cheeks)} of cheek width. The lower lip appears ${band(lower / upper, .85, 1.15, "thinner than", "about as full as", "fuller than")} the upper lip. The distance from nose base to upper lip is about ${percent(height(2, 0) / height(2, 152))} of the nose-to-chin span.`,
  ];
}

type RGB = [number, number, number];
function shade(samples: RGB[]) {
  const light = ([r,g,b]: RGB) => .299*r + .587*g + .114*b;
  samples.sort((a,b) => light(a) - light(b));
  const at = (fraction: number) => samples[Math.floor(samples.length * fraction)]!;
  const mid = at(.5);
  const [r,g,b] = mid;
  const value = light(mid);
  const tone = value < 32 ? "near black" : value > 230 ? "near white" :
    Math.max(...mid) - Math.min(...mid) < 14 ? "neutral gray" :
    b > r && b > g ? "blue-toned" : g > r ? "green-toned" :
    g - b > r - g + 10 ? "golden" : r - g > 2 * (g - b) ? "reddish" :
    value > 165 ? "peach beige" : "warm brown";
  return {
    color: tone + " (#" + mid.map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase() + ")",
    contrast: band(light(at(.85)) - light(at(.15)), 25, 55, "subtle", "moderate", "strong"),
  };
}

// MediaPipe Selfie Multiclass v1 labels 1 and 3 are hair and facial skin.
// Sample the uncropped image so the crown is still in view.
export function appearance(mask: Uint8Array, pixels: Uint8ClampedArray, w: number, points: Point[]) {
  const hair: RGB[] = [], left: RGB[] = [], right: RGB[] = [];
  const faceHeight = points[152]!.y - points[10]!.y;
  let top = Infinity, bottom = 0;
  let hairWidth = 0;
  let rowStart = -1;
  // Measure small-scale contrast away from mask boundaries, where background
  // and neighboring features would exaggerate apparent texture.
  const texture = { hair: { sum: 0, count: 0 }, skin: { sum: 0, count: 0 } };
  function sampleDetail(i: number, region: keyof typeof texture) {
    if (i < w || i % w === 0 || mask[i-1] !== mask[i] || mask[i-w] !== mask[i]) return;
    const green = (index: number) => pixels[4 * index + 1]!;
    texture[region].sum += Math.abs(green(i) - green(i-1)) + Math.abs(green(i) - green(i-w));
    texture[region].count += 2;
  }
  function detail(region: keyof typeof texture) {
    const { sum, count } = texture[region];
    if (count < 100) return "";
    return " Fine detail appears " + band(sum / count, 3, 8, "soft", "lightly textured", "pronounced") + " at this resolution.";
  }
  for (let i = 0; i < mask.length; i++) {
    const x = i % w, y = Math.floor(i / w);
    if (x === 0) rowStart = -1;
    const color: RGB = [pixels[4*i]!, pixels[4*i+1]!, pixels[4*i+2]!];
    if (mask[i] === 1) {
      hair.push(color);
      sampleDetail(i, "hair");
      if (rowStart < 0) rowStart = x;
      hairWidth = Math.max(hairWidth, x - rowStart);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (mask[i] === 3 && y > points[168]!.y + faceHeight * .11 && y < points[2]!.y &&
        Math.abs(x - points[1]!.x) > faceHeight * .12) {
      sampleDetail(i, "skin");
      (x < points[1]!.x ? left : right).push(color);
    }
  }
  const lines = [];
  if (hair.length > 100) {
    const sample = shade(hair);
    const end = bottom > points[152]!.y ? "below the chin" : bottom > points[2]!.y ? "along the lower face" :
      bottom > points[168]!.y ? "along the upper cheeks" : "above eye level";
    lines.push(`Hair — The dominant visible shade is ${sample.color}, with ${sample.contrast} contrast between highlights and shadows. The visible silhouette spans up to ${percent(hairWidth / Math.abs(points[454]!.x - points[234]!.x))} of cheek width and extends ${end}.` +
      (top < 3 ? " The crown is cropped." : top < points[10]!.y ? ` The crown rises about ${percent((points[10]!.y - top) / faceHeight)} of a face height above the forehead landmark.` : "") + detail("hair"));
  } else lines.push("Hair — Too little hair is visible to estimate color or length.");
  if (left.length > 20 && right.length > 20) {
    const sample = shade([...left, ...right]);
    lines.push(`Skin — In this light the cheeks appear ${sample.color}, with ${sample.contrast} tonal variation. The subject’s left cheek reads as ${shade(right).color} and the right as ${shade(left).color}.` + detail("skin") + " Lighting and shadows can shift these colors.");
  } else lines.push("Skin — The cheeks are obscured or too small to sample reliably.");
  return lines;
}

export async function describe(image: HTMLImageElement, landmarks: Point[], leveled: Point[]) {
  const lines = structure(leveled);
  const source = "MediaPipe Face Landmarker v1";
  try {
    const { ImageSegmenter, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const response = await fetch("https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite", {
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error("Segmentation model unavailable");
    const model = await ImageSegmenter.createFromOptions(await FilesetResolver.forVisionTasks(WASM_BASE), {
      baseOptions: { modelAssetBuffer: new Uint8Array(await response.arrayBuffer()) },
      outputCategoryMask: true, outputConfidenceMasks: false,
    });
    try {
      const canvas = document.createElement("canvas");
      const scale = 512 / Math.max(image.naturalWidth, image.naturalHeight);
      const w = canvas.width = Math.round(image.naturalWidth * scale);
      const h = canvas.height = Math.round(image.naturalHeight * scale);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      model.segment(canvas, result => {
        lines.push(...appearance(result.categoryMask!.getAsUint8Array(), pixels, w,
          landmarks.map(p => ({ x: p.x * w, y: p.y * h }))));
      });
      return { text: lines.join("\n\n"), source: source + " + Selfie Multiclass v1", edited: false };
    } finally { model.close(); }
  } catch {
    return { text: lines.join("\n\n"), source, edited: false, partial: true };
  }
}
