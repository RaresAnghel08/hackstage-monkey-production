import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hostedRoleUrl, rolePassword } from "./hosted";

const POOLER = "postgres://postgres.abcdefghij:admin-pw@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require";

describe("hosted role URLs (Vercel + Supabase)", () => {
  it("logs in as the app role through the same pooler, never as postgres", () => {
    const u = new URL(hostedRoleUrl("web_app", { POSTGRES_URL: POOLER, DB_ROLE_SECRET: "s" } as unknown as NodeJS.ProcessEnv)!);
    expect(u.username).toBe("web_app.abcdefghij");
    expect(u.host).toBe("aws-0-eu-central-1.pooler.supabase.com:6543");
    expect(u.password).toBe(rolePassword("s", "web_app"));
    expect(u.password).not.toBe("admin-pw");
  });

  it("derives different passwords per role, matching scripts/vercel-db-setup.mjs", () => {
    expect(rolePassword("s", "web_app")).not.toBe(rolePassword("s", "identity_svc"));
    const script = createHmac("sha256", "s").update("statueto-db-role:identity_svc").digest("hex");
    expect(rolePassword("s", "identity_svc")).toBe(script);
  });

  it("stays out of the way locally", () => {
    expect(hostedRoleUrl("web_app", {} as unknown as NodeJS.ProcessEnv)).toBeUndefined();
  });
});
