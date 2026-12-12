import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "drizzle-orm";
import { getAuthDb } from "../db/client";
import { SESSION_COOKIE } from "./cookie";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password";

/**
 * App-managed sign-in on plain Postgres (ADR-0014). Replaces Supabase Auth:
 *  - users live in auth.users (same columns the account trigger reads), passwords hashed with scrypt;
 *  - a session is a random 32-byte token in an httpOnly cookie; the database stores only its SHA-256;
 *  - there is no email confirmation step: accounts are confirmed at sign-up.
 * Runs as role auth_svc, the only app role that can read password hashes or sessions.
 */

export { SESSION_COOKIE };
const SESSION_DAYS = 30;

export interface AuthUser { id: string; email: string; emailConfirmedAt: Date | null }

/** Postgres error code, also when drizzle wraps the driver error in `cause`. */
const pgCode = (e: unknown): string | undefined => {
  const err = e as { code?: string; cause?: { code?: string } };
  return err.code ?? err.cause?.code;
};

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const normalizeEmail = (email: string) => email.trim().toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function startSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  // Raw `sql` params are not serialized by drizzle: pass the timestamp as ISO text and cast it.
  await getAuthDb().execute(
    sql`insert into app_auth.session (token_hash, user_id, expires_at)
        values (${tokenHash(token)}, ${userId}, ${expires.toISOString()}::timestamptz)`,
  );
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export type SignUpResult = { ok: true } | { ok: false; reason: "invalid_email" | "taken" | "invalid_type" };

/** Creates a confirmed account and signs it in. The database trigger validates the account type. */
export async function signUp(emailRaw: string, password: string, accountType: string): Promise<SignUpResult> {
  const email = normalizeEmail(emailRaw);
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, reason: "invalid_email" };
  if (accountType !== "creator" && accountType !== "brand") return { ok: false, reason: "invalid_type" };
  const hash = await hashPassword(password);
  let id: string | undefined;
  try {
    const rows = await getAuthDb().execute<{ id: string }>(sql`
      insert into auth.users (email, encrypted_password, raw_user_meta_data, email_confirmed_at)
      values (${email}, ${hash}, ${JSON.stringify({ account_type: accountType })}::jsonb, now())
      returning id`);
    id = rows[0]?.id;
  } catch (e) {
    if (pgCode(e) === "23505") return { ok: false, reason: "taken" };
    throw e;
  }
  if (!id) throw new Error("sign-up returned no id");
  await startSession(id);
  return { ok: true };
}

/** Signs in, or returns false without saying whether the email exists. */
export async function signIn(emailRaw: string, password: string): Promise<boolean> {
  const rows = await getAuthDb().execute<{ id: string; encrypted_password: string }>(
    sql`select id, encrypted_password from auth.users where email = ${normalizeEmail(emailRaw)}`,
  );
  const row = rows[0];
  const ok = await verifyPassword(password, row?.encrypted_password ?? DUMMY_HASH);
  if (!row || !ok) return false;
  await startSession(row.id);
  return true;
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await getAuthDb().execute(sql`delete from app_auth.session where token_hash = ${tokenHash(token)}`);
  store.delete(SESSION_COOKIE);
}

/** The signed-in user, verified against the session table (a forged cookie finds nothing). */
export async function currentUser(): Promise<AuthUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const rows = await getAuthDb().execute<{ id: string; email: string; email_confirmed_at: Date | null }>(sql`
    select u.id, u.email, u.email_confirmed_at
    from app_auth.session s join auth.users u on u.id = s.user_id
    where s.token_hash = ${tokenHash(token)} and s.expires_at > now()`);
  const row = rows[0];
  return row ? { id: row.id, email: row.email, emailConfirmedAt: row.email_confirmed_at } : null;
}
