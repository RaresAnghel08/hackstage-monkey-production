import Link from "next/link";
import { notFound } from "next/navigation";
import { agreement, formats, products, scenes } from "@policy";
import { provider } from "@generation";
import { listings } from "@/server/licensing/store";
import { requireAccount } from "@/server/accounts/session";
import { loadBrand } from "@/server/accounts/service";
import { Bar, SimulatedChip } from "../../../ui";
import { Agree, Command, Options } from "../../../campaigns/controls";

export default async function Request({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, db } = await requireAccount("brand", "/business/request/" + id);
  const { workspace: w, state, member } = await loadBrand(db, user.id, user.emailVerified);
  const [l] = await listings(id);
  if (!l) notFound();
  const engine = provider();
  return (
    <>
      <Bar signedIn area="/business" />
      <main className="acct-main brand deals">
        <h1>Request {l.name}</h1>
        <section className="acct-panel">
          <div className="deal-portrait">
            {/* eslint-disable-next-line @next/next/no-img-element -- published thumbnail */}
            <img alt={l.name} src={"data:image/jpeg;base64," + l.portrait} />
            <div>
              <h2>€{l.fee / 100} per campaign</h2>
              {l.channel} · {l.territory} · 30 days
            </div>
          </div>
          {!state.milestones.request || member.role !== "owner" ? (
            <p>
              A workspace owner with a confirmed email and company details can request a face.{" "}
              <Link href="/business">Open setup</Link>
            </p>
          ) : engine === "unavailable" ? (
            <p>Generation is unavailable. Check your provider configuration.</p>
          ) : (
            <Command op="request" id={id} submit="Send inquiry">
              <p>
                {w.name} · {w.cui} · Advertiser {w.endClient} · <Link href="/business/profile">Edit profile</Link>
              </p>
              <input type="hidden" name="company" value={w.name} />
              <input type="hidden" name="client" value={w.endClient ?? ""} />
              <input type="hidden" name="cui" value={w.cui ?? ""} />
              <input type="hidden" name="engine" value={engine} />
              <label>
                Campaign name
                <input type="text" name="title" required minLength={2} maxLength={100} />
              </label>
              <Options name="product" label="Product category" values={products} />
              <Options name="scene" label="Creative direction" values={scenes} />
              <Options name="format" label="Media" values={formats} />
              <p>
                {engine === "mock" ? (
                  <>
                    <SimulatedChip /> Local previews only
                  </>
                ) : (
                  "fal.ai · FLUX Kontext images and Kling 2.1 videos. The portrait and scene prompt go to fal.ai."
                )}
              </p>
              <p className="deal-terms">{agreement}</p>
              <Agree>I represent this brand and agree to these terms.</Agree>
            </Command>
          )}
        </section>
      </main>
    </>
  );
}
