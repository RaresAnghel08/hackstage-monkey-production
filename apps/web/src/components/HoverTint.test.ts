import { describe, expect, it } from "vitest";
import { pickHoverColor } from "./HoverTint";

describe("pickHoverColor", () => {
  it("returns a pastel token from the series", () => {
    expect(pickHoverColor(undefined, () => 0)).toBe("var(--blush-200)");
    expect(pickHoverColor(undefined, () => 0.999)).toBe("var(--lavender-200)");
  });

  it("never repeats the previous colour", () => {
    for (let i = 0; i < 50; i++) {
      expect(pickHoverColor("var(--blush-200)")).not.toBe("var(--blush-200)");
    }
  });
});
