"use server";

import { sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { ulid } from "ulid";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  agreement,
  canDraft,
  canPublish,
  canRequest,
  channels,
  territories,
  scenes,
  formats,
  products,
} from "@policy";
import { SCRIPT_MAX_CHARS, STUDIO, checkScript, generate, plan, platformsFor, portrait, provider } from "@generation";
import { actor, campaigns, listings, matches, type Actor, type Executor, type Terms } from "./store";
import { getDb } from "../db/client";
import { flags } from "@/lib/flags";

class Refused extends Error {}
function check(
  ok: unknown,
  message = "This action is unavailable. Refresh and check your permissions.",
): asserts ok {
  if (!ok) throw new Refused(message);
}
function choice(values: readonly string[], value: string) {
  check(values.includes(value), "Choose an available option.");
  return value;
}
const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");
async function audit(db: Executor, a: Actor, event: string, id: string, detail = "") {
  await db.execute(sql`insert into audit.log(id,actor_user_id,event,subject_id,detail)
    values(${"aud_" + ulid()},${a.user.id},${event},${id},${detail})`);
}
export async function change(_: unknown, data: FormData) {
  const a = await actor();
  const field = (name: string) => String(data.get(name) ?? "").trim();
  const op = field("op"),
    id = field("id"),
    reason = field("reason").slice(0, 500);
  const agree = field("agree") === "on";
  let destination = "";
  try {
    check(a, "Sign in again.");
    const db = getDb();
    if (op === "publish") {
      check(
        a.creator && canPublish(a.publish, agree) && a.profile.modelStatus === "ready",
        "Complete creator verification and confirm publication first.",
      );
      check(
        !flags.fictionalOnly || field("fictional") === "on",
        "Only fictional portraits can be listed in demo mode.",
      );
      const fee = Number(field("fee"));
      check(
        field("fee") && Number.isInteger(fee) && fee >= 0 && fee <= 100000,
        "Enter a whole euro fee from 0 to 100000.",
      );
      const channel = choice(channels, field("channel")),
        territory = choice(territories, field("territory"));
      const file = data.get("portrait");
      check(
        file instanceof File && file.size <= 850000 && file.type === "image/png",
        "Choose a valid scan preview.",
      );
      const image = await portrait(Buffer.from(await file.arrayBuffer()));
      const listing = "lst_" + ulid();
      await db.transaction(async (tx) => {
        const old = await tx.execute(
          sql`select id from marketplace.listing where creator_id=${a.profile.id} and active`,
        );
        check(!old.length, "Pause your current listing on Home before publishing another.");
        await tx.execute(sql`insert into marketplace.listing(id,creator_id,name,portrait,fingerprint,fee,channel,territory)
          values(${listing},${a.profile.id},${a.profile.displayName},${image.toString("base64")},${digest(image)},${fee * 100},${channel},${territory})`);
        await tx.execute(
          sql`update accounts.creator_profile set listing_status='published' where id=${a.profile.id}`,
        );
        await audit(tx, a, "listing.published", listing, digest(image));
      });
      destination = "/creator";
    } else if (op === "pause") {
      check(a.creator);
      await db.transaction(async (tx) => {
        const rows = await tx.execute(
          sql`update marketplace.listing set active=false where creator_id=${a.profile.id} and active and id=${id} returning id`,
        );
        check(rows.length);
        await tx.execute(
          sql`update accounts.creator_profile set listing_status='paused' where id=${a.profile.id}`,
        );
        await audit(tx, a, "listing.paused", id);
      });
    } else if (op === "request") {
      check(!a.creator && a.member.role === "owner" && agree && a.request);
      const w = a.workspace;
      const title = field("title");
      check(title.length >= 2 && title.length <= 100, "Enter a campaign name.");
      const engine = provider();
      check(engine !== "unavailable" && engine === field("engine"), "Provider settings changed. Refresh first.");
      const request = "req_" + ulid();
      await db.transaction(async (tx) => {
        const [l] = await listings(id, tx, true);
        check(l && canRequest(true, a.request) && w.cui && w.endClient);
        check(
          field("company") === w.name && field("client") === w.endClient && field("cui") === w.cui,
          "Company details changed. Refresh before agreeing.",
        );
        const terms: Terms = {
          company: w.name,
          cui: w.cui,
          advertiser: w.endClient,
          website: w.website,
          industry: w.industry,
          title,
          product: choice(products, field("product")),
          scene: choice(scenes, field("scene")),
          format: choice(formats, field("format")),
          provider: engine,
          agreement,
          channel: l.channel,
          territory: l.territory,
          fee: l.fee,
          creator: l.name,
          fingerprint: l.fingerprint,
          simulated: flags.simulatedVerification || engine === "mock",
        };
        await tx.execute(
          sql`insert into licensing.campaign(id,listing_id,workspace_id,terms) values(${request},${id},${w.id},${JSON.stringify(terms)}::jsonb)`,
        );
        await audit(tx, a, "request.created", request);
      });
      destination = "/campaigns/" + request;
    } else {
      const job = await db.transaction(async (tx) => {
        const [c] = await campaigns(a, id, tx, true);
        check(c);
        if (["accept", "decline", "cancel"].includes(op)) {
          check(c.status === "pending" && (op === "cancel" ? !a.creator && a.member.role === "owner" : a.creator));
          if (op === "accept") check(agree && c.active && a.creator && a.publish);
          const status = op === "accept" ? "accepted" : op === "cancel" ? "cancelled" : "declined";
          await tx.execute(
            sql`update licensing.campaign set status=${status},decided_at=now(),reason=${reason} where id=${id}`,
          );
          await audit(tx, a, "request." + status, id);
          return;
        }
        if (op === "suspend" || op === "report") {
          check(a.creator && reason.length >= 3, "Give a reason for the suspension.");
          check(c.status === "accepted" || (op === "report" && c.status === "suspended"));
          if (op === "report") {
            const file = field("file");
            const rows = await tx.execute(
              sql`update licensing.creative set reason=${reason} where campaign_id=${id} and id=${file} and media is not null returning id`,
            );
            check(rows.length);
            await tx.execute(
              sql`insert into licensing.report(id,creative_id,reason) values(${"rep_" + ulid()},${file},${reason})`,
            );
            await audit(tx, a, "creative.reported", file);
          }
          await tx.execute(
            sql`update licensing.campaign set status='suspended',suspended_at=now(),reason=${reason} where id=${id} and status='accepted'`,
          );
          await audit(tx, a, "campaign.suspended", id);
          return;
        }
        check(
          canDraft(c) && (a.creator ? a.publish : matches(a, c)),
          "This agreement is inactive or your profile has changed.",
        );
        if (op === "generate") {
          check(!a.creator && a.member.role === "owner" && c.terms.provider === provider());
          const kind = choice(["image", "video"], field("kind"));
          check(c.terms.format === "both" || kind === c.terms.format);
          // ADR 0015: a creative targets one social platform; the plan sets ratio, prompt and post copy.
          const target = choice(
            platformsFor(c.terms.format, c.terms.channel)
              .filter((p) => p.kind === kind)
              .map((p) => p.id),
            field("platform"),
          );
          const post = plan(c.terms, target);
          let script: string | null = null;
          if (kind === "video" && c.terms.provider === STUDIO) {
            const typed = field("script");
            check(typed.length <= SCRIPT_MAX_CHARS, `Keep the script under ${SCRIPT_MAX_CHARS} characters.`);
            script = typed.replace(/\s+/g, " ") || post.script;
            const problems = checkScript(script ?? "", post.platform, c.terms);
            check(!problems.length, problems.join(". ") + ".");
          }
          const prompt = post.prompt;
          const copy = { ...post.copy, script };
          const file = "drf_" + ulid();
          await tx.execute(
            sql`update licensing.creative set status='failed' where campaign_id=${id} and status='processing' and created_at<now()-interval '6 minutes'`,
          );
          const rows = await tx.execute(
            sql`insert into licensing.creative(id,campaign_id,kind,prompt,platform,post,status)
              values(${file},${id},${kind},${prompt},${target},${JSON.stringify(copy)}::jsonb,'processing') on conflict do nothing returning id`,
          );
          check(rows.length, "A render is already running.");
          const [listing] = await listings(c.listing_id, tx);
          check(listing);
          await audit(tx, a, "generation.started", file);
          return {
            file,
            kind,
            prompt,
            portrait: listing.portrait,
            engine: c.terms.provider,
            options: {
              platform: target,
              script: script ?? undefined,
              title: c.terms.title,
              requestId: file,
              brief: c.terms,
            },
          };
        }
        const file = field("file");
        const submit = op === "submit";
        check(
          submit
            ? !a.creator && a.member.id === a.workspace.reviewerMemberId
            : a.creator && ["approve", "reject"].includes(op),
        );
        check(op !== "approve" || agree);
        const status = submit ? "submitted" : op === "approve" ? "approved" : "rejected";
        const rows =
          await tx.execute(sql`update licensing.creative set status=${status},reviewed_at=now(),reason=${reason}
          where id=${file} and campaign_id=${id} and status=${submit ? "draft" : "submitted"} and fingerprint=${field("hash")} returning id`);
        check(rows.length);
        await audit(tx, a, "draft." + status, file, field("hash"));
      });
      if (job) {
        const bytes = await generate(Buffer.from(job.portrait, "base64"), job.kind, job.prompt, job.engine, job.options).catch(
          (error: unknown) => {
            // Provider errors carry no portrait or key; keep them for the server log only.
            console.error("generation failed", job.file, error instanceof Error ? error.message : error);
            return null;
          },
        );
        const saved = await db.transaction(async (tx) => {
          const [c] = await campaigns(a, id, tx, true);
          const ok = !!c && canDraft(c) && bytes !== null;
          const rows =
            await tx.execute(sql`update licensing.creative set status=${ok ? "draft" : "failed"},media=${ok ? bytes.toString("base64") : null},fingerprint=${ok ? digest(bytes) : null}
            where id=${job.file} and status='processing' returning id`);
          if (rows.length) await audit(tx, a, ok ? "draft.created" : "generation.failed", job.file);
          return ok && rows.length;
        });
        check(saved, "The render failed or permission ended. Check the agreement and provider before retrying.");
      }
    }
  } catch (error) {
    return {
      error: error instanceof Refused ? error.message : "Could not save this change. Refresh and try again.",
    };
  }
  revalidatePath("/", "layout");
  if (destination) redirect(destination);
  return { saved: true as const };
}
