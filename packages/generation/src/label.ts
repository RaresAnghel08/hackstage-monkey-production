import sharp from "sharp";

export const AI_LABEL = "AI-generated · Artificial Faces";

/** Burn a visible AI label into the image (architecture.md I-9). Returns PNG bytes. */
export async function labelImage(input: Buffer, text: string = AI_LABEL): Promise<Buffer> {
  const img = sharp(input);
  const { width = 1024, height = 1024 } = await img.metadata();
  const fontSize = Math.max(14, Math.round(Math.min(width, height) * 0.028));
  const padX = Math.round(fontSize * 0.8);
  const boxH = Math.round(fontSize * 2);
  const boxW = Math.min(width, Math.round(text.length * fontSize * 0.56) + padX * 2);
  const safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<rect x="${padX}" y="${height - boxH - padX}" width="${boxW}" height="${boxH}" rx="${Math.round(fontSize / 2)}" fill="black" fill-opacity="0.65"/>` +
      `<text x="${padX * 2}" y="${height - padX - Math.round(boxH * 0.32)}" font-family="Segoe UI, Arial, sans-serif" font-size="${fontSize}" fill="white">${safe}</text>` +
      `</svg>`,
  );
  return img.composite([{ input: svg, top: 0, left: 0 }]).png().toBuffer();
}
