import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { createSupabase } from "@/lib/supabase/server";
import { getDb } from "../db/client";
import { account } from "../db/schema";
import type { AccountType } from "./service";

export interface SessionUser { id: string; email: string; emailVerified: boolean; accountType: AccountType }

/** The verified user: getUser() asks Supabase Auth, so a forged cookie fails. The type comes from our own table. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await createSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const [row] = await getDb().select().from(account).where(eq(account.id, data.user.id));
  if (!row || (row.accountType !== "creator" && row.accountType !== "brand")) return null;
  return {
    id: data.user.id,
    email: data.user.email ?? "",
    emailVerified: Boolean(data.user.email_confirmed_at),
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
