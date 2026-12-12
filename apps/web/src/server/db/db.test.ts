import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, withIdentityPrivate } from "./client";
import { account, auditLog, creatorConsent, creatorProfile, identityCheck } from "./schema";
import { createTestUser, deleteTestUser, ownerSql } from "../test-support";
import { ensureCreator } from "../accounts/service";

const made: string[] = [];
afterAll(async () => {
  await Promise.all(made.map(deleteTestUser));
  await ownerSql().end();
});

/** Drizzle wraps driver errors; the Postgres message is on `cause`. */
async function denied(p: PromiseLike<unknown>, pattern = /permission denied/i): Promise<void> {
  try {
    await p;
  } catch (e) {
    const err = e as { message?: string; cause?: { message?: string } };
    expect(`${err.message} ${err.cause?.message ?? ""}`).toMatch(pattern);
    return;
  }
  throw new Error("expected the query to be rejected");
}

describe("sign-up trigger", () => {
  it("creates an account row with the validated type", async () => {
    const u = await createTestUser("creator");
    made.push(u.id);
    expect(u.error).toBeNull();
    const [row] = await getDb().select().from(account).where(sql`id = ${u.id}`);
    expect(row?.accountType).toBe("creator");
  });

  it("rejects an unknown or missing account type", async () => {
    expect((await createTestUser("admin")).error).not.toBeNull();
    expect((await createTestUser(undefined)).error).not.toBeNull();
  });
});

describe("data boundaries (I-2, I-12)", () => {
  it("web_app cannot read identity_private", async () => {
    await denied(getDb().select().from(identityCheck));
  });

  it("identity role writes identity_private and web_app still cannot read it", async () => {
    const u = await createTestUser("creator");
    made.push(u.id);
    const profile = await ensureCreator(getDb(), u.id);
    await withIdentityPrivate(async (tx) => {
      await tx.insert(identityCheck).values({ id: `chk_t_${u.id}`, subjectId: profile.id, kind: "creator_identity", status: "passed" });
    });
    const rows = await withIdentityPrivate((tx) => tx.select().from(identityCheck).where(sql`id = ${`chk_t_${u.id}`}`));
    expect(rows).toHaveLength(1);
    await denied(getDb().select().from(identityCheck));
  });

  it("web_app cannot mark itself verified, even by inserting a verified profile", async () => {
    const u = await createTestUser("creator");
    made.push(u.id);
    const profile = await ensureCreator(getDb(), u.id);
    await denied(getDb().update(creatorProfile).set({ verificationStatus: "passed" }).where(sql`id = ${profile.id}`));

    const v = await createTestUser("creator");
    made.push(v.id);
    await getDb().insert(creatorProfile).values({ id: `crt_t_${v.id}`, userId: v.id, verificationStatus: "passed" });
    const [row] = await getDb().select().from(creatorProfile).where(sql`user_id = ${v.id}`);
    expect(row?.verificationStatus).toBe("not_started");
  });

  it("consent is append-only for web_app", async () => {
    await denied(getDb().update(creatorConsent).set({ ownsLikeness: false }));
    await denied(getDb().delete(creatorConsent));
  });

  it("audit accepts inserts from web_app, which cannot read it, and rejects update and delete for everyone", async () => {
    const id = `aud_t_${Date.now()}`;
    await getDb().insert(auditLog).values({ id, event: "test.event" });
    await denied(getDb().select().from(auditLog));
    await expect(ownerSql()`update audit.log set event = 'x' where id = ${id}`).rejects.toThrow(/insert-only/);
    await expect(ownerSql()`delete from audit.log where id = ${id}`).rejects.toThrow(/insert-only/);
  });
});
