import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LANDING_FACES } from "./faces";

const PUBLIC_DIR = join(__dirname, "..", "..", "public");

describe("landing faces", () => {
  it("fills five carousel columns evenly", () => {
    expect(LANDING_FACES.length % 5).toBe(0);
  });

  it("has unique ids and a file on disk for every face", () => {
    const ids = new Set(LANDING_FACES.map((face) => face.id));
    expect(ids.size).toBe(LANDING_FACES.length);
    for (const face of LANDING_FACES) {
      expect(existsSync(join(PUBLIC_DIR, face.src)), face.src).toBe(true);
    }
  });

  it("labels every face as AI-generated and fictional (I-9)", () => {
    for (const face of LANDING_FACES) {
      expect(face.alt).toMatch(/^AI-generated portrait of a fictional /);
    }
  });

  it("records a dataset source for provenance (I-11)", () => {
    for (const face of LANDING_FACES) {
      expect(face.source).toMatch(/^image_\d{7}$/);
    }
  });
});
