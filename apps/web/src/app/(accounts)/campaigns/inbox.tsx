import { Refresh } from "./refresh";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { actor, campaigns } from "@/server/licensing/store";
import { canDraft } from "@policy";
import { Command } from "./controls";
import { StatusChip } from "../ui";

export async function Inbox() {
  const a = await actor();
  if (!a) return null;
  const rows = await campaigns(a);
  const [listing] = a.creator
    ? await getDb().execute<{ id: string }>(
        sql`select id from marketplace.listing where creator_id=${a.profile.id} and active`,
      )
    : [];
  return (
    <section className="acct-panel deals" id="campaigns">
      <Refresh />
      <h2>{a.creator ? "Inquiries and campaigns" : "Campaigns and drafts"}</h2>
      {listing && (
        <Command op="pause" id={listing.id} submit="Pause listing">
          <p className="muted">Pausing hides this portrait and stops brand access to all its campaigns.</p>
        </Command>
      )}
      {!rows.length && (
        <p className="muted">
          {a.creator
            ? "Publish a portrait in your model studio to receive requests."
            : "Choose a published model to start a campaign."}
        </p>
      )}
      {rows.map((c) => (
        <Link className="deal-row" key={c.id} href={"/campaigns/" + c.id}>
          <span>
            <strong>{c.terms.title}</strong>
            <br />
            {a.creator ? c.terms.company : c.terms.creator} · {c.terms.format}
          </span>
          <StatusChip
            label="Use"
            value={!c.active ? "paused" : c.status === "accepted" && !canDraft(c) ? "expired" : c.status}
          />
        </Link>
      ))}
      <Link className="btn secondary" href={a.creator ? "/creator/model" : "/marketplace"}>
        {a.creator ? "Model studio" : "Find a model"}
      </Link>
    </section>
  );
}
