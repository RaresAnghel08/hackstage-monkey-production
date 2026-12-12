import { describe, expect, it } from "vitest";
import { CREATORS, LICENSES, MATERIALS } from "../../content/accounts";
import {
  continentOf,
  parsePriceMinor,
  suggestContentTypes,
  suggestNiches,
  validateAboutYou,
  validateNiches,
} from "./creator-profile";
import { isValidCui, normalizeCui } from "./cui";
import { canStartNewMaterial, licenseState, matchesFilter, statusLabel } from "./license";
import { searchFaces, tokenize } from "./search";

const NOW = new Date("2026-12-12T12:00:00Z");

describe("creator onboarding", () => {
  it("derives the continent from the country", () => {
    expect(continentOf("RO")).toBe("Europe");
    expect(continentOf("BR")).toBe("South America");
    expect(continentOf("XX")).toBeUndefined();
  });

  it("accepts a complete adult profile", () => {
    expect(validateAboutYou({ birthYear: "1999", sex: "female", country: "RO" }, NOW)).toEqual({});
  });

  it("blocks anyone under 18 (I-8)", () => {
    const errors = validateAboutYou({ birthYear: "2010", sex: "male", country: "RO" }, NOW);
    expect(errors.birthYear).toMatch(/18 or older/);
  });

  it("asks for a four-digit year, a sex and a listed country", () => {
    const errors = validateAboutYou({ birthYear: "99", sex: "", country: "" }, NOW);
    expect(Object.keys(errors).sort()).toEqual(["birthYear", "country", "sex"]);
  });

  it("prefills content types and niches from connected platforms", () => {
    expect(suggestContentTypes(["instagram", "tiktok"])).toEqual(["short_video", "photos", "live"]);
    expect(suggestNiches(["instagram"])).toEqual(["Fashion", "Beauty"]);
    expect(suggestNiches([])).toEqual([]);
  });

  it("needs at least three niches", () => {
    expect(validateNiches(["Fashion", "Beauty"])).toMatch(/at least 3/);
    expect(validateNiches(["Fashion", "Beauty", "Music"])).toBeUndefined();
  });

  it("stores prices in minor units and rejects tiny or malformed values", () => {
    expect(parsePriceMinor("150")).toBe(15000);
    expect(parsePriceMinor("5")).toBeUndefined();
    expect(parsePriceMinor("12.5")).toBeUndefined();
  });
});

describe("company CUI", () => {
  it("normalizes the RO prefix and spaces", () => {
    expect(normalizeCui(" ro 12345674 ")).toBe("12345674");
    expect(normalizeCui("RO12A")).toBeUndefined();
  });

  it("checks the control digit", () => {
    // 001234567 · 753217532 = 95; 950 mod 11 = 4.
    expect(isValidCui("RO 12345674")).toBe(true);
    expect(isValidCui("12345678")).toBe(false);
  });
});

describe("license state", () => {
  const base = { startsAt: "2026-12-01T00:00:00Z", endsAt: "2027-03-01T00:00:00Z" };

  it("is active well before the end", () => {
    expect(licenseState(base, NOW)).toEqual({ status: "active", daysLeft: 79 });
  });

  it("is expiring inside 30 days and says how many are left", () => {
    const state = licenseState({ ...base, endsAt: "2026-12-17T00:00:00Z" }, NOW);
    expect(state.status).toBe("expiring");
    expect(statusLabel(state)).toBe("Ends in 5 days");
  });

  it("is withdrawn as soon as the creator withdraws, whatever the end date", () => {
    const state = licenseState({ ...base, withdrawnAt: "2026-12-12T09:00:00Z" }, NOW);
    expect(state.status).toBe("withdrawn");
    expect(canStartNewMaterial(state, 0, 10)).toBe(false);
  });

  it("is expired after the end", () => {
    expect(licenseState({ ...base, endsAt: "2026-12-01T00:00:00Z" }, NOW).status).toBe("expired");
  });

  it("blocks new material when the allowance is used up", () => {
    expect(canStartNewMaterial(licenseState(base, NOW), 10, 10)).toBe(false);
    expect(canStartNewMaterial(licenseState(base, NOW), 9, 10)).toBe(true);
  });

  it("filters ended licenses together", () => {
    expect(matchesFilter({ status: "withdrawn", daysLeft: 0 }, "ended")).toBe(true);
    expect(matchesFilter({ status: "expiring", daysLeft: 3 }, "active")).toBe(false);
  });
});

describe("brand search", () => {
  it("maps everyday words to descriptors", () => {
    expect(tokenize("Woman, 25-30 years, sporty smile")).toEqual(["female", "25-30", "sport", "smile"]);
  });

  it("never shows withdrawn listings", () => {
    const ids = searchFaces(CREATORS, { query: "" }).map((h) => h.face.id);
    expect(ids).not.toContain("crt_06radu");
  });

  it("hides creators who exclude the brand's category", () => {
    const ids = searchFaces(CREATORS, { query: "", brandCategory: "alcohol" }).map((h) => h.face.id);
    expect(ids).not.toContain("crt_01ana");
    expect(ids).toContain("crt_08tudor");
  });

  it("keeps only the age range asked for and reports what matched", () => {
    const hits = searchFaces(CREATORS, { query: "woman 25-30 sport" });
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      expect(hit.face.age).toBeGreaterThanOrEqual(25);
      expect(hit.face.age).toBeLessThanOrEqual(30);
    }
    expect(hits[0]?.matched).toContain("sport");
  });
});

describe("seed data", () => {
  it("only gives certificates to approved materials (I-6)", () => {
    for (const m of MATERIALS) expect(Boolean(m.certificateId)).toBe(m.state === "approved");
  });

  it("links every license to a known creator", () => {
    for (const l of LICENSES) expect(CREATORS.some((cr) => cr.id === l.creatorId)).toBe(true);
  });
});
