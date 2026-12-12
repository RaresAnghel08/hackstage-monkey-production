import { describe, expect, it } from "vitest";
import { assertSafeForEnvironment } from "./flags";

describe("assertSafeForEnvironment", () => {
  it("allows simulation outside production", () => {
    expect(() => assertSafeForEnvironment({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).not.toThrow();
  });
  it("refuses production when a simulated flag is on or unset", () => {
    expect(() => assertSafeForEnvironment({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toThrow(/SIMULATED_VERIFICATION/);
  });
  it("allows production with all simulation explicitly off", () => {
    expect(() =>
      assertSafeForEnvironment({ NODE_ENV: "production", SIMULATED_VERIFICATION: "false", SIMULATED_PAYMENT: "false" } as NodeJS.ProcessEnv),
    ).not.toThrow();
  });
});
