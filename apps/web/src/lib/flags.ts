// Demo flags from architecture.md section 11. Read on the server; pass the values to client components.
// Defaults are the dev/demo values: simulation is on unless a flag is set to "false".

function flag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return raw === "true" || raw === "1";
}

export function getFlags() {
  return {
    simulatedVerification: flag("SIMULATED_VERIFICATION", true),
    simulatedPayment: flag("SIMULATED_PAYMENT", true),
  } as const;
}

export type Flags = ReturnType<typeof getFlags>;
