import { createHmac } from "node:crypto";

export type AppRole = "web_app" | "identity_svc" | "auth_svc";

/**
 * Hosted Postgres from the Vercel Marketplace (Neon, or Supabase) hands the project only its
 * owner connection string. The app still logs in as its own roles (ADR-0004, ADR-0008, ADR-0014),
 * so each role's password is derived from DB_ROLE_SECRET and set at build time by
 * scripts/vercel-db-setup.mjs. Keep this derivation identical in both files.
 */
export function rolePassword(secret: string, role: string): string {
  return createHmac("sha256", secret).update(`statueto-db-role:${role}`).digest("hex");
}

/** Connection string for `role`, or undefined when not on a hosted database (local dev). */
export function hostedRoleUrl(role: AppRole, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const base = env.POSTGRES_URL || env.DATABASE_URL;
  const secret = env.DB_ROLE_SECRET;
  if (!base || !secret) return undefined;
  const u = new URL(base);
  // Supabase's pooler needs "<role>.<project-ref>"; Neon and plain Postgres take the bare role.
  const ref = u.username.includes(".") ? u.username.split(".")[1] : undefined;
  u.username = ref ? `${role}.${ref}` : role;
  u.password = rolePassword(secret, role);
  u.search = "?sslmode=require";
  return u.toString();
}
