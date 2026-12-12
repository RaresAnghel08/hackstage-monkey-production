import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { currentUser } from "../auth/service";
import { getDb } from "../db/client";
import { account } from "../db/schema";
import type { AccountType } from "./service";

export interface SessionUser { id: string; email: string; emailVerified: boolean; accountType: AccountType }

/** The verified user: the session token is checked in the database, so a forged cookie fails. The type comes from our own table. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const user = await currentUser();
  if (!user) return null;
  const [row] = await getDb().select().from(account).where(eq(account.id, user.id));
  if (!row || (row.accountType !== "creator" && row.accountType !== "brand")) return null;
  return {
    id: user.id,
    email: user.email,
    emailVerified: Boolean(user.emailConfirmedAt),
    accountType: row.accountType,
  };
}

export const homeFor = (t: AccountType) => (t === "creator" ? "/creator" : "/business");

/** Redirects to sign-in, or to the user's own area when the type does not match. */
export async function requireAccount(type: AccountType, returnTo?: string) {
  const u = await getSessionUser();
  if (!u) redirect(returnTo ? `/signin?next=${encodeURIComponent(returnTo)}` : "/signin");
  if (u.accountType !== type) redirect(homeFor(u.accountType));
  return { user: u, db: getDb() };
}
