// Fictional marketplace profiles for the AI-generated portraits in faces.ts.
// Names, ages, countries and follower counts are invented. No real person is described here
// (architecture.md, rule 5). Follower counts are display only and never affect search order
// (soul.md, "Two onboarding flows").

import { LANDING_FACES, type LandingFace } from "./faces";

export interface Followers {
  readonly instagram: number;
  readonly tiktok: number;
  readonly youtube: number;
}

export interface LicenseTerms {
  /** Starting price in integer minor units (architecture.md, section 12). */
  readonly priceFromMinor: number;
  readonly currency: "EUR";
  readonly channels: readonly string[];
  readonly territory: string;
  readonly term: string;
}

export interface MarketplaceProfile {
  readonly face: LandingFace;
  readonly firstName: string;
  readonly lastName: string;
  readonly age: number;
  readonly country: string;
  readonly followers: Followers;
  readonly terms: LicenseTerms;
}

type ProfileFields = Omit<MarketplaceProfile, "face" | "terms">;

// Sample terms, dealt out in a fixed order so every build shows the same catalog.
const PRICES_EUR = [120, 150, 90, 180, 140, 160, 110, 130, 100, 170, 95, 125] as const;
const CHANNEL_SETS = [
  ["Paid social", "Web"],
  ["Paid social", "Video ads"],
  ["Paid social", "UGC"],
  ["Video ads", "Web"],
] as const;
const TERRITORIES = ["EU", "EU + UK", "Worldwide", "Romania", "EU"] as const;
const TERMS = ["6 months", "12 months", "3 months"] as const;

function sampleTerms(index: number): LicenseTerms {
  return {
    priceFromMinor: PRICES_EUR[index % PRICES_EUR.length]! * 100,
    currency: "EUR",
    channels: CHANNEL_SETS[index % CHANNEL_SETS.length]!,
    territory: TERRITORIES[index % TERRITORIES.length]!,
    term: TERMS[index % TERMS.length]!,
  };
}

// One entry per face, in the same order as LANDING_FACES. Ages sit inside the decade named in each alt text.
const FIELDS: readonly ProfileFields[] = [
  { firstName: "Tomas", lastName: "Varga", age: 44, country: "Hungary", followers: { instagram: 12400, tiktok: 3100, youtube: 800 } },
  { firstName: "Henrik", lastName: "Dalberg", age: 53, country: "Sweden", followers: { instagram: 8200, tiktok: 0, youtube: 2300 } },
  { firstName: "Marco", lastName: "Bellandi", age: 46, country: "Italy", followers: { instagram: 31800, tiktok: 12500, youtube: 4100 } },
  { firstName: "Julien", lastName: "Moreau", age: 41, country: "France", followers: { instagram: 15600, tiktok: 6400, youtube: 0 } },
  { firstName: "Renata", lastName: "Kowal", age: 47, country: "Poland", followers: { instagram: 22100, tiktok: 9800, youtube: 1200 } },
  { firstName: "Amara", lastName: "Osei", age: 24, country: "Ghana", followers: { instagram: 54300, tiktok: 88200, youtube: 6100 } },
  { firstName: "Ingrid", lastName: "Halvorsen", age: 56, country: "Norway", followers: { instagram: 6900, tiktok: 0, youtube: 900 } },
  { firstName: "Margot", lastName: "Lindqvist", age: 63, country: "Finland", followers: { instagram: 4200, tiktok: 1100, youtube: 0 } },
  { firstName: "Walter", lastName: "Brandt", age: 61, country: "Germany", followers: { instagram: 3800, tiktok: 0, youtube: 5400 } },
  { firstName: "Lucia", lastName: "Ferreira", age: 27, country: "Portugal", followers: { instagram: 41200, tiktok: 63900, youtube: 2800 } },
  { firstName: "Elena", lastName: "Petrescu", age: 52, country: "Romania", followers: { instagram: 18700, tiktok: 4300, youtube: 0 } },
  { firstName: "Diego", lastName: "Alvarado", age: 34, country: "Mexico", followers: { instagram: 72500, tiktok: 120400, youtube: 15800 } },
  { firstName: "Rosa", lastName: "Mendes", age: 55, country: "Brazil", followers: { instagram: 26300, tiktok: 7700, youtube: 1900 } },
  { firstName: "Yuna", lastName: "Shirai", age: 23, country: "Japan", followers: { instagram: 93100, tiktok: 151000, youtube: 22600 } },
  { firstName: "Nia", lastName: "Mwangi", age: 26, country: "Kenya", followers: { instagram: 38400, tiktok: 57200, youtube: 3300 } },
  { firstName: "Clara", lastName: "Vidal", age: 25, country: "Spain", followers: { instagram: 29800, tiktok: 44100, youtube: 0 } },
  { firstName: "Pieter", lastName: "Jansen", age: 51, country: "Netherlands", followers: { instagram: 9100, tiktok: 2200, youtube: 3700 } },
  { firstName: "Agnes", lastName: "Novak", age: 57, country: "Czechia", followers: { instagram: 5600, tiktok: 0, youtube: 600 } },
  { firstName: "Colm", lastName: "Brennan", age: 54, country: "Ireland", followers: { instagram: 11300, tiktok: 1800, youtube: 2100 } },
  { firstName: "Kofi", lastName: "Asante", age: 28, country: "Ghana", followers: { instagram: 47600, tiktok: 81300, youtube: 9200 } },
  { firstName: "Rafael", lastName: "Quintero", age: 58, country: "Colombia", followers: { instagram: 19400, tiktok: 5100, youtube: 1300 } },
  { firstName: "Luka", lastName: "Horvat", age: 22, country: "Croatia", followers: { instagram: 35200, tiktok: 66800, youtube: 4400 } },
  { firstName: "Mira", lastName: "Sandoval", age: 29, country: "Chile", followers: { instagram: 52700, tiktok: 39600, youtube: 2500 } },
  { firstName: "Hanna", lastName: "Keller", age: 50, country: "Austria", followers: { instagram: 13900, tiktok: 2600, youtube: 0 } },
  { firstName: "Arjun", lastName: "Mehra", age: 33, country: "India", followers: { instagram: 84100, tiktok: 0, youtube: 47300 } },
  { firstName: "Odile", lastName: "Garnier", age: 59, country: "Belgium", followers: { instagram: 7400, tiktok: 900, youtube: 0 } },
  { firstName: "Teresa", lastName: "Marinho", age: 54, country: "Portugal", followers: { instagram: 10200, tiktok: 3400, youtube: 700 } },
  { firstName: "Sofia", lastName: "Andreou", age: 43, country: "Greece", followers: { instagram: 24600, tiktok: 11900, youtube: 1600 } },
  { firstName: "Daniel", lastName: "Okafor", age: 37, country: "Nigeria", followers: { instagram: 61300, tiktok: 72900, youtube: 8800 } },
  { firstName: "Stefan", lastName: "Ilic", age: 56, country: "Serbia", followers: { instagram: 6100, tiktok: 0, youtube: 1500 } },
  { firstName: "Beatriz", lastName: "Duarte", age: 64, country: "Brazil", followers: { instagram: 8800, tiktok: 2900, youtube: 0 } },
  { firstName: "Laurent", lastName: "Fabre", age: 48, country: "France", followers: { instagram: 17300, tiktok: 4800, youtube: 3200 } },
  { firstName: "Leila", lastName: "Haddad", age: 31, country: "Morocco", followers: { instagram: 69800, tiktok: 58400, youtube: 5700 } },
  { firstName: "Freya", lastName: "Holm", age: 24, country: "Denmark", followers: { instagram: 44900, tiktok: 97300, youtube: 3900 } },
  { firstName: "Ana", lastName: "Radu", age: 26, country: "Romania", followers: { instagram: 33700, tiktok: 51200, youtube: 1400 } },
];

if (FIELDS.length !== LANDING_FACES.length) {
  throw new Error(`profiles.ts: ${FIELDS.length} profiles for ${LANDING_FACES.length} faces`);
}

export const MARKETPLACE_PROFILES: readonly MarketplaceProfile[] = LANDING_FACES.map((face, index) => ({
  face,
  ...(FIELDS[index] as ProfileFields),
  terms: sampleTerms(index),
}));

export function formatPrice(minor: number, currency: string): string {
  return new Intl.NumberFormat("en-IE", { style: "currency", currency, maximumFractionDigits: 0 }).format(minor / 100);
}

export function totalFollowers(followers: Followers): number {
  return followers.instagram + followers.tiktok + followers.youtube;
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function formatCount(value: number): string {
  return compact.format(value);
}

// Placeholder search over the fictional seed catalog, run in the browser. The marketplace module
// (apps/web/src/server/marketplace) owns real search; replace this when it exists.

const STOP_WORDS = new Set([
  "a", "an", "and", "the", "with", "in", "of", "for", "to", "or", "their", "who", "is", "on", "at",
  "face", "faces", "person", "people", "someone", "looking", "need", "want", "like",
]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function queryTerms(query: string): string[] {
  return [...new Set(words(query).filter((word) => !STOP_WORDS.has(word)))];
}

function searchableWords(profile: MarketplaceProfile): string[] {
  return words(
    [profile.face.alt, profile.firstName, profile.lastName, profile.country, `${Math.floor(profile.age / 10) * 10}s`].join(" "),
  );
}

/**
 * The profiles that match the most terms of a plain-language description. Profiles that match
 * fewer terms than the best match are dropped, so "woman 20s curly hair" does not return every
 * face with hair. A term matches a whole word, or the start of a word when it has four or more
 * letters ("smil" finds "smile"), so "man" never matches "woman". An empty query returns everything.
 */
export function searchProfiles(
  profiles: readonly MarketplaceProfile[],
  query: string,
): readonly MarketplaceProfile[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return profiles;

  const scored = profiles.map((profile) => {
    const vocabulary = searchableWords(profile);
    const score = terms.filter((term) =>
      vocabulary.some((word) => word === term || (term.length >= 4 && word.startsWith(term))),
    ).length;
    return { profile, score };
  });

  const best = Math.max(...scored.map((entry) => entry.score));
  if (best === 0) return [];
  return scored.filter((entry) => entry.score === best).map((entry) => entry.profile);
}
