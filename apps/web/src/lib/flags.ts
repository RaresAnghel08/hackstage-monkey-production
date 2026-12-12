// Environment flags (architecture.md section 11). Production refuses to start with any SIMULATED_* flag on.

const on = (v: string | undefined, fallback: boolean) => (v === undefined ? fallback : v === "true");

export const flags = {
  get simulatedVerification() { return on(process.env.SIMULATED_VERIFICATION, true); },
  get simulatedPayment() { return on(process.env.SIMULATED_PAYMENT, true); },
  get fictionalOnly() { return on(process.env.FICTIONAL_ONLY, true); },
  /** "mock" simulates generation (labeled in the UI); anything else means a real provider (section 11). */
  get generationProvider() { return process.env.GENERATION_PROVIDER ?? "mock"; },
};

/** Throws when production would run with simulation on. Call once at server start. */
export function assertSafeForEnvironment(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== "production") return;
  const bad = (["SIMULATED_VERIFICATION", "SIMULATED_PAYMENT"] as const).filter((k) => on(env[k], true));
  if (bad.length) throw new Error(`Refusing to start in production with simulation on: ${bad.join(", ")}`);
}
