import { and, eq, desc } from "drizzle-orm";
import { ulid } from "ulid";
import { withIdentityPrivate, type Db } from "../db/client";
import { auditLog, brandMember, brandWorkspace, creatorConsent, creatorProfile, identityCheck } from "../db/schema";
import { parseSocialLinks } from "@/lib/socials";
import { isValidCui, normalizeCui } from "./cui";
import {
  COUNTRY_CODES, GENERATOR_CODES, INDUSTRY_CODES, LANGUAGE_CODES, TEAM_SIZES,
} from "./profile-options";
import {
  brandOnboarding, CONSENT_VERSION, creatorOnboarding, type BrandData, type CreatorData,
} from "./onboarding";

export type AccountType = "creator" | "brand";
export type Result = { ok: true } | { ok: false; error: string };

type Verif = "not_started" | "pending" | "passed" | "failed";
const asVerif = (s: string): Verif => (["pending", "passed", "failed"].includes(s) ? (s as Verif) : "not_started");

function audit(actorUserId: string, event: string, subjectId: string, detail?: string) {
  return { id: `aud_${ulid()}`, actorUserId, event, subjectId, detail: detail ?? null };
}

// --- Creator ----------------------------------------------------------------

export async function ensureCreator(db: Db, userId: string) {
  const [existing] = await db.select().from(creatorProfile).where(eq(creatorProfile.userId, userId));
  if (existing) return existing;
  const row = { id: `crt_${ulid()}`, userId };
  await db.insert(creatorProfile).values(row).onConflictDoNothing();
  const [created] = await db.select().from(creatorProfile).where(eq(creatorProfile.userId, userId));
  if (!created) throw new Error("creator profile missing after insert");
  return created;
}

/** `emailVerified` comes from the verified Supabase user; only the pages that show the email step need it. */
export async function loadCreator(db: Db, userId: string, emailVerified = false) {
  const profile = await ensureCreator(db, userId);
  const [consent] = await db.select().from(creatorConsent).where(eq(creatorConsent.creatorId, profile.id)).orderBy(desc(creatorConsent.grantedAt)).limit(1);
  const data: CreatorData = {
    emailVerified,
    displayName: profile.displayName,
    city: profile.city,
    adultConfirmed: profile.adultConfirmedAt !== null,
    consent: consent ? { version: consent.consentVersion, ownsLikeness: consent.ownsLikeness, permissionToSubmit: consent.permissionToSubmit } : null,
    verificationStatus: asVerif(profile.verificationStatus),
    languages: profile.languages,
  };
  return { profile, data, state: creatorOnboarding(data) };
}

/** Name and city, needed before publishing a listing. Not needed to capture or generate a model. */
export async function saveCreatorAbout(db: Db, userId: string, input: { displayName: string; city: string }): Promise<Result> {
  const displayName = input.displayName.trim();
  const city = input.city.trim();
  if (displayName.length < 2 || displayName.length > 80) return { ok: false, error: "Enter a name between 2 and 80 characters." };
  if (city.length < 2 || city.length > 80) return { ok: false, error: "Enter your city." };
  const profile = await ensureCreator(db, userId);
  await db.transaction(async (tx) => {
    await tx.update(creatorProfile).set({ displayName, city, updatedAt: new Date() }).where(eq(creatorProfile.id, profile.id));
    await tx.insert(auditLog).values(audit(userId, "creator.profile_updated", profile.id));
  });
  return { ok: true };
}

/**
 * The one step before capture (ADR-0010, I-8): adult confirmation plus likeness consent, in one go.
 * Records each part once, with its own audit event; consent rows stay append-only.
 */
export async function confirmReadyToCapture(
  db: Db, userId: string, input: { adult: boolean; ownsLikeness: boolean; permissionToSubmit: boolean },
): Promise<Result> {
  if (!input.adult) return { ok: false, error: "You must be 18 or older to use Statueto." };
  if (!input.ownsLikeness || !input.permissionToSubmit) return { ok: false, error: "All three confirmations are needed to continue." };
  const { profile, data } = await loadCreator(db, userId);
  const consentCurrent = data.consent?.version === CONSENT_VERSION && data.consent.ownsLikeness && data.consent.permissionToSubmit;
  await db.transaction(async (tx) => {
    if (!profile.adultConfirmedAt) {
      await tx.update(creatorProfile).set({ adultConfirmedAt: new Date(), updatedAt: new Date() }).where(eq(creatorProfile.id, profile.id));
      await tx.insert(auditLog).values(audit(userId, "creator.adult_confirmed", profile.id));
    }
    if (!consentCurrent) {
      await tx.insert(creatorConsent).values({
        id: `cns_${ulid()}`, creatorId: profile.id, consentVersion: CONSENT_VERSION, ownsLikeness: true, permissionToSubmit: true,
      });
      await tx.insert(auditLog).values(audit(userId, "creator.consent_granted", profile.id, CONSENT_VERSION));
    }
  });
  return { ok: true };
}

/** An account receipt for a local scan. Never used to authorize licensing. */
export async function recordLocalModel(db: Db, userId: string, ready: boolean): Promise<Result> {
  const { profile, state } = await loadCreator(db, userId);
  if (!state.milestones.capture) return { ok: false, error: "Confirm it's you before creating a model." };
  await db.transaction(async (tx) => {
    await tx.update(creatorProfile).set({ modelStatus: ready ? "ready" : "none", modelReadyAt: ready ? new Date() : null, updatedAt: new Date() }).where(eq(creatorProfile.id, profile.id));
    await tx.insert(auditLog).values(audit(userId, ready ? "creator.model_generated" : "creator.model_removed", profile.id, "local-estimate-v1"));
  });
  return { ok: true };
}

export interface CreatorProfileInput {
  displayName: string;
  city: string;
  countryCode: string;
  languages: string[];
  /** Pasted social links. Omit to leave the saved links as they are. */
  socialLinks?: string[];
}

/** Edits the profile page fields. Never touches the adult confirmation, consent or any status. */
export async function saveCreatorProfile(db: Db, userId: string, input: CreatorProfileInput): Promise<Result> {
  const profile = await ensureCreator(db, userId);
  const displayName = input.displayName.trim();
  const city = input.city.trim();
  const countryCode = input.countryCode.trim().toUpperCase();
  if (displayName && (displayName.length < 2 || displayName.length > 80)) return { ok: false, error: "Enter a name between 2 and 80 characters." };
  if (!displayName && profile.displayName) return { ok: false, error: "Your name shown to brands cannot be empty." };
  if (city && (city.length < 2 || city.length > 80)) return { ok: false, error: "Enter your city." };
  if (!city && profile.city) return { ok: false, error: "Your city cannot be empty." };
  if (countryCode && !COUNTRY_CODES.has(countryCode)) return { ok: false, error: "Choose a country from the list." };
  if (input.languages.some((l) => !LANGUAGE_CODES.has(l))) return { ok: false, error: "Choose languages from the list." };
  const socials = input.socialLinks === undefined ? null : parseSocialLinks(input.socialLinks);
  if (socials && !socials.ok) return socials;
  await db.transaction(async (tx) => {
    await tx.update(creatorProfile).set({
      displayName: displayName || null, city: city || null, countryCode: countryCode || null,
      languages: [...new Set(input.languages)].join(","), updatedAt: new Date(),
      ...(socials ? { socialLinks: socials.links } : {}),
    }).where(eq(creatorProfile.id, profile.id));
    await tx.insert(auditLog).values(audit(userId, "creator.profile_updated", profile.id));
  });
  return { ok: true };
}

/** Simulated verification (SIMULATED_VERIFICATION). Stores status and a fake provider ref only. */
export async function runCreatorVerification(db: Db, userId: string, simulated: boolean): Promise<Result> {
  if (!simulated) return { ok: false, error: "No verification provider is configured." };
  const { profile, state } = await loadCreator(db, userId);
  if (!state.milestones.capture) {
    return { ok: false, error: "Confirm it's you first." };
  }
  await recordVerification(userId, profile.id, "creator_identity", "creator.verification_passed");
  return { ok: true };
}

async function recordVerification(userId: string, subjectId: string, kind: "creator_identity" | "brand_representative", event: string) {
  await withIdentityPrivate(async (tx) => {
    const [prev] = await tx.select().from(identityCheck).where(and(eq(identityCheck.subjectId, subjectId), eq(identityCheck.kind, kind)));
    if (prev) {
      await tx.update(identityCheck).set({ status: "passed", attempts: prev.attempts + 1, updatedAt: new Date() }).where(eq(identityCheck.id, prev.id));
    } else {
      await tx.insert(identityCheck).values({ id: `chk_${ulid()}`, subjectId, kind, status: "passed", providerRef: `sim_${ulid()}`, simulated: true });
    }
    if (kind === "creator_identity") {
      await tx.update(creatorProfile).set({ verificationStatus: "passed", updatedAt: new Date() }).where(eq(creatorProfile.id, subjectId));
    } else {
      await tx.update(brandWorkspace).set({ representativeStatus: "passed", updatedAt: new Date() }).where(eq(brandWorkspace.id, subjectId));
    }
    await tx.insert(auditLog).values(audit(userId, event, subjectId, "simulated"));
  });
}

// --- Brand ------------------------------------------------------------------

export async function ensureBrand(db: Db, userId: string) {
  const [m] = await db.select().from(brandMember).where(eq(brandMember.userId, userId));
  if (m) return m;
  const workspaceId = `brd_${ulid()}`;
  await db.transaction(async (tx) => {
    await tx.insert(brandWorkspace).values({ id: workspaceId, name: "" });
    await tx.insert(brandMember).values({ id: `mem_${ulid()}`, workspaceId, userId, role: "owner" });
    await tx.insert(auditLog).values(audit(userId, "brand.workspace_created", workspaceId));
  });
  const [created] = await db.select().from(brandMember).where(eq(brandMember.userId, userId));
  if (!created) throw new Error("brand member missing after insert");
  return created;
}

export async function loadBrand(db: Db, userId: string, emailVerified = false) {
  const member = await ensureBrand(db, userId);
  const [w] = await db.select().from(brandWorkspace).where(eq(brandWorkspace.id, member.workspaceId));
  if (!w) throw new Error("workspace missing");
  const data: BrandData = {
    emailVerified,
    workspace: { name: w.name || null, cui: w.cui, endClient: w.endClient, website: w.website, industry: w.industry },
    representativeStatus: asVerif(w.representativeStatus),
    reviewerAssigned: w.reviewerMemberId !== null,
  };
  return { workspace: w, member, data, state: brandOnboarding(data) };
}

export async function saveBrandCompany(
  db: Db, userId: string, input: { name: string; cui: string; endClient: string },
): Promise<Result> {
  const name = input.name.trim();
  const endClient = input.endClient.trim();
  if (name.length < 2 || name.length > 120) return { ok: false, error: "Enter the company name." };
  if (endClient.length < 2 || endClient.length > 120) return { ok: false, error: "Enter the end client." };
  if (!isValidCui(input.cui)) return { ok: false, error: "That CUI does not look right. Check the digits." };
  const { workspace, member } = await loadBrand(db, userId);
  if (member.role !== "owner") return { ok: false, error: "Only the workspace owner can change company details." };
  if (workspace.representativeStatus === "passed" && (workspace.cui !== normalizeCui(input.cui) || workspace.name !== name)) {
    return { ok: false, error: "Company name and CUI are locked after representative verification. Use a separate workspace for another company." };
  }
  await db.transaction(async (tx) => {
    await tx.update(brandWorkspace).set({ name, cui: normalizeCui(input.cui)!, endClient, countryCode: "RO", updatedAt: new Date() }).where(eq(brandWorkspace.id, workspace.id));
    await tx.insert(auditLog).values(audit(userId, "brand.company_saved", workspace.id));
  });
  return { ok: true };
}

export interface BrandProfileInput {
  website: string;
  industry: string;
  teamSize: string;
  intendedGenerators: string[];
  billingEmail: string;
}

/** Edits the optional workspace extras. Company details go through saveBrandCompany (CUI check). */
export async function saveBrandProfile(db: Db, userId: string, input: BrandProfileInput): Promise<Result> {
  let website = input.website.trim();
  const industry = input.industry.trim();
  const teamSize = input.teamSize.trim();
  const billingEmail = input.billingEmail.trim();
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website) {
    try {
      const u = new URL(website);
      if (!u.hostname.includes(".") || website.length > 200) throw new Error("bad");
    } catch {
      return { ok: false, error: "That website address does not look right." };
    }
  }
  if (industry && !INDUSTRY_CODES.has(industry)) return { ok: false, error: "Choose an industry from the list." };
  if (teamSize && !(TEAM_SIZES as readonly string[]).includes(teamSize)) return { ok: false, error: "Choose a team size from the list." };
  if (input.intendedGenerators.some((g) => !GENERATOR_CODES.has(g))) return { ok: false, error: "Choose tools from the list." };
  if (billingEmail && (billingEmail.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail))) return { ok: false, error: "Enter a valid billing email." };
  const { workspace, member } = await loadBrand(db, userId);
  if (member.role !== "owner") return { ok: false, error: "Only the workspace owner can change workspace details." };
  await db.transaction(async (tx) => {
    await tx.update(brandWorkspace).set({
      website: website || null, industry: industry || null, teamSize: teamSize || null,
      intendedGenerators: [...new Set(input.intendedGenerators)].join(",") || null, billingEmail: billingEmail || null, updatedAt: new Date(),
    }).where(eq(brandWorkspace.id, workspace.id));
    await tx.insert(auditLog).values(audit(userId, "brand.profile_updated", workspace.id));
  });
  return { ok: true };
}

/** Members of the caller's own workspace, for the profile page. */
export async function listWorkspaceMembers(db: Db, workspaceId: string) {
  return db.select().from(brandMember).where(eq(brandMember.workspaceId, workspaceId)).orderBy(brandMember.createdAt);
}

export async function runRepresentativeVerification(db: Db, userId: string, simulated: boolean, representativeName: string): Promise<Result> {
  if (!simulated) return { ok: false, error: "No verification provider is configured." };
  const name = representativeName.trim();
  if (name.length < 2) return { ok: false, error: "Enter the representative's name." };
  const { workspace, member, state } = await loadBrand(db, userId);
  if (member.role !== "owner") return { ok: false, error: "Only the workspace owner can start verification." };
  if (state.steps.find((s) => s.id === "workspace")?.status !== "done") return { ok: false, error: "Finish the company details first." };
  await db.update(brandWorkspace).set({ representativeName: name }).where(eq(brandWorkspace.id, workspace.id));
  await recordVerification(userId, workspace.id, "brand_representative", "brand.representative_verified");
  return { ok: true };
}

/** Until invites exist, the owner can only assign themselves as reviewer. */
export async function assignSelfAsReviewer(db: Db, userId: string): Promise<Result> {
  const { workspace, member, state } = await loadBrand(db, userId);
  if (member.role !== "owner") return { ok: false, error: "Only the workspace owner can assign a reviewer." };
  if (state.steps.find((s) => s.id === "representative")?.status !== "done") return { ok: false, error: "Verify a representative first." };
  await db.transaction(async (tx) => {
    await tx.update(brandWorkspace).set({ reviewerMemberId: member.id, updatedAt: new Date() }).where(eq(brandWorkspace.id, workspace.id));
    await tx.insert(auditLog).values(audit(userId, "brand.reviewer_assigned", workspace.id, member.id));
  });
  return { ok: true };
}
