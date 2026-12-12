// Test-only helpers: real users in auth.users and an owner connection for reading what app roles cannot.
import postgres from "postgres";
import { hashPassword } from "./auth/password";

const need = (n: string) => {
  const v = process.env[n];
  if (!v) throw new Error(`${n} is not set. Point it at the owner login of the test database (see .env.example).`);
  return v;
};

let owner: ReturnType<typeof postgres> | undefined;
/** Owner connection. Tests only: reads audit and identity_private, which app roles cannot. */
export const ownerSql = () => (owner ??= postgres(need("DATABASE_ADMIN_URL"), { max: 2 }));

export const uniqueEmail = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;

/** Inserts a user like sign-up does, so the real sign-up trigger runs. Fictional people only. */
export async function createTestUser(accountType: string | undefined, confirmed = true) {
  const email = uniqueEmail("test");
  try {
    const [row] = await ownerSql()<{ id: string }[]>`
      insert into auth.users (email, encrypted_password, raw_user_meta_data, email_confirmed_at)
      values (${email}, ${await hashPassword("correct-horse-battery")},
              ${ownerSql().json(accountType ? { account_type: accountType } : {})},
              ${confirmed ? new Date() : null})
      returning id`;
    return { id: row?.id ?? "", email, error: null };
  } catch (error) {
    return { id: "", email, error: error as Error };
  }
}

export async function deleteTestUser(id: string) {
  if (id) await ownerSql()`delete from auth.users where id = ${id}`;
}
