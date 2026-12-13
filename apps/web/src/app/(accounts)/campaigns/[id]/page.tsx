import Link from "next/link";
import { notFound } from "next/navigation";
import { actor, campaigns, gallery, matches, listings } from "@/server/licensing/store";
import { canDraft, canView } from "@policy";
import {
  PLATFORMS,
  SCRIPT_MAX_CHARS,
  STUDIO,
  defaultScript,
  platformsFor,
  provider,
  providerLabel,
} from "@generation";
import { Bar, SimulatedChip, StatusChip } from "../../ui";
import { Agree, Command } from "../controls";
import { Refresh } from "../refresh";
import { CopyPost } from "../copy-post";

// Presenter clips wait for the provider inside the server action (ADR 0015).
export const maxDuration = 300;
const platformLabel = (id: string | null) => PLATFORMS.find((p) => p.id === id)?.label ?? null;

const date = (v: string) => new Date(v).toISOString().slice(0, 16).replace("T", " ") + " UTC";
function Reason({ label }: { label: string }) {
  return (
    <label>
      {label}
      <input type="text" name="reason" minLength={3} maxLength={500} required />
    </label>
  );
}
export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await actor();
  if (!a) notFound();
  const [c] = await campaigns(a, id);
  if (!c) notFound();
  const [listing] = c.active ? await listings(c.listing_id) : [];
  const t = c.terms;
  const owner = a.creator;
  const area = owner ? "/creator" : "/business";
  const active = canDraft(c);
  const visible = canView(c, owner, matches(a, c));
  const files = visible ? await gallery(c) : [];
  return (
    <>
      <Bar signedIn area={area} />
      <main className={"acct-main deals " + (owner ? "creator" : "brand")}>
        <Refresh />
        <Link href={area + "#campaigns"}>All campaigns</Link>
        <h1>{t.title}</h1>
        <p className="lead">
          {t.company} × {t.creator}
        </p>
        <StatusChip
          label="Agreement"
          value={!c.active ? "paused" : c.status === "accepted" && !active ? "expired" : c.status}
        />
        {t.simulated && <SimulatedChip />}
        {c.reason && <p className="deal-terms">{c.reason}</p>}
        <section className="acct-panel">
          <div className="deal-portrait">
            {/* eslint-disable-next-line @next/next/no-img-element -- immutable public listing */}
            {listing && <img alt={t.creator} src={"data:image/jpeg;base64," + listing.portrait} />}
            <div>
              <h2>Campaign agreement</h2>
              <a href={"/api/agreements/" + id} download>
                Save agreement record
              </a>
            </div>
          </div>
          <dl className="acct-dl">
            <dt>Company</dt>
            <dd>
              {t.company} · {t.cui} · {t.industry} {t.website}
            </dd>
            <dt>Advertiser</dt>
            <dd>{t.advertiser}</dd>
            <dt>Creative</dt>
            <dd>
              {t.product} · {t.scene} · {t.format === "both" ? "Image and video" : t.format} · No product claims
            </dd>
            <dt>Usage</dt>
            <dd>
              {t.channel} · {t.territory} · €{t.fee / 100}
            </dd>
            <dt>Generator</dt>
            <dd>
              {providerLabel(t.provider)}
            </dd>
            <dt>Brand agreed</dt>
            <dd>{date(c.created_at)}</dd>
            {c.decided_at && (
              <>
                <dt>Decision</dt>
                <dd>{date(c.decided_at)}</dd>
              </>
            )}
            {c.decided_at && ["accepted", "suspended"].includes(c.status) && (
              <>
                <dt>Ends</dt>
                <dd>{date(new Date(Date.parse(c.decided_at) + 30 * 86400000).toISOString())}</dd>
              </>
            )}
            {c.suspended_at && (
              <>
                <dt>Suspended</dt>
                <dd>{date(c.suspended_at)}</dd>
              </>
            )}
          </dl>
          <p className="deal-terms">{t.agreement}</p>
          <details>
            <summary>Agreement and portrait identifiers</summary>
            <code>
              {id} · {c.listing_id} · SHA-256 {t.fingerprint}
            </code>
          </details>
          {c.status === "pending" &&
            (owner ? (
              <>
                {c.active && (
                  <Command id={id} op="accept" submit="Accept inquiry">
                    <Agree>I agree to this scope and authorize private generation with the named provider.</Agree>
                  </Command>
                )}
                <details>
                  <summary>Decline inquiry</summary>
                  <Command id={id} op="decline" submit="Decline">
                    <label>
                      Note to brand (optional)
                      <input name="reason" type="text" maxLength={500} />
                    </label>
                  </Command>
                </details>
              </>
            ) : (
              a.member.role === "owner" && <Command id={id} op="cancel" submit="Cancel inquiry" />
            ))}
          {owner && c.status === "accepted" && (
            <details>
              <summary>Suspend campaign</summary>
              <Command id={id} op="suspend" submit="Suspend use">
                <Reason label="Reason shared with brand" />
              </Command>
            </details>
          )}
        </section>
        {active &&
          !owner &&
          (!visible ? (
            <p className="deal-terms">
              Check your company details, representative and reviewer. <Link href="/business">Open setup</Link>
            </p>
          ) : (
            a.member.role === "owner" && (
              <section className="acct-panel">
                <h2>Generate private drafts</h2>
                <p>
                  {t.provider === "mock"
                    ? "Simulated · Uses the portrait for a still or a short zoom clip."
                    : "Each generation sends the portrait and approved scene to the provider and can incur charges. " +
                      providerLabel(t.provider) +
                      "."}
                </p>
                <p className="muted">
                  Pick the social placement. The draft is cropped to its format and comes with a caption, hashtags and
                  the AI disclosure the platform asks for.
                </p>
                {provider() !== t.provider ? (
                  <p>This agreement’s provider is unavailable.</p>
                ) : (
                  <div className="deal-buttons">
                    {(t.format === "both" ? ["image", "video"] : [t.format]).map((kind) => (
                      <Command key={kind} id={id} op="generate" submit={"Generate " + kind}>
                        <input type="hidden" name="kind" value={kind} />
                        <label>
                          {kind === "video" ? "Video placement" : "Image placement"}
                          <select name="platform" required>
                            {platformsFor(t.format, t.channel)
                              .filter((p) => p.kind === kind)
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label} · {p.aspect}
                                </option>
                              ))}
                          </select>
                        </label>
                        {kind === "video" && t.provider === STUDIO && (
                          <label>
                            Presenter script (third person, no claims, starts with the AI disclosure)
                            <textarea
                              name="script"
                              rows={3}
                              maxLength={SCRIPT_MAX_CHARS}
                              defaultValue={defaultScript(t)}
                              required
                            />
                          </label>
                        )}
                      </Command>
                    ))}
                  </div>
                )}
              </section>
            )
          ))}
        {visible && (
          <section className="acct-panel">
            <h2>Shared gallery · {files.length}</h2>
            {!files.length && <p className="muted">Generated files will appear here for both parties.</p>}
            {files.map((f) => (
              <article className="deal-file" key={f.id}>
                {f.fingerprint &&
                  (f.kind === "video" ? (
                    <video controls controlsList="nodownload" playsInline src={"/api/creative/" + f.id} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- private authenticated response
                    <img alt="AI campaign draft" src={"/api/creative/" + f.id} />
                  ))}
                <div>
                  <StatusChip label={platformLabel(f.platform) ?? f.kind} value={f.status} />
                  <p>{date(f.created_at)}</p>
                  {f.post ? (
                    <CopyPost post={f.post} ready={f.status === "approved"} />
                  ) : (
                    <p className="muted">{f.prompt}</p>
                  )}
                  {f.fingerprint && (
                    <details>
                      <summary>File details</summary>
                      <code>
                        {f.id} · SHA-256 {f.fingerprint}
                      </code>
                      {f.reviewed_at && <p>{date(f.reviewed_at)}</p>}
                    </details>
                  )}
                  {f.reason && <p>{f.reason}</p>}
                  {active && !owner && f.status === "draft" && a.member.id === a.workspace.reviewerMemberId && (
                    <Command id={id} op="submit" file={f.id} hash={f.fingerprint!} submit="Submit for approval" />
                  )}
                  {active && owner && f.status === "submitted" && (
                    <>
                      <Command id={id} op="approve" file={f.id} hash={f.fingerprint!} submit="Approve file">
                        <Agree>I approve this exact file under the agreement above.</Agree>
                      </Command>
                      <details>
                        <summary>Reject file</summary>
                        <Command id={id} op="reject" file={f.id} hash={f.fingerprint!} submit="Reject file">
                          <Reason label="What needs to change?" />
                        </Command>
                      </details>
                    </>
                  )}
                  {owner && f.fingerprint && (
                    <details>
                      <summary>Report file</summary>
                      <Command id={id} op="report" file={f.id} submit="Report and suspend">
                        <Reason label="Describe the issue to the brand" />
                        <p className="muted">Records a dispute and blocks the brand from this entire campaign.</p>
                      </Command>
                    </details>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}
      </main>
    </>
  );
}
