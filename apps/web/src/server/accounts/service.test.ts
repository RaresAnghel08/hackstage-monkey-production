import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, withIdentityPrivate } from "../db/client";
import { identityCheck } from "../db/schema";
import { createTestUser, deleteTestUser, ownerSql } from "../test-support";
import {
  assignSelfAsReviewer, grantCreatorConsent, loadBrand, loadCreator, runCreatorVerification,
  runRepresentativeVerification, saveBrandCompany, saveBrandProfile, saveCreatorAbout, saveCreatorProfile,
} from "./service";

const h = { db: getDb() };
const made: string[] = [];
afterAll(async () => {
  await Promise.all(made.map(deleteTestUser));
  await ownerSql().end();
});

/** web_app can only insert into audit.log, so tests read it through the owner connection. */
async function auditEventsFor(actor: string): Promise<string[]> {
  const rows = await ownerSql()`select event from audit.log where actor_user_id = ${actor}`;
  return rows.map((r) => String(r.event));
}

/** Real Supabase user; the sign-up trigger creates the account row. Returns a stable local id. */
async function makeUser(accountType: "creator" | "brand") {
  const u = await createTestUser(accountType);
  made.push(u.id);
  return u.id;
}

describe("creator flow", () => {
  it("walks every step in order, with audit rows and a private verification record", async () => {
    const c1 = await makeUser("creator");
    expect((await loadCreator(h.db, c1, true)).state.next).toBe("about");

    expect(await saveCreatorAbout(h.db, c1, { displayName: "Fictional Fiona", city: "Cluj-Napoca", adult: false })).toMatchObject({ ok: false });
    expect(await grantCreatorConsent(h.db, c1, { ownsLikeness: true, permissionToSubmit: true })).toMatchObject({ ok: false });
    expect(await runCreatorVerification(h.db, c1, true)).toMatchObject({ ok: false });

    expect(await saveCreatorAbout(h.db, c1, { displayName: "Fictional Fiona", city: "Cluj-Napoca", adult: true })).toEqual({ ok: true });
    expect(await grantCreatorConsent(h.db, c1, { ownsLikeness: true, permissionToSubmit: false })).toMatchObject({ ok: false });
    expect(await grantCreatorConsent(h.db, c1, { ownsLikeness: true, permissionToSubmit: true })).toEqual({ ok: true });
    expect(await runCreatorVerification(h.db, c1, false)).toMatchObject({ ok: false });
    expect(await runCreatorVerification(h.db, c1, true)).toEqual({ ok: true });

    const s = await loadCreator(h.db, c1, true);
    expect(s.state.complete).toBe(true);
    expect(s.profile.listingStatus).toBe("none");

    const events = await auditEventsFor(c1);
    expect(events).toEqual(expect.arrayContaining(["creator.adult_confirmed", "creator.consent_granted", "creator.verification_passed"]));

    const checks = await withIdentityPrivate((tx) => tx.select().from(identityCheck).where(eq(identityCheck.subjectId, s.profile.id)));
    expect(checks).toHaveLength(1);
    expect(checks[0]?.simulated).toBe(true);
  });

  it("keeps publish locked until the email is verified", async () => {
    const c2 = await makeUser("creator");
    const s = (await loadCreator(h.db, c2)).state;
    expect(s.next).toBe("email");
    expect(s.milestones.publish).toBe(false);
  });

  it("saves profile extras without touching the adult confirmation, and audits it", async () => {
    const c3 = await makeUser("creator");
    const base = { displayName: "", city: "", countryCode: "", bio: "", languages: [] as string[], socialHandle: "" };
    expect(await saveCreatorProfile(h.db, c3, { ...base, bio: "x".repeat(281) })).toMatchObject({ ok: false });
    expect(await saveCreatorProfile(h.db, c3, { ...base, languages: ["xx"] })).toMatchObject({ ok: false });
    expect(await saveCreatorProfile(h.db, c3, { ...base, socialHandle: "not a handle!" })).toMatchObject({ ok: false });
    expect(await saveCreatorProfile(h.db, c3, { ...base, countryCode: "ZZ" })).toMatchObject({ ok: false });

    expect(await saveCreatorAbout(h.db, c3, { displayName: "Fictional Fay", city: "Iasi", adult: true })).toEqual({ ok: true });
    const before = (await loadCreator(h.db, c3, true)).profile.adultConfirmedAt;
    expect(await saveCreatorProfile(h.db, c3, { ...base, displayName: "", city: "Iasi" })).toMatchObject({ ok: false });
    expect(await saveCreatorProfile(h.db, c3, {
      displayName: "Fay F.", city: "Iasi", countryCode: "ro", bio: "Calm on camera.", languages: ["ro", "en", "ro"], socialHandle: "@fictional.fay",
    })).toEqual({ ok: true });

    const s = await loadCreator(h.db, c3, true);
    expect(s.profile).toMatchObject({ displayName: "Fay F.", countryCode: "RO", languages: "ro,en", socialHandle: "fictional.fay" });
    expect(s.profile.adultConfirmedAt).toEqual(before);
    expect(s.state.steps.find((x) => x.id === "profile")?.status).toBe("done");
    expect(await auditEventsFor(c3)).toContain("creator.profile_updated");
  });
});

describe("brand flow", () => {
  let b1 = "";
  beforeAll(async () => { b1 = await makeUser("brand"); });

  it("creates a workspace with an owner and blocks bad CUIs", async () => {
    const b = await loadBrand(h.db, b1, true);
    expect(b.member.role).toBe("owner");
    expect(b.state.next).toBe("workspace");
    expect(b.state.milestones.search).toBe(true);
    expect(await saveBrandCompany(h.db, b1, { name: "Fictional Co", cui: "18547291", endClient: "Fictional Client" })).toMatchObject({ ok: false });
  });

  it("requires a verified representative before a reviewer can be assigned", async () => {
    expect(await assignSelfAsReviewer(h.db, b1)).toMatchObject({ ok: false });
    expect(await runRepresentativeVerification(h.db, b1, true, "Fictional Rep")).toMatchObject({ ok: false });

    expect(await saveBrandCompany(h.db, b1, { name: "Fictional Co", cui: "RO18547290", endClient: "Fictional Client" })).toEqual({ ok: true });
    expect(await runRepresentativeVerification(h.db, b1, true, "Fictional Rep")).toEqual({ ok: true });
    expect(await assignSelfAsReviewer(h.db, b1)).toEqual({ ok: true });

    const b = await loadBrand(h.db, b1, true);
    expect(b.state.complete).toBe(true);
    expect(b.workspace.cui).toBe("18547290");
    const events = await auditEventsFor(b1);
    expect(events).toEqual(expect.arrayContaining(["brand.company_saved", "brand.representative_verified", "brand.reviewer_assigned"]));
  });

  it("saves optional workspace extras for the owner only", async () => {
    const base = { website: "", industry: "", teamSize: "", intendedGenerators: [] as string[], billingEmail: "" };
    expect(await saveBrandProfile(h.db, b1, { ...base, website: "not a site" })).toMatchObject({ ok: false });
    expect(await saveBrandProfile(h.db, b1, { ...base, industry: "weapons" })).toMatchObject({ ok: false });
    expect(await saveBrandProfile(h.db, b1, { ...base, billingEmail: "nope" })).toMatchObject({ ok: false });
    expect(await saveBrandProfile(h.db, b1, {
      website: "fictional.example", industry: "beauty", teamSize: "2-10", intendedGenerators: ["higgsfield", "runway"], billingEmail: "billing@example.test",
    })).toEqual({ ok: true });
    const b = await loadBrand(h.db, b1, true);
    expect(b.workspace).toMatchObject({ website: "https://fictional.example", industry: "beauty", teamSize: "2-10", intendedGenerators: "higgsfield,runway" });
    expect(b.state.steps.find((x) => x.id === "profile")?.status).toBe("done");
    expect(await auditEventsFor(b1)).toContain("brand.profile_updated");
  });
});
