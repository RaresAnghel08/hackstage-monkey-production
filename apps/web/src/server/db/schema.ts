// Typed mirror of supabase/migrations/*accounts.sql. The migration is the source of truth; keep these in step.
import { boolean, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { SocialLink } from "@/lib/socials";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const accountsSchema = pgSchema("accounts");
export const identityPrivateSchema = pgSchema("identity_private");
export const auditSchema = pgSchema("audit");

/** One row per Supabase Auth user, created by a database trigger at sign-up. Read-only for the app. */
export const account = accountsSchema.table("account", {
  id: uuid("id").primaryKey(),
  /** "creator" | "brand". Validated by the sign-up trigger, never changed. */
  accountType: text("account_type").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// --- Creator ----------------------------------------------------------------

export const creatorProfile = accountsSchema.table("creator_profile", {
  /** crt_ ULID. */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().unique(),
  displayName: text("display_name"),
  city: text("city"),
  countryCode: text("country_code"),
  /** Optional profile extras (20261212160000_profile_fields.sql). */
  bio: text("bio"),
  /** Comma-separated ISO 639-1 codes. */
  languages: text("languages"),
  /** Social links with detected platform (20261212180000_creator_social_links.sql). Context only; never affects search rank (soul.md). */
  socialLinks: jsonb("social_links").$type<SocialLink[]>().notNull().default([]),
  /** Date of birth is not stored; only the adult confirmation and when it was given. */
  adultConfirmedAt: ts("adult_confirmed_at"),
  /** Written only by the identity role. */
  verificationStatus: text("verification_status").notNull().default("not_started"),
  listingStatus: text("listing_status").notNull().default("none"),
  payoutStatus: text("payout_status").notNull().default("none"),
  /** "none" | "ready". Simulated while GENERATION_PROVIDER=mock (20261212170000_creator_model_status.sql). */
  modelStatus: text("model_status").notNull().default("none"),
  modelReadyAt: ts("model_ready_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Append-only record of each consent the creator gave, with the exact text version. */
export const creatorConsent = accountsSchema.table("creator_consent", {
  id: text("id").primaryKey(),
  creatorId: text("creator_id").notNull(),
  consentVersion: text("consent_version").notNull(),
  ownsLikeness: boolean("owns_likeness").notNull(),
  permissionToSubmit: boolean("permission_to_submit").notNull(),
  grantedAt: ts("granted_at").notNull().defaultNow(),
});

// --- Brand ------------------------------------------------------------------

export const brandWorkspace = accountsSchema.table("brand_workspace", {
  /** brd_ ULID. */
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** Romanian company tax ID, check digit validated before save. */
  cui: text("cui"),
  endClient: text("end_client"),
  countryCode: text("country_code"),
  /** Written only by the identity role. */
  representativeStatus: text("representative_status").notNull().default("not_started"),
  representativeName: text("representative_name"),
  reviewerMemberId: text("reviewer_member_id"),
  /** Optional profile extras (20261212160000_profile_fields.sql). */
  website: text("website"),
  industry: text("industry"),
  /** "1" | "2-10" | "11-50" | "51+" */
  teamSize: text("team_size"),
  /** Comma-separated generator ids from GENERATORS in onboarding profile options. */
  intendedGenerators: text("intended_generators"),
  billingEmail: text("billing_email"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const brandMember = accountsSchema.table("brand_member", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  userId: uuid("user_id").notNull().unique(),
  /** "owner" | "reviewer" | "member" */
  role: text("role").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// --- Identity private (C3: status and provider reference only, I-3) ----------

export const identityCheck = identityPrivateSchema.table("identity_check", {
  id: text("id").primaryKey(),
  /** Creator id or brand workspace id. */
  subjectId: text("subject_id").notNull(),
  /** "creator_identity" | "brand_representative" */
  kind: text("kind").notNull(),
  /** "pending" | "passed" | "failed" */
  status: text("status").notNull(),
  providerRef: text("provider_ref"),
  simulated: boolean("simulated").notNull().default(true),
  attempts: integer("attempts").notNull().default(1),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// --- Audit (I-12, insert-only) ----------------------------------------------

export const auditLog = auditSchema.table("log", {
  id: text("id").primaryKey(),
  at: ts("at").notNull().defaultNow(),
  actorUserId: text("actor_user_id"),
  /** e.g. "creator.consent_granted", "brand.representative_verified" */
  event: text("event").notNull(),
  subjectId: text("subject_id"),
  /** Plain facts only. Never C2/C3 data. */
  detail: text("detail"),
});
