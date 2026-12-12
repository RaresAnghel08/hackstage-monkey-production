import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-site paths", () => expect(safeNext("/become-a-model")).toBe("/become-a-model"));
  it("drops external and protocol-relative targets", () => {
    for (const v of ["https://evil.test", "//evil.test", "/\\evil.test", "evil", "", null]) expect(safeNext(v)).toBeNull();
  });
});
