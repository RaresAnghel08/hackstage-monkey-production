// Test-only helpers: real Supabase users and an owner connection for reading what web_app cannot.
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const need = (n: string) => {
  const v = process.env[n];
  if (!v) throw new Error(`${n} is not set. Start local Supabase and run: pnpm supabase:env`);
  return v;
};

const admin = () => createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

let owner: ReturnType<typeof postgres> | undefined;
/** Owner connection (postgres). Tests only: reads audit and identity_private, which app roles cannot. */
export const ownerSql = () => (owner ??= postgres(need("DATABASE_ADMIN_URL"), { max: 2 }));

export const uniqueEmail = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;

/** Creates a confirmed Supabase user through the admin API, so the real sign-up trigger runs. Fictional people only. */
export async function createTestUser(accountType: string | undefined, confirmed = true) {
  const { data, error } = await admin().auth.admin.createUser({
    email: uniqueEmail("test"),
    password: "correct-horse-battery",
    email_confirm: confirmed,
    user_metadata: accountType ? { account_type: accountType } : {},
  });
  return { id: data.user?.id ?? "", email: data.user?.email ?? "", error };
}

export async function deleteTestUser(id: string) {
  if (id) await admin().auth.admin.deleteUser(id);
}
