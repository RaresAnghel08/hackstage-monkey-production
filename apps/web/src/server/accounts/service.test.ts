import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, withIdentityPrivate } from "../db/client";
import { identityCheck } from "../db/schema";
import { createTestUser, deleteTestUser, ownerSql } from "../test-support";
import {
  assignSelfAsReviewer, confirmReadyToCapture, loadBrand, loadCreator, runCreatorVerification, recordLocalModel,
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
  it("reaches capture with one step, then publishes after name, city and verification", async () => {
    const c1 = await makeUser("creator");
    expect((await loadCreator(h.db, c1, true)).state.next).toBe("consent");
    expect(await runCreatorVerification(h.db, c1, true)).toMatchObject({ ok: false });
    expect(await recordLocalModel(h.db, c1, true)).toMatchObject({ ok: false });

    const ready = { adult: true, ownsLikeness: true, permissionToSubmit: true };
    expect(await confirmReadyToCapture(h.db, c1, { ...ready, adult: false })).toMatchObject({ ok: false });
    expect(await confirmReadyToCapture(h.db, c1, { ...ready, permissionToSubmit: false })).toMatchObject({ ok: false });
    expect(await confirmReadyToCapture(h.db, c1, ready)).toEqual({ ok: true });
    expect(await confirmReadyToCapture(h.db, c1, ready)).toEqual({ ok: true }); // idempotent

    let s = await loadCreator(h.db, c1, true);
    expect(s.state.milestones.capture).toBe(true);
    expect(s.state.complete).toBe(true);
    expect(s.profile.displayName).toBeNull();


    expect(await recordLocalModel(h.db, c1, true)).toEqual({ ok: true });

    expect(await saveCreatorAbout(h.db, c1, { displayName: "F", city: "Cluj-Napoca" })).toMatchObject({ ok: false });
    expect(await saveCreatorAbout(h.db, c1, { displayName: "Fictional Fiona", city: "Cluj-Napoca" })).toEqual({ ok: true });
    expect(await runCreatorVerification(h.db, c1, false)).toMatchObject({ ok: false });
    expect(await runCreatorVerification(h.db, c1, true)).toEqual({ ok: true });

    s = await loadCreator(h.db, c1, true);
    expect(s.state.milestones.publish).toBe(true);
    expect(s.profile).toMatchObject({ modelStatus: "ready", listingStatus: "none" });
    expect(s.profile.modelReadyAt).not.toBeNull();

    const events = await auditEventsFor(c1);
    expect(events.filter((e) => e === "creator.adult_confirmed")).toHaveLength(1);
    expect(events.filter((e) => e === "creator.consent_granted")).toHaveLength(1);
    expect(events).toEqual(expect.arrayContaining(["creator.model_generated", "creator.verification_passed"]));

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
    const base = { displayName: "", city: "", countryCode: "", languages: [] as string[], socialLinks: [] as string[] };
    expect(await saveCreatorProfile(h.db, c3, { ...base, languages: ["xx"] })).toMatchObject({ ok: false });
    expect(await saveCreatorProfile(h.db, c3, { ...base, socialLinks: ["not a link"] })).toMatchObject({ ok: false });
    expect(await saveCreatorProfile(h.db, c3, { ...base, countryCode: "ZZ" })).toMatchObject({ ok: false });

    expect(await confirmReadyToCapture(h.db, c3, { adult: true, ownsLikeness: true, permissionToSubmit: true })).toEqual({ ok: true });
    expect(await saveCreatorAbout(h.db, c3, { displayName: "Fictional Fay", city: "Iasi" })).toEqual({ ok: true });
    const before = (await loadCreator(h.db, c3, true)).profile.adultConfirmedAt;
    expect(await saveCreatorProfile(h.db, c3, { ...base, displayName: "", city: "Iasi" })).toMatchObject({ ok: false });
    expect(await saveCreatorProfile(h.db, c3, {
      displayName: "Fay F.", city: "Iasi", countryCode: "ro", languages: ["ro", "en", "ro"], socialLinks: ["instagram.com/fictional.fay", "https://www.tiktok.com/@fictional.fay"],
    })).toEqual({ ok: true });

    const s = await loadCreator(h.db, c3, true);
    expect(s.profile).toMatchObject({ displayName: "Fay F.", countryCode: "RO", languages: "ro,en" });
    expect(s.profile.socialLinks.map((l) => l.platform)).toEqual(["instagram", "tiktok"]);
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
