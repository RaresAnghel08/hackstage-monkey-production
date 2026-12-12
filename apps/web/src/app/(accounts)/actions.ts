"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { flags } from "@/lib/flags";
import { safeNext } from "@/lib/safe-next";
import { requireAccount } from "@/server/accounts/session";
import {
  assignSelfAsReviewer, grantCreatorConsent, loadCreator, runCreatorVerification, runRepresentativeVerification,
  saveBrandCompany, saveBrandProfile, saveCreatorAbout, saveCreatorProfile, type Result,
} from "@/server/accounts/service";

export type FormState = { error: string } | { saved: true } | null;

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const all = (f: FormData, k: string) => f.getAll(k).map(String);

/**
 * After an onboarding step: back to where the person was going (for example capture), otherwise
 * to the onboarding page, which shows the next open step or sends them home when none is left.
 */
async function finishStep(r: Result, home: "/creator" | "/business", f: FormData): Promise<FormState> {
  if (!r.ok) return { error: r.error };
  revalidatePath(home, "layout");
  const next = safeNext(str(f, "next"));
  redirect(next ?? `${home}/onboarding`);
}

/** Profile forms stay on the page and show a saved note. */
async function finishProfile(r: Result, path: string): Promise<FormState> {
  if (!r.ok) return { error: r.error };
  revalidatePath(path);
  return { saved: true };
}

export async function creatorAboutAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("creator");
  return finishStep(await saveCreatorAbout(db, user.id, { displayName: str(f, "displayName"), city: str(f, "city"), adult: f.get("adult") === "on" }), "/creator", f);
}

export async function creatorConsentAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("creator");
  return finishStep(await grantCreatorConsent(db, user.id, { ownsLikeness: f.get("owns") === "on", permissionToSubmit: f.get("permission") === "on" }), "/creator", f);
}

export async function creatorVerifyAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("creator");
  return finishStep(await runCreatorVerification(db, user.id, flags.simulatedVerification), "/creator", f);
}

export async function creatorProfileAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("creator");
  return finishProfile(await saveCreatorProfile(db, user.id, {
    displayName: str(f, "displayName"), city: str(f, "city"), countryCode: str(f, "countryCode"),
    bio: str(f, "bio"), languages: all(f, "languages"), socialHandle: str(f, "socialHandle"),
  }), "/creator/profile");
}

/** The onboarding version of the profile step moves on like any other step. */
export async function creatorProfileStepAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("creator");
  const { profile } = await loadCreator(db, user.id, user.emailVerified);
  return finishStep(await saveCreatorProfile(db, user.id, {
    displayName: profile.displayName ?? "", city: profile.city ?? "", countryCode: profile.countryCode ?? "",
    bio: str(f, "bio"), languages: all(f, "languages"), socialHandle: profile.socialHandle ?? "",
  }), "/creator", f);
}

export async function brandCompanyAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("brand");
  return finishStep(await saveBrandCompany(db, user.id, { name: str(f, "name"), cui: str(f, "cui"), endClient: str(f, "endClient") }), "/business", f);
}

export async function brandCompanyProfileAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("brand");
  return finishProfile(await saveBrandCompany(db, user.id, { name: str(f, "name"), cui: str(f, "cui"), endClient: str(f, "endClient") }), "/business/profile");
}

export async function brandVerifyAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("brand");
  return finishStep(await runRepresentativeVerification(db, user.id, flags.simulatedVerification, str(f, "representative")), "/business", f);
}

export async function brandReviewerAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("brand");
  return finishStep(await assignSelfAsReviewer(db, user.id), "/business", f);
}

function brandProfileInput(f: FormData) {
  return {
    website: str(f, "website"), industry: str(f, "industry"), teamSize: str(f, "teamSize"),
    intendedGenerators: all(f, "generators"), billingEmail: str(f, "billingEmail"),
  };
}

export async function brandProfileAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("brand");
  return finishProfile(await saveBrandProfile(db, user.id, brandProfileInput(f)), "/business/profile");
}

export async function brandProfileStepAction(_: FormState, f: FormData): Promise<FormState> {
  const { user, db } = await requireAccount("brand");
  return finishStep(await saveBrandProfile(db, user.id, brandProfileInput(f)), "/business", f);
}
