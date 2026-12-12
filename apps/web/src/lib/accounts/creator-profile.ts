// Creator onboarding rules. Pure functions, no I/O, so the wizard and its tests share them.

export type Continent = "Europe" | "North America" | "South America" | "Asia" | "Africa" | "Oceania";

export interface Country {
  readonly code: string;
  readonly name: string;
  readonly continent: Continent;
}

/** Short list for the demo. The continent is derived, never asked (one fewer question). */
export const COUNTRIES: readonly Country[] = [
  { code: "RO", name: "Romania", continent: "Europe" },
  { code: "MD", name: "Moldova", continent: "Europe" },
  { code: "BG", name: "Bulgaria", continent: "Europe" },
  { code: "HU", name: "Hungary", continent: "Europe" },
  { code: "DE", name: "Germany", continent: "Europe" },
  { code: "FR", name: "France", continent: "Europe" },
  { code: "IT", name: "Italy", continent: "Europe" },
  { code: "ES", name: "Spain", continent: "Europe" },
  { code: "PL", name: "Poland", continent: "Europe" },
  { code: "NL", name: "Netherlands", continent: "Europe" },
  { code: "GB", name: "United Kingdom", continent: "Europe" },
  { code: "US", name: "United States", continent: "North America" },
  { code: "CA", name: "Canada", continent: "North America" },
  { code: "BR", name: "Brazil", continent: "South America" },
  { code: "IN", name: "India", continent: "Asia" },
  { code: "JP", name: "Japan", continent: "Asia" },
  { code: "AE", name: "United Arab Emirates", continent: "Asia" },
  { code: "ZA", name: "South Africa", continent: "Africa" },
  { code: "NG", name: "Nigeria", continent: "Africa" },
  { code: "AU", name: "Australia", continent: "Oceania" },
];

export function continentOf(countryCode: string): Continent | undefined {
  return COUNTRIES.find((c) => c.code === countryCode)?.continent;
}

export const SEXES = [
  { id: "female", label: "Female" },
  { id: "male", label: "Male" },
  { id: "other", label: "Other" },
] as const;
export type Sex = (typeof SEXES)[number]["id"];

export const MIN_AGE = 18;
export const MAX_AGE = 100;

export interface AboutYou {
  birthYear: string;
  sex: Sex | "";
  country: string;
}

export type AboutYouErrors = Partial<Record<keyof AboutYou, string>>;

/** Age reached during `now`'s year. Year only keeps the form to one field. */
export function ageThisYear(birthYear: number, now: Date): number {
  return now.getUTCFullYear() - birthYear;
}

export function validateAboutYou(input: AboutYou, now: Date): AboutYouErrors {
  const errors: AboutYouErrors = {};
  const year = Number(input.birthYear);
  if (!/^\d{4}$/.test(input.birthYear.trim())) {
    errors.birthYear = "Enter the year you were born, for example 1999.";
  } else if (ageThisYear(year, now) < MIN_AGE) {
    // architecture.md I-8: adults only.
    errors.birthYear = "You need to be 18 or older to license your face.";
  } else if (ageThisYear(year, now) > MAX_AGE) {
    errors.birthYear = "Check the year. It looks too far back.";
  }
  if (!input.sex) errors.sex = "Choose one option.";
  if (!continentOf(input.country)) errors.country = "Choose your country from the list.";
  return errors;
}

export const PLATFORMS = [
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
  { id: "youtube", label: "YouTube" },
  { id: "facebook", label: "Facebook" },
] as const;
export type PlatformId = (typeof PLATFORMS)[number]["id"];

export const CONTENT_TYPES = [
  { id: "short_video", label: "Short video" },
  { id: "photos", label: "Photos" },
  { id: "long_video", label: "Long video" },
  { id: "live", label: "Live" },
  { id: "podcast", label: "Podcast" },
] as const;
export type ContentTypeId = (typeof CONTENT_TYPES)[number]["id"];

/** What each platform suggests about the content a creator posts (used to prefill, the creator confirms). */
const PLATFORM_CONTENT: Record<PlatformId, readonly ContentTypeId[]> = {
  instagram: ["photos", "short_video"],
  tiktok: ["short_video", "live"],
  youtube: ["long_video", "short_video"],
  facebook: ["photos", "live"],
};

export function suggestContentTypes(connected: readonly PlatformId[]): ContentTypeId[] {
  const found = new Set<ContentTypeId>();
  for (const p of connected) for (const t of PLATFORM_CONTENT[p]) found.add(t);
  return CONTENT_TYPES.map((t) => t.id).filter((id) => found.has(id));
}

export const NICHES = [
  "Fashion",
  "Beauty",
  "Music",
  "Fitness",
  "Sport",
  "Gaming",
  "Food",
  "Tech",
  "Travel",
  "Lifestyle",
  "Education",
  "Cars",
] as const;
export type Niche = (typeof NICHES)[number];
export const MIN_NICHES = 3;

/** Suggested niches per platform, so step 3 opens prefilled instead of empty. */
const PLATFORM_NICHES: Record<PlatformId, readonly Niche[]> = {
  instagram: ["Fashion", "Beauty"],
  tiktok: ["Lifestyle", "Music"],
  youtube: ["Education", "Tech"],
  facebook: ["Food", "Travel"],
};

export function suggestNiches(connected: readonly PlatformId[]): Niche[] {
  const found = new Set<Niche>();
  for (const p of connected) for (const n of PLATFORM_NICHES[p]) found.add(n);
  return NICHES.filter((n) => found.has(n));
}

export function validateNiches(selected: readonly string[]): string | undefined {
  return selected.length >= MIN_NICHES ? undefined : `Choose at least ${MIN_NICHES}. You have ${selected.length}.`;
}

/** architecture.md I-8: these can never be selected, requested or approved. Shown locked, not as a choice. */
export const ALWAYS_EXCLUDED = [
  { id: "sexual", label: "Sexual content" },
  { id: "political", label: "Politics" },
  { id: "deceptive_endorsement", label: "Fake endorsements" },
] as const;

/** Categories each creator decides on. */
export const OPTIONAL_EXCLUSIONS = [
  { id: "alcohol", label: "Alcohol" },
  { id: "gambling", label: "Gambling" },
  { id: "tobacco", label: "Tobacco and vaping" },
  { id: "weapons", label: "Weapons" },
  { id: "pharma", label: "Medicine and supplements" },
] as const;
export type ExclusionId = (typeof OPTIONAL_EXCLUSIONS)[number]["id"];

export const DEFAULT_EXCLUSIONS: readonly ExclusionId[] = ["alcohol", "gambling", "tobacco"];

/** Price in integer minor units (architecture.md section 12). Input is whole euros. */
export function parsePriceMinor(euros: string): number | undefined {
  const trimmed = euros.trim();
  if (!/^\d{1,6}$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return value >= 10 ? value * 100 : undefined;
}
