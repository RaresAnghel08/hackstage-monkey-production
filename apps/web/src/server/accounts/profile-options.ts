/** Fixed option lists for profile fields. Controlled vocabulary keeps search and filters predictable (soul.md). */

export const LANGUAGES = [
  ["ro", "Romanian"], ["en", "English"], ["hu", "Hungarian"], ["de", "German"], ["fr", "French"],
  ["it", "Italian"], ["es", "Spanish"], ["pl", "Polish"], ["bg", "Bulgarian"], ["uk", "Ukrainian"],
] as const;

/** Extra words the language search matches: native names, language families, scripts. */
export const LANGUAGE_TERMS: Readonly<Record<string, readonly string[]>> = {
  ro: ["română", "romance", "latin", "balkan"],
  en: ["englez", "germanic", "anglo"],
  hu: ["magyar", "uralic", "finno-ugric", "central europe"],
  de: ["deutsch", "germanic"],
  fr: ["français", "romance", "latin"],
  it: ["italiano", "romance", "latin"],
  es: ["español", "castellano", "romance", "latin"],
  pl: ["polski", "slavic"],
  bg: ["български", "slavic", "balkan", "cyrillic"],
  uk: ["українська", "slavic", "cyrillic", "eastern europe"],
};

export const COUNTRIES = [
  ["RO", "Romania"], ["MD", "Moldova"], ["HU", "Hungary"], ["BG", "Bulgaria"], ["PL", "Poland"],
  ["DE", "Germany"], ["AT", "Austria"], ["FR", "France"], ["IT", "Italy"], ["ES", "Spain"],
  ["NL", "Netherlands"], ["GB", "United Kingdom"],
] as const;

export const INDUSTRIES = [
  ["agency", "Advertising agency"], ["retail", "Retail and e-commerce"], ["beauty", "Beauty and personal care"],
  ["fashion", "Fashion"], ["food", "Food and drink"], ["tech", "Technology"], ["telco", "Telecom"],
  ["finance", "Banking and insurance"], ["travel", "Travel and hospitality"], ["other", "Other"],
] as const;

export const TEAM_SIZES = ["1", "2-10", "11-50", "51+"] as const;

export const GENERATORS = [
  ["fal", "fal.ai"], ["higgsfield", "Higgsfield"], ["runway", "Runway"], ["kling", "Kling"], ["veo", "Veo"],
  ["midjourney", "Midjourney"], ["other", "Other"],
] as const;

const codes = <T extends readonly (readonly [string, string])[]>(list: T) => new Set(list.map(([c]) => c));
export const LANGUAGE_CODES = codes(LANGUAGES);
export const COUNTRY_CODES = codes(COUNTRIES);
export const INDUSTRY_CODES = codes(INDUSTRIES);
export const GENERATOR_CODES = codes(GENERATORS);

export const labelFor = (list: readonly (readonly [string, string])[], code: string | null | undefined) =>
  list.find(([c]) => c === code)?.[1] ?? null;

/** "ro,en" -> ["ro","en"], ignoring anything not in the allowed set. */
export function splitCodes(v: string | null | undefined, allowed: Set<string>): string[] {
  return (v ?? "").split(",").map((s) => s.trim()).filter((s) => allowed.has(s));
}
