// Fictional seed data for the account screens. Every person here is invented and every portrait is an
// AI-generated synthetic face (docs/adr/0006). No real person's name, face or company (architecture.md rule 5).
// Money is in integer minor units (EUR cents). Times are UTC ISO-8601.

import type { SearchableFace } from "../lib/accounts/search";
import { LANDING_FACES, type LandingFace } from "./faces";

function portrait(id: string): LandingFace {
  const face = LANDING_FACES.find((f) => f.id === id);
  if (!face) throw new Error(`Missing portrait ${id}`);
  return face;
}

export interface Creator extends SearchableFace {
  readonly portrait: LandingFace;
  readonly priceMinor: number;
  readonly channels: readonly string[];
  readonly approvesEachMaterial: boolean;
}

const c = (
  id: string,
  name: string,
  faceId: string,
  rest: Omit<Creator, "id" | "name" | "portrait">,
): Creator => ({ id, name, portrait: portrait(faceId), ...rest });

export const CREATORS: readonly Creator[] = [
  c("crt_01ana", "Ana I.", "face-14", {
    age: 26, city: "Bucharest", countryCode: "RO", niches: ["Fashion", "Beauty", "Music"],
    descriptors: ["female", "fringe", "calm", "natural look", "front-facing"], excludedCategories: ["alcohol", "gambling", "tobacco"],
    listingStatus: "published", verified: true, priceMinor: 15000, channels: ["Instagram", "TikTok"], approvesEachMaterial: true,
  }),
  c("crt_02victor", "Victor D.", "face-20", {
    age: 27, city: "Cluj-Napoca", countryCode: "RO", niches: ["Tech", "Gaming", "Lifestyle"],
    descriptors: ["male", "curly hair", "calm", "casual"], excludedCategories: ["gambling"],
    listingStatus: "published", verified: true, priceMinor: 12000, channels: ["TikTok", "YouTube"], approvesEachMaterial: true,
  }),
  c("crt_03mara", "Mara P.", "face-10", {
    age: 25, city: "Cluj-Napoca", countryCode: "RO", niches: ["Fitness", "Lifestyle", "Sport"],
    descriptors: ["female", "curly hair", "sport", "natural look"], excludedCategories: ["alcohol", "tobacco"],
    listingStatus: "published", verified: true, priceMinor: 12000, channels: ["Instagram"], approvesEachMaterial: true,
  }),
  c("crt_04ioana", "Ioana R.", "face-15", {
    age: 29, city: "Bucharest", countryCode: "RO", niches: ["Sport", "Fashion", "Travel"],
    descriptors: ["female", "curly hair", "smile", "warm", "sport"], excludedCategories: ["gambling"],
    listingStatus: "published", verified: true, priceMinor: 15000, channels: ["YouTube", "Instagram"], approvesEachMaterial: true,
  }),
  c("crt_05elena", "Elena S.", "face-23", {
    age: 24, city: "Iași", countryCode: "RO", niches: ["Fitness", "Food", "Education"],
    descriptors: ["female", "short hair", "calm", "sport"], excludedCategories: ["alcohol"],
    listingStatus: "published", verified: true, priceMinor: 9000, channels: ["TikTok"], approvesEachMaterial: false,
  }),
  c("crt_06radu", "Radu C.", "face-12", {
    age: 34, city: "Timișoara", countryCode: "RO", niches: ["Food", "Travel"],
    descriptors: ["male", "curly hair", "smile", "warm"], excludedCategories: [],
    listingStatus: "withdrawn", verified: true, priceMinor: 11000, channels: ["Instagram"], approvesEachMaterial: true,
  }),
  c("crt_07diana", "Diana T.", "face-16", {
    age: 28, city: "Brașov", countryCode: "RO", niches: ["Sport", "Travel", "Lifestyle"],
    descriptors: ["female", "curly hair", "calm", "sport", "outdoor"], excludedCategories: ["alcohol", "gambling"],
    listingStatus: "published", verified: true, priceMinor: 18000, channels: ["Instagram", "TikTok"], approvesEachMaterial: true,
  }),
  c("crt_08tudor", "Tudor M.", "face-22", {
    age: 23, city: "Constanța", countryCode: "RO", niches: ["Music", "Lifestyle"],
    descriptors: ["male", "short hair", "smile"], excludedCategories: [],
    listingStatus: "published", verified: true, priceMinor: 8000, channels: ["TikTok"], approvesEachMaterial: true,
  }),
  c("crt_09sara", "Sara L.", "face-06", {
    age: 22, city: "Chișinău", countryCode: "MD", niches: ["Beauty", "Fashion"],
    descriptors: ["female", "curly hair", "calm", "natural look"], excludedCategories: ["alcohol", "tobacco"],
    listingStatus: "published", verified: true, priceMinor: 10000, channels: ["Instagram"], approvesEachMaterial: true,
  }),
];

export function findCreator(id: string): Creator | undefined {
  return CREATORS.find((cr) => cr.id === id);
}

export interface Company {
  readonly id: string;
  readonly name: string;
  readonly cui: string;
  readonly address: string;
  readonly industry: string;
  /** Category the excluded-use rules are checked against. */
  readonly category: string;
  readonly lookingFor: readonly string[];
  readonly channels: readonly string[];
  readonly territories: readonly string[];
}

/** Fictional company. The CUI passes the check-digit test but belongs to no real firm we know of. */
export const COMPANY: Company = {
  id: "brd_01lumen",
  name: "Lumen Studio SRL",
  cui: "RO 12345674",
  address: "Strada Exemplu 10, Bucharest",
  industry: "Fashion and accessories",
  category: "fashion",
  lookingFor: ["Fashion", "Beauty"],
  channels: ["Instagram", "TikTok"],
  territories: ["Romania", "Moldova"],
};

export interface License {
  readonly id: string;
  readonly creatorId: string;
  readonly channels: readonly string[];
  readonly territories: readonly string[];
  readonly startsAt: string;
  readonly endsAt: string;
  readonly withdrawnAt?: string;
  readonly materialsAllowed: number;
  readonly materialsUsed: number;
}

export const LICENSES: readonly License[] = [
  { id: "lic_8F2K9Q", creatorId: "crt_01ana", channels: ["Instagram", "TikTok"], territories: ["Romania"], startsAt: "2026-12-01T00:00:00Z", endsAt: "2027-03-01T00:00:00Z", materialsAllowed: 10, materialsUsed: 7 },
  { id: "lic_4V7D2B", creatorId: "crt_02victor", channels: ["TikTok"], territories: ["Romania", "Moldova"], startsAt: "2026-11-17T00:00:00Z", endsAt: "2026-12-17T00:00:00Z", materialsAllowed: 5, materialsUsed: 4 },
  { id: "lic_3M7T1A", creatorId: "crt_03mara", channels: ["Instagram"], territories: ["European Union"], startsAt: "2026-12-05T00:00:00Z", endsAt: "2027-03-05T00:00:00Z", materialsAllowed: 10, materialsUsed: 2 },
  { id: "lic_6R1Q8C", creatorId: "crt_04ioana", channels: ["YouTube", "Instagram"], territories: ["Romania"], startsAt: "2026-11-20T00:00:00Z", endsAt: "2027-02-18T00:00:00Z", materialsAllowed: 8, materialsUsed: 5 },
  { id: "lic_9E5S3D", creatorId: "crt_05elena", channels: ["TikTok"], territories: ["Romania"], startsAt: "2026-12-10T00:00:00Z", endsAt: "2027-03-10T00:00:00Z", materialsAllowed: 6, materialsUsed: 1 },
  { id: "lic_2C6R4E", creatorId: "crt_06radu", channels: ["Instagram"], territories: ["Romania"], startsAt: "2026-11-01T00:00:00Z", endsAt: "2027-01-31T00:00:00Z", withdrawnAt: "2026-12-12T09:00:00Z", materialsAllowed: 6, materialsUsed: 6 },
];

export function licenseFor(creatorId: string): License | undefined {
  return LICENSES.find((l) => l.creatorId === creatorId);
}

export type MaterialState = "approved" | "pending" | "declined";

export interface Material {
  readonly id: string;
  readonly licenseId: string;
  readonly title: string;
  readonly state: MaterialState;
  readonly createdAt: string;
  /** Present only once approved: certificates exist only for approved creatives (I-6). */
  readonly certificateId?: string;
}

export const MATERIALS: readonly Material[] = [
  { id: "drf_01", licenseId: "lic_8F2K9Q", title: "Winter collection story", state: "approved", createdAt: "2026-12-11T14:10:00Z", certificateId: "exp_7H2M" },
  { id: "drf_02", licenseId: "lic_8F2K9Q", title: "New product post", state: "approved", createdAt: "2026-12-10T09:30:00Z", certificateId: "exp_5K9P" },
  { id: "drf_03", licenseId: "lic_8F2K9Q", title: "TikTok clip, 15 s", state: "pending", createdAt: "2026-12-12T08:45:00Z" },
  { id: "drf_04", licenseId: "lic_3M7T1A", title: "Sale banner", state: "approved", createdAt: "2026-12-08T16:00:00Z", certificateId: "exp_3J4N" },
  { id: "drf_05", licenseId: "lic_4V7D2B", title: "Gaming headset teaser", state: "declined", createdAt: "2026-12-07T11:20:00Z" },
];

export type AlertKind = "withdrawn" | "expiring" | "approved" | "unlicensed_use";

export interface BrandAlert {
  readonly id: string;
  readonly kind: AlertKind;
  readonly title: string;
  readonly body?: string;
  readonly at: string;
  readonly href?: string;
  readonly action?: string;
  /** Shown with the "Simulated" chip (architecture.md rule 6). */
  readonly simulated?: boolean;
}

export const ALERTS: readonly BrandAlert[] = [
  { id: "al_1", kind: "withdrawn", title: "Radu C. withdrew his license", body: "New material with him is blocked. What you already published stays valid.", at: "2026-12-12T09:00:00Z", href: "/business/faces/crt_06radu", action: "View details" },
  { id: "al_2", kind: "expiring", title: "Victor D.'s license ends soon", at: "2026-12-12T07:00:00Z", href: "/business/faces/crt_02victor", action: "Renew" },
  { id: "al_3", kind: "approved", title: "Ana I. approved 2 materials", body: "Ready to download, with label and certificate.", at: "2026-12-11T15:00:00Z", href: "/business/faces/crt_01ana" },
  { id: "al_4", kind: "unlicensed_use", title: "A post with Ana I. has no certificate", body: "Found on a public page. Check whether it is yours.", at: "2026-12-11T12:00:00Z", simulated: true },
];

export interface Denial {
  readonly id: string;
  readonly creatorId: string;
  readonly summary: string;
  readonly reason: string;
  readonly code: string;
  readonly at: string;
}

export const DENIALS: readonly Denial[] = [
  { id: "req_01beer", creatorId: "crt_01ana", summary: "Beer ad request with Ana I. was blocked", reason: "Ana does not appear in alcohol ads. Pick another face in Discover.", code: "policy_denied · category: alcohol", at: "2026-12-12T10:30:00Z" },
];

export function formatEuro(minor: number): string {
  return new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(minor / 100);
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${d.getUTCFullYear()}`;
}
