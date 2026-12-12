// How a brand sees the state of a license. Display only: the licensing module stays the source of truth.

export const EXPIRING_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface LicenseWindow {
  readonly startsAt: string;
  readonly endsAt: string;
  readonly withdrawnAt?: string;
}

export type LicenseStatus = "active" | "expiring" | "expired" | "withdrawn" | "upcoming";

export interface LicenseState {
  readonly status: LicenseStatus;
  /** Whole days until the end, rounded up. 0 when ended. */
  readonly daysLeft: number;
}

export function licenseState(license: LicenseWindow, now: Date): LicenseState {
  const end = Date.parse(license.endsAt);
  const start = Date.parse(license.startsAt);
  const t = now.getTime();
  const daysLeft = Math.max(0, Math.ceil((end - t) / DAY_MS));
  if (license.withdrawnAt && Date.parse(license.withdrawnAt) <= t) return { status: "withdrawn", daysLeft: 0 };
  if (t >= end) return { status: "expired", daysLeft: 0 };
  if (t < start) return { status: "upcoming", daysLeft };
  if (daysLeft <= EXPIRING_WINDOW_DAYS) return { status: "expiring", daysLeft };
  return { status: "active", daysLeft };
}

/** New generation is possible only for active or expiring licenses with materials left. */
export function canStartNewMaterial(state: LicenseState, used: number, allowed: number): boolean {
  return (state.status === "active" || state.status === "expiring") && used < allowed;
}

export function statusLabel(state: LicenseState): string {
  switch (state.status) {
    case "active":
      return "Active";
    case "expiring":
      return state.daysLeft === 1 ? "Ends tomorrow" : `Ends in ${state.daysLeft} days`;
    case "expired":
      return "Expired";
    case "withdrawn":
      return "Withdrawn";
    case "upcoming":
      return "Starts soon";
  }
}

export type LicenseFilter = "all" | "active" | "expiring" | "ended";

export function matchesFilter(state: LicenseState, filter: LicenseFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "active":
      return state.status === "active" || state.status === "upcoming";
    case "expiring":
      return state.status === "expiring";
    case "ended":
      return state.status === "expired" || state.status === "withdrawn";
  }
}
