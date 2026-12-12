import { describe, expect, it } from "vitest";
import { isValidCui, normalizeCui } from "./cui";
import { brandOnboarding, CONSENT_VERSION, creatorOnboarding, type BrandData, type CreatorData } from "./onboarding";

const creator = (o: Partial<CreatorData> = {}): CreatorData => ({
  emailVerified: false, displayName: null, city: null, adultConfirmed: false, consent: null, verificationStatus: "not_started", ...o,
});
const brand = (o: Partial<BrandData> = {}): BrandData => ({
  emailVerified: false, workspace: null, representativeStatus: "not_started", reviewerAssigned: false, ...o,
});

describe("cui", () => {
  it("accepts a valid CUI with or without RO prefix and spaces", () => {
    expect(isValidCui("18547290")).toBe(true);
    expect(isValidCui("RO 18547290")).toBe(true);
  });
  it("rejects a wrong check digit and non-digits", () => {
    expect(isValidCui("18547291")).toBe(false);
    expect(isValidCui("abc")).toBe(false);
    expect(normalizeCui("")).toBeUndefined();
  });
});

describe("creator onboarding", () => {
  const consent = { version: CONSENT_VERSION, ownsLikeness: true, permissionToSubmit: true };
  const full = creator({
    emailVerified: true, displayName: "Fictional Fiona", city: "Cluj-Napoca", adultConfirmed: true, consent, verificationStatus: "passed",
  });
  const status = (s: ReturnType<typeof creatorOnboarding>, id: string) => s.steps.find((x) => x.id === id)?.status;

  it("needs only two steps to start: email and one 'confirm it's you' step", () => {
    const s = creatorOnboarding(creator({ emailVerified: true }));
    expect(s.next).toBe("consent");
    expect(s.milestones).toEqual({ capture: false, publish: false });
    expect(s.progress).toMatchObject({ done: 1, total: 2 });
    expect(s.steps.find((x) => x.id === "consent")?.blockedBy).toEqual([]);
  });
  it("unlocks capture with the adult confirmation and consent alone, without name, city or verification", () => {
    const s = creatorOnboarding(creator({ adultConfirmed: true, consent }));
    expect(s.milestones.capture).toBe(true);
    expect(s.milestones.publish).toBe(false);
    expect(s.complete).toBe(false); // email not confirmed yet
    expect(creatorOnboarding(creator({ emailVerified: true, adultConfirmed: true, consent })).complete).toBe(true);
  });
  it("never unlocks capture without the adult confirmation or the consent (I-8)", () => {
    expect(creatorOnboarding({ ...full, adultConfirmed: false }).milestones.capture).toBe(false);
    expect(creatorOnboarding({ ...full, consent: null }).milestones.capture).toBe(false);
  });
  it("puts name, city and verification in the publish stage", () => {
    const s = creatorOnboarding(creator({ emailVerified: true, adultConfirmed: true, consent }));
    expect(s.steps.filter((x) => x.stage === "publish").map((x) => x.id)).toEqual(["about", "verification"]);
    expect(s.next).toBe("about");
    expect(status(s, "verification")).toBe("todo");
  });
  it("needs name, city, email and verification to publish", () => {
    expect(creatorOnboarding(full).milestones.publish).toBe(true);
    expect(creatorOnboarding({ ...full, emailVerified: false }).milestones.publish).toBe(false);
    expect(creatorOnboarding({ ...full, city: null }).milestones.publish).toBe(false);
    expect(creatorOnboarding({ ...full, verificationStatus: "pending" }).milestones.publish).toBe(false);
  });
  it("counts only start steps as progress; publish steps and extras never hold anyone back", () => {
    const s = creatorOnboarding(full);
    expect(s.complete).toBe(true);
    expect(s.next).toBeNull();
    expect(s.progress).toEqual({ done: 2, total: 2, optionalDone: 0, optionalTotal: 1 });
    expect(status(s, "payout")).toBe("later");
    expect(creatorOnboarding({ ...full, languages: "ro" }).progress.optionalDone).toBe(1);
  });
  it("rejects consent given for an older text version or with a missing box", () => {
    expect(creatorOnboarding({ ...full, consent: { version: "old", ownsLikeness: true, permissionToSubmit: true } }).next).toBe("consent");
    expect(creatorOnboarding({ ...full, consent: { ...consent, permissionToSubmit: false } }).next).toBe("consent");
  });
  it("explains a failed verification and offers it again", () => {
    const s = creatorOnboarding({ ...full, verificationStatus: "failed" });
    expect(s.next).toBe("verification");
    expect(s.steps.find((x) => x.id === "verification")?.blocker).toMatch(/try again/i);
  });
});

describe("brand onboarding", () => {
  const full = brand({
    emailVerified: true, workspace: { name: "Fictional Co", cui: "18547290", endClient: "Fictional Client" },
    representativeStatus: "passed", reviewerAssigned: true,
  });
  it("lets a new workspace browse before anything else", () => {
    const s = brandOnboarding(brand({ emailVerified: true }));
    expect(s.milestones).toEqual({ search: true, request: false, commercial: false });
    expect(s.next).toBe("workspace");
  });
  it("allows requests after company details but blocks commercial use until a representative is verified", () => {
    const s = brandOnboarding({ ...full, representativeStatus: "pending", reviewerAssigned: false });
    expect(s.milestones.request).toBe(true);
    expect(s.milestones.commercial).toBe(false);
    expect(s.next).toBe("representative");
    expect(s.steps.find((x) => x.id === "reviewer")?.status).toBe("blocked");
  });
  it("completes when every required step is done", () => {
    expect(brandOnboarding(full).complete).toBe(true);
    expect(brandOnboarding(full).milestones.commercial).toBe(true);
  });
  it("needs company name, CUI and end client", () => {
    expect(brandOnboarding({ ...full, workspace: { name: "Co", cui: null, endClient: "X" } }).next).toBe("workspace");
  });
});
