import type { AssetStatus, DraftRequest } from "./types.js";

/**
 * Local stand-in for `packages/policy.canDraft` (owned by marketplace and licensing) until
 * that package exists. It covers only what the capture side knows: the asset exists, the
 * requested version is not newer than the latest, and a real person's consent is active
 * and includes demo generation.
 */
export function canDraft(status: AssetStatus, req: DraftRequest): { allowed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!Number.isInteger(req.version) || req.version < 1 || req.version > status.latest_version) {
    reasons.push("unknown package version");
  }
  if (!req.prompt.trim()) reasons.push("prompt is empty");
  if (req.prompt.length > 2000) reasons.push("prompt is too long");
  if (status.identity_kind === "real_creator") {
    if (!status.consent?.active) reasons.push("the person's consent is not active");
    else if (!status.consent.scopes.includes("demo_generation")) reasons.push("consent does not cover generation");
  }
  if (!status.usable_for_generation) reasons.push("capture reports this identity as not usable");
  return { allowed: reasons.length === 0, reasons };
}
