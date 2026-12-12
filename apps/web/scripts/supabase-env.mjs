import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
// Local setup: reads the running local Supabase stack, sets dev passwords for the two app roles and writes .env.local.
// Local only. Hosted environments set these values in the host's secret store instead.
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.join(here, "..");
const repoRoot = path.join(webDir, "../..");
const target = path.join(webDir, ".env.local");

if (existsSync(target) && !process.argv.includes("--force")) {
  console.log(".env.local already exists. Pass --force to rewrite it.");
  process.exit(0);
}

const raw = execFileSync("npx", ["--yes", "supabase", "status", "-o", "env"], { cwd: repoRoot, encoding: "utf8" });
const env = Object.fromEntries(
  raw.split("\n").map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]),
);
for (const k of ["API_URL", "ANON_KEY", "SERVICE_ROLE_KEY", "DB_URL"]) {
  if (!env[k]) throw new Error(`supabase status did not print ${k}. Is the stack running? (npx supabase start)`);
}

const webPw = "dev-web-app-password";
const identityPw = "dev-identity-svc-password";
const admin = postgres(env.DB_URL, { max: 1 });
await admin.unsafe(`alter role web_app login password '${webPw}'`);
await admin.unsafe(`alter role identity_svc login password '${identityPw}'`);
await admin.end();

const u = new URL(env.DB_URL);
const url = (user, pw) => `postgresql://${user}:${pw}@${u.host}${u.pathname}`;
writeFileSync(
  target,
  [
    `NEXT_PUBLIC_SUPABASE_URL=${env.API_URL}`,
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${env.ANON_KEY}`,
    `DATABASE_URL=${url("web_app", webPw)}`,
    `IDENTITY_DATABASE_URL=${url("identity_svc", identityPw)}`,
    `SUPABASE_SERVICE_ROLE_KEY=${env.SERVICE_ROLE_KEY}`,
    `DATABASE_ADMIN_URL=${env.DB_URL}`,
    "SIMULATED_VERIFICATION=true",
    "SIMULATED_PAYMENT=true",
    "FICTIONAL_ONLY=true",
    `SCAN_VAULT_SECRET=${(existsSync(target) && readFileSync(target, "utf8").match(/^SCAN_VAULT_SECRET=(.+)$/m)?.[1]) || randomBytes(32).toString("hex")}`,
    "",
  ].join("\n"),
);
console.log("Wrote apps/web/.env.local");
