// Romanian company tax ID (CUI / CIF): format and check digit, so typos are caught before any lookup.

const KEY = [7, 5, 3, 2, 1, 7, 5, 3, 2] as const;

/** Strips spaces and an optional "RO" prefix. Returns digits only, or undefined if anything else is left. */
export function normalizeCui(input: string): string | undefined {
  const compact = input.replace(/\s+/g, "").toUpperCase().replace(/^RO/, "");
  return /^\d{2,10}$/.test(compact) ? compact : undefined;
}

export function isValidCui(input: string): boolean {
  const digits = normalizeCui(input);
  if (!digits) return false;
  const control = Number(digits.slice(-1));
  const body = digits.slice(0, -1).padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(body[i]) * (KEY[i] ?? 0);
  const expected = ((sum * 10) % 11) % 10;
  return expected === control;
}
