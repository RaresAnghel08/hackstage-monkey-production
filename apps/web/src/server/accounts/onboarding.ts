/**
 * Onboarding as a checklist of steps with prerequisites, plus the milestones they unlock (ADR-0010).
 * Pure: stored data in, state out. No I/O, so the `policy` package can consume the milestones later
 * (architecture.md section 8). Nothing here blocks entering the account; milestones gate actions.
 */

export const CONSENT_VERSION = "2026-12-creator-v1";

/** done: finished. todo: can be started now. blocked: a prerequisite step is not done. later: not available yet. */
export type StepStatus = "done" | "todo" | "blocked" | "later";

export interface Step<Id extends string, M extends string> {
  id: Id;
  label: string;
  /** One plain sentence on why we ask. */
  why: string;
  /** The milestone this step counts toward, or null for optional extras. */
  unlocks: M | null;
  optional: boolean;
  status: StepStatus;
  /** Prerequisites that are not done yet. */
  blockedBy: Id[];
  /** Plain-language reason the step is not done, when there is one worth saying. */
  blocker?: string;
  estimate?: string;
}

export interface OnboardingState<Id extends string, M extends string> {
  steps: Step<Id, M>[];
  /** First required step that can be done now, or null when nothing is left. */
  next: Id | null;
  /** Counts required steps only; optional extras never hold anyone back. */
  progress: { done: number; total: number; optionalDone: number; optionalTotal: number };
  milestones: Record<M, boolean>;
  /** Every required step is done. */
  complete: boolean;
}

interface Def<Id extends string, M extends string> {
  id: Id;
  label: string;
  why: string;
  unlocks: M | null;
  done: boolean;
  needs?: Id[];
  optional?: boolean;
  later?: boolean;
  blocker?: string;
  estimate?: string;
}

function build<Id extends string, M extends string>(defs: Def<Id, M>[], milestones: Record<M, boolean>): OnboardingState<Id, M> {
  const doneById = new Map(defs.map((d) => [d.id, d.done]));
  const steps = defs.map((d): Step<Id, M> => {
    const blockedBy = (d.needs ?? []).filter((n) => !doneById.get(n));
    const status: StepStatus = d.done ? "done" : d.later ? "later" : blockedBy.length ? "blocked" : "todo";
    return {
      id: d.id, label: d.label, why: d.why, unlocks: d.unlocks, optional: Boolean(d.optional || d.later), status, blockedBy,
      ...(status !== "done" && d.blocker ? { blocker: d.blocker } : {}),
      ...(d.estimate ? { estimate: d.estimate } : {}),
    };
  });
  const required = steps.filter((s) => !s.optional);
  const extras = steps.filter((s) => s.optional && s.status !== "later");
  return {
    steps,
    next: required.find((s) => s.status === "todo")?.id ?? null,
    progress: {
      done: required.filter((s) => s.status === "done").length,
      total: required.length,
      optionalDone: extras.filter((s) => s.status === "done").length,
      optionalTotal: extras.length,
    },
    milestones,
    complete: required.every((s) => s.status === "done"),
  };
}

type Verif = "not_started" | "pending" | "passed" | "failed";

function verifBlocker(status: Verif, fallback: string) {
  if (status === "failed") return "Verification did not pass. You can try again.";
  if (status === "pending") return "Verification is still running.";
  return fallback;
}

// --- Creator ----------------------------------------------------------------

export interface CreatorData {
  emailVerified: boolean;
  displayName: string | null;
  city: string | null;
  adultConfirmed: boolean;
  /** Latest consent row, if any. */
  consent: { version: string; ownsLikeness: boolean; permissionToSubmit: boolean } | null;
  verificationStatus: Verif;
  /** Optional profile extras. */
  bio?: string | null;
  languages?: string | null;
}

export type CreatorStepId = "email" | "about" | "consent" | "verification" | "profile" | "payout";
export type CreatorMilestone = "capture" | "publish";

export const CREATOR_MILESTONE_LABEL: Record<CreatorMilestone, string> = {
  capture: "Capture your face",
  publish: "Publish a listing",
};

export function creatorOnboarding(d: CreatorData): OnboardingState<CreatorStepId, CreatorMilestone> {
  const about = Boolean(d.displayName?.trim() && d.city?.trim() && d.adultConfirmed);
  const consent = Boolean(d.consent?.version === CONSENT_VERSION && d.consent.ownsLikeness && d.consent.permissionToSubmit);
  const verified = d.verificationStatus === "passed";
  const capture = d.adultConfirmed && consent;
  return build<CreatorStepId, CreatorMilestone>(
    [
      {
        id: "email", label: "Email confirmation", unlocks: "publish", done: d.emailVerified,
        why: "So brands' requests and approvals reach you.", blocker: "Open the link we sent to your email.",
      },
      {
        id: "about", label: "About you", unlocks: "capture", done: about, estimate: "1 min",
        why: "Statueto is for adults only. We keep that you confirmed 18+, not your date of birth.",
        blocker: "Add your name and city, and confirm you are 18 or older.",
      },
      {
        id: "consent", label: "Likeness and permission", unlocks: "capture", done: consent, needs: ["about"], estimate: "1 min",
        why: "You can only submit your own face. Nothing is published without a separate opt-in later.",
        blocker: "Confirm the face is yours and you have permission to submit it.",
      },
      {
        id: "verification", label: "Identity verification", unlocks: "publish", done: verified, needs: ["email", "about", "consent"], estimate: "2 min",
        why: "Brands can only request faces whose owner is verified.",
        blocker: verifBlocker(d.verificationStatus, "Complete identity verification."),
      },
      {
        id: "profile", label: "Bio and languages", unlocks: null, optional: true, estimate: "2 min",
        done: Boolean(d.bio?.trim() && d.languages?.trim()),
        why: "Helps brands pick you for the right brief. You can add this any time.",
      },
      {
        id: "payout", label: "Payout details", unlocks: null, later: true, done: false,
        why: "You will add a payout method before your first paid license.",
      },
    ],
    { capture, publish: capture && d.emailVerified && verified },
  );
}

// --- Brand ------------------------------------------------------------------

export interface BrandData {
  emailVerified: boolean;
  workspace: { name: string | null; cui: string | null; endClient: string | null; website?: string | null; industry?: string | null } | null;
  representativeStatus: Verif;
  reviewerAssigned: boolean;
}

export type BrandStepId = "email" | "workspace" | "representative" | "reviewer" | "profile";
export type BrandMilestone = "search" | "request" | "commercial";

export const BRAND_MILESTONE_LABEL: Record<BrandMilestone, string> = {
  search: "Browse the catalog",
  request: "Request a face",
  commercial: "Draft and export approved ads",
};

export function brandOnboarding(d: BrandData): OnboardingState<BrandStepId, BrandMilestone> {
  const w = d.workspace;
  const company = Boolean(w?.name?.trim() && w.cui?.trim() && w.endClient?.trim());
  const rep = d.representativeStatus === "passed";
  const request = d.emailVerified && company;
  return build<BrandStepId, BrandMilestone>(
    [
      {
        id: "email", label: "Email confirmation", unlocks: "request", done: d.emailVerified,
        why: "Creators' decisions and license records are sent there.", blocker: "Open the link we sent to your email.",
      },
      {
        id: "workspace", label: "Company details", unlocks: "request", done: company, estimate: "2 min",
        why: "Every request names who is licensing the face and for which advertiser.",
        blocker: "Add the company name, a valid CUI and the end client.",
      },
      {
        id: "representative", label: "Representative verification", unlocks: "commercial", done: rep, needs: ["workspace"], estimate: "2 min",
        why: "Someone who can sign for the company. Commercial use stays blocked until then.",
        blocker: verifBlocker(d.representativeStatus, "Commercial use stays blocked until a representative is verified."),
      },
      {
        id: "reviewer", label: "Draft reviewer", unlocks: "commercial", done: d.reviewerAssigned, needs: ["representative"], estimate: "30 sec",
        why: "The reviewer checks drafts before they go to the creator.", blocker: "Choose who reviews drafts before approval.",
      },
      {
        id: "profile", label: "Website and industry", unlocks: null, optional: true, estimate: "1 min",
        done: Boolean(w?.website?.trim() && w.industry?.trim()),
        why: "Gives creators context when they review your requests.",
      },
    ],
    { search: true, request, commercial: request && rep && d.reviewerAssigned },
  );
}
