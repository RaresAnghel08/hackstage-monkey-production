import { createHmac } from "node:crypto";

/**
 * Hosted Supabase (Vercel Marketplace) gives the project only admin connection strings
 * (POSTGRES_URL = transaction pooler, user "postgres.<ref>"). The app must still log in as its
 * own roles (ADR-0004, ADR-0008), so each role's password is derived from DB_ROLE_SECRET and set
 * at build time by scripts/vercel-db-setup.mjs. Keep this derivation identical in both files.
 */
export function rolePassword(secret: string, role: string): string {
  return createHmac("sha256", secret).update(`statueto-db-role:${role}`).digest("hex");
}

/** Pooler URL for `role`, or undefined when the hosted variables are absent (local dev). */
export function hostedRoleUrl(role: "web_app" | "identity_svc", env: NodeJS.ProcessEnv = process.env): string | undefined {
  const base = env.POSTGRES_URL;
  const secret = env.DB_ROLE_SECRET;
  if (!base || !secret) return undefined;
  const u = new URL(base);
  const ref = u.username.split(".")[1];
  if (!ref) throw new Error("POSTGRES_URL must be the Supabase pooler URL (user postgres.<project-ref>)");
  u.username = `${role}.${ref}`;
  u.password = rolePassword(secret, role);
  u.search = "?sslmode=require";
  return u.toString();
}
