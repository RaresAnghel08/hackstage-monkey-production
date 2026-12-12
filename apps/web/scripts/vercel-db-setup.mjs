// Runs before `next build` on Vercel (see package.json "prebuild"). No Docker, no Supabase CLI:
//  1. applies supabase/migrations/*.sql in order to the hosted Postgres (Neon, or Supabase),
//     once each, tracked in supabase_migrations.schema_migrations (the Supabase CLI's table);
//  2. sets the login passwords of the app roles web_app, identity_svc and auth_svc, derived from
//     DB_ROLE_SECRET exactly like src/server/db/hosted.ts, so nobody copies passwords around.
// Skips quietly when the hosted variables are absent (local builds).
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const env = process.env;
const pooledUrl = env.POSTGRES_URL || env.DATABASE_URL;
if (!pooledUrl || !env.DB_ROLE_SECRET) {
  console.log("[db-setup] no hosted database URL or DB_ROLE_SECRET: skipping hosted database setup.");
  process.exit(0);
}

// DDL needs a real session, not a transaction pooler.
// Neon: the unpooled URL. Supabase: direct db.<ref> hosts are IPv6-only, which build machines
// may not reach, so use the pooler host in session mode (5432) instead.
const admin = new URL(env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || pooledUrl);
if (admin.hostname.includes("supabase") && (admin.hostname.startsWith("db.") || admin.port === "6543")) {
  const pooled = new URL(pooledUrl);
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
  for (const role of ["web_app", "identity_svc", "auth_svc"]) {
    const pw = createHmac("sha256", env.DB_ROLE_SECRET).update(`statueto-db-role:${role}`).digest("hex");
    await sql.unsafe(`alter role ${role} login password '${pw}'`);
  }
  console.log(`[db-setup] ${files.length} migrations in place; app role logins set.`);
} finally {
  await sql.end();
}
