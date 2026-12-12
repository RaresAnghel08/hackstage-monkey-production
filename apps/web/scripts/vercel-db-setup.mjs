// Runs before `next build` on Vercel (see package.json "prebuild"). No Docker, no Supabase CLI:
//  1. applies supabase/migrations/*.sql in order to the hosted Supabase database, once each,
//     tracked in supabase_migrations.schema_migrations (the same table the Supabase CLI uses);
//  2. sets the login passwords of the app roles web_app and identity_svc, derived from
//     DB_ROLE_SECRET exactly like src/server/db/hosted.ts, so nobody copies passwords around.
// Skips quietly when the hosted variables are absent (local builds).
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const { POSTGRES_URL, POSTGRES_URL_NON_POOLING, DB_ROLE_SECRET } = process.env;
if (!POSTGRES_URL || !DB_ROLE_SECRET) {
  console.log("[db-setup] POSTGRES_URL or DB_ROLE_SECRET not set: skipping hosted database setup.");
  process.exit(0);
}

// DDL needs a session, not the transaction pooler (6543). Direct db.<ref> hosts are IPv6-only,
// which build machines may not reach, so prefer the pooler host in session mode (5432).
const admin = new URL(POSTGRES_URL_NON_POOLING || POSTGRES_URL);
if (admin.hostname.startsWith("db.") || admin.port === "6543") {
  const pooled = new URL(POSTGRES_URL);
  admin.hostname = pooled.hostname;
  admin.username = pooled.username;
  admin.port = "5432";
}
admin.search = "?sslmode=require";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../supabase/migrations");
const files = readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
const sql = postgres(admin.toString(), { max: 1, prepare: false, onnotice: () => {} });

try {
  await sql`create schema if not exists supabase_migrations`;
  await sql`create table if not exists supabase_migrations.schema_migrations (
    version text primary key, statements text[], name text)`;
  const done = new Set((await sql`select version from supabase_migrations.schema_migrations`).map((r) => r.version));
  for (const file of files) {
    const [version, ...rest] = file.replace(/\.sql$/, "").split("_");
    if (done.has(version)) continue;
    const body = readFileSync(path.join(dir, file), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into supabase_migrations.schema_migrations (version, name, statements)
               values (${version}, ${rest.join("_")}, ${[body]})`;
    });
    console.log(`[db-setup] applied ${file}`);
  }
  for (const role of ["web_app", "identity_svc"]) {
    const pw = createHmac("sha256", DB_ROLE_SECRET).update(`statueto-db-role:${role}`).digest("hex");
    await sql.unsafe(`alter role ${role} login password '${pw}'`);
  }
  console.log(`[db-setup] ${files.length} migrations in place; app role logins set.`);
} finally {
  await sql.end();
}
