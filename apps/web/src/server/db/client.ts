import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { hostedRoleUrl } from "./hosted";

export type Db = PostgresJsDatabase<typeof schema>;

/**
 * Two real database logins (ADR-0004, ADR-0008):
 *  - DATABASE_URL          -> role web_app: accounts tables, insert-only audit, no identity_private.
 *  - IDENTITY_DATABASE_URL -> role identity_svc: the only role that can read identity_private (I-2).
 */
function required(name: "DATABASE_URL" | "IDENTITY_DATABASE_URL"): string {
  // On Vercel the role URLs are derived from the Supabase integration's variables (./hosted.ts).
  const v = process.env[name] ?? hostedRoleUrl(name === "DATABASE_URL" ? "web_app" : "identity_svc");
  if (!v) throw new Error(`${name} is not set. Copy apps/web/.env.example to .env.local (see README in supabase/).`);
  return v;
}

const g = globalThis as unknown as { __statuetoDbs?: Record<string, Db> };

function open(name: "DATABASE_URL" | "IDENTITY_DATABASE_URL"): Db {
  g.__statuetoDbs ??= {};
  // prepare: false keeps this safe behind Supabase's transaction pooler in production.
  return (g.__statuetoDbs[name] ??= drizzle(postgres(required(name), { max: 5, prepare: false }), { schema }));
}

/** App database handle (role web_app). */
export const getDb = (): Db => open("DATABASE_URL");

/**
 * Only identity code (verification) may call this. Runs `fn` in a transaction as `identity_svc`,
 * the one role allowed to read `identity_private`.
 */
export function withIdentityPrivate<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
  return open("IDENTITY_DATABASE_URL").transaction((tx) => fn(tx as unknown as Db));
}
