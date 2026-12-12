// Renders the two fixed AI labels once, as transparent PNGs, with the vendored DejaVu font.
// Run after changing the label text: node scripts/make-labels.mjs
// Why: ffmpeg-static's Linux build has no drawtext (no libfreetype), so the server overlays these.
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const font = path.join(here, "../assets/fonts/DejaVuSans.ttf");
const labels = { "ai-preview-simulated.png": "AI preview - Simulated", "ai-generated.png": "AI generated" };

for (const [file, text] of Object.entries(labels)) {
  const glyphs = sharp({ text: { text: `<span foreground="white">${text}</span>`, fontfile: font, font: "DejaVu Sans 18", rgba: true, dpi: 96 } });
  const { width, height } = await glyphs.metadata();
  const pad = 8;
  const box = { width: width + pad * 2, height: height + pad * 2 };
  await sharp({ create: { ...box, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.8 } } })
    .composite([{ input: await glyphs.png().toBuffer(), top: pad, left: pad }])
    .png()
    .toFile(path.join(here, "../assets/labels", file));
  console.log(file, box.width + "x" + box.height);
}
