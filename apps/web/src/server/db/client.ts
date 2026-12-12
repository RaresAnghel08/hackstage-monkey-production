import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { hostedRoleUrl, type AppRole } from "./hosted";

export type Db = PostgresJsDatabase<typeof schema>;

/**
 * Three real database logins (ADR-0004, ADR-0008, ADR-0014):
 *  - DATABASE_URL          -> role web_app: accounts tables, insert-only audit, no identity_private.
 *  - IDENTITY_DATABASE_URL -> role identity_svc: the only role that can read identity_private (I-2).
 *  - AUTH_DATABASE_URL     -> role auth_svc: the only role that can read password hashes and sessions.
 * On Vercel (DB_ROLE_SECRET set) all three are derived from the marketplace database's URL, and the
 * integration's own DATABASE_URL (the owner login) is never used by the app.
 */
const ROLES = { DATABASE_URL: "web_app", IDENTITY_DATABASE_URL: "identity_svc", AUTH_DATABASE_URL: "auth_svc" } as const;
type UrlVar = keyof typeof ROLES;

function required(name: UrlVar): string {
  const role: AppRole = ROLES[name];
  const v = process.env.DB_ROLE_SECRET ? hostedRoleUrl(role) : process.env[name];
  if (!v) throw new Error(`${name} is not set. Copy apps/web/.env.example to .env.local.`);
  return v;
}

const g = globalThis as unknown as { __statuetoDbs?: Record<string, Db> };

function open(name: UrlVar): Db {
  g.__statuetoDbs ??= {};
  // prepare: false keeps this safe behind transaction poolers (Neon, Supabase).
  return (g.__statuetoDbs[name] ??= drizzle(postgres(required(name), { max: 5, prepare: false }), { schema }));
}

/** App database handle (role web_app). */
export const getDb = (): Db => open("DATABASE_URL");

/** Sign-in database handle (role auth_svc). Only src/server/auth may call this. */
export const getAuthDb = (): Db => open("AUTH_DATABASE_URL");

/**
 * Only identity code (verification) may call this. Runs `fn` in a transaction as `identity_svc`,
 * the one role allowed to read `identity_private`.
 */
export function withIdentityPrivate<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
  return open("IDENTITY_DATABASE_URL").transaction((tx) => fn(tx as unknown as Db));
}
