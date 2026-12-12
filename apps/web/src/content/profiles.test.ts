import { describe, expect, it } from "vitest";
import { MARKETPLACE_PROFILES, formatCount, formatPrice, searchProfiles, totalFollowers } from "./profiles";

describe("marketplace profiles", () => {
  it("has one fictional profile per AI-generated portrait", () => {
    const ids = new Set(MARKETPLACE_PROFILES.map((profile) => profile.face.id));
    expect(ids.size).toBe(MARKETPLACE_PROFILES.length);
    for (const profile of MARKETPLACE_PROFILES) {
      expect(profile.face.alt).toMatch(/^AI-generated portrait of a fictional /);
    }
  });

  it("keeps every age adult (I-8) and inside the decade the portrait describes", () => {
    for (const profile of MARKETPLACE_PROFILES) {
      expect(profile.age).toBeGreaterThanOrEqual(18);
      const decade = /in their (\d0)s/.exec(profile.face.alt)?.[1];
      expect(decade, profile.face.id).toBeDefined();
      expect(Math.floor(profile.age / 10) * 10, profile.face.id).toBe(Number(decade));
    }
  });

  it("stores sample prices as positive integer minor units", () => {
    for (const profile of MARKETPLACE_PROFILES) {
      expect(Number.isInteger(profile.terms.priceFromMinor)).toBe(true);
      expect(profile.terms.priceFromMinor).toBeGreaterThan(0);
    }
    expect(formatPrice(12000, "EUR")).toBe("€120");
  });

  it("sums and formats follower counts", () => {
    expect(totalFollowers({ instagram: 1000, tiktok: 2500, youtube: 0 })).toBe(3500);
    expect(formatCount(3500)).toBe("3.5K");
    expect(formatCount(120400)).toBe("120.4K");
  });
});

describe("searchProfiles", () => {
  it("returns everything for an empty or stop-word-only query", () => {
    expect(searchProfiles(MARKETPLACE_PROFILES, "")).toHaveLength(MARKETPLACE_PROFILES.length);
    expect(searchProfiles(MARKETPLACE_PROFILES, "a face with the")).toHaveLength(MARKETPLACE_PROFILES.length);
  });

  it("does not match 'man' inside 'woman'", () => {
    const results = searchProfiles(MARKETPLACE_PROFILES, "man");
    expect(results.length).toBeGreaterThan(0);
    for (const profile of results) {
      expect(profile.face.alt).toMatch(/fictional man /);
    }
  });

  it("keeps only the profiles that match the most terms", () => {
    const results = searchProfiles(MARKETPLACE_PROFILES, "woman 20s curly hair broad smile");
    expect(results.length).toBeGreaterThan(0);
    for (const profile of results) {
      expect(profile.face.alt).toMatch(/woman in their 20s with curly hair and a broad smile/);
    }
  });

  it("still returns partial matches when no face matches every term", () => {
    const results = searchProfiles(MARKETPLACE_PROFILES, "woman 20s curly freckles");
    expect(results.length).toBeGreaterThan(0);
    for (const profile of results) {
      expect(profile.face.alt).toMatch(/woman in their 20s with curly hair/);
    }
  });

  it("matches word prefixes of four letters or more, and accents loosely", () => {
    expect(searchProfiles(MARKETPLACE_PROFILES, "smil").length).toBeGreaterThan(0);
    expect(searchProfiles(MARKETPLACE_PROFILES, "România").map((p) => p.country)).toContain("Romania");
  });

  it("returns nothing when no term matches", () => {
    expect(searchProfiles(MARKETPLACE_PROFILES, "zzzz")).toHaveLength(0);
  });
});
