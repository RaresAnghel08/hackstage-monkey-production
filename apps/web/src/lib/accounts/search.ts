// Brand search over listings (soul.md, "Start with predictable search"): filter out ineligible listings first,
// then rank by how many plain-language terms matched, and say which ones did.

export interface SearchableFace {
  readonly id: string;
  readonly name: string;
  readonly age: number;
  readonly city: string;
  readonly countryCode: string;
  readonly niches: readonly string[];
  readonly descriptors: readonly string[];
  readonly excludedCategories: readonly string[];
  readonly listingStatus: "published" | "paused" | "withdrawn";
  readonly verified: boolean;
}

export interface SearchInput {
  readonly query: string;
  /** The brand's own category, for example "alcohol". Creators who exclude it are never shown. */
  readonly brandCategory?: string;
  readonly countryCode?: string;
}

export interface SearchHit<T extends SearchableFace> {
  readonly face: T;
  readonly matched: readonly string[];
}

const STOPWORDS = new Set(["a", "an", "and", "the", "with", "of", "in", "for", "years", "year", "old", "de", "ani", "si", "și", "cu"]);

const SYNONYMS: Record<string, string> = {
  woman: "female",
  women: "female",
  femeie: "female",
  man: "male",
  men: "male",
  barbat: "male",
  bărbat: "male",
  smiling: "smile",
  zambet: "smile",
  zâmbet: "smile",
  sports: "sport",
  sporty: "sport",
};

export function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}-]+/u)
    .map((t) => SYNONYMS[t] ?? t)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function ageRange(token: string): [number, number] | undefined {
  const m = /^(\d{2})-(\d{2})$/.exec(token);
  if (!m) return undefined;
  const lo = Number(m[1]);
  const hi = Number(m[2]);
  return lo <= hi ? [lo, hi] : undefined;
}

function haystack(face: SearchableFace): string[] {
  return [...face.niches, ...face.descriptors, face.city].map((s) => s.toLowerCase());
}

export function isEligible(face: SearchableFace, input: SearchInput): boolean {
  if (face.listingStatus !== "published" || !face.verified) return false;
  if (input.brandCategory && face.excludedCategories.includes(input.brandCategory)) return false;
  if (input.countryCode && face.countryCode !== input.countryCode) return false;
  return true;
}

export function searchFaces<T extends SearchableFace>(faces: readonly T[], input: SearchInput): SearchHit<T>[] {
  const tokens = tokenize(input.query);
  const hits: SearchHit<T>[] = [];
  for (const face of faces) {
    if (!isEligible(face, input)) continue;
    const words = haystack(face);
    const matched: string[] = [];
    let rejected = false;
    for (const token of tokens) {
      const range = ageRange(token);
      if (range) {
        if (face.age >= range[0] && face.age <= range[1]) matched.push(`${range[0]} to ${range[1]} years`);
        else rejected = true;
        continue;
      }
      if (words.some((w) => w.includes(token))) matched.push(token);
    }
    if (rejected) continue;
    if (tokens.length > 0 && matched.length === 0) continue;
    hits.push({ face, matched });
  }
  return hits.sort((a, b) => b.matched.length - a.matched.length || a.face.name.localeCompare(b.face.name));
}
