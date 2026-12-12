import { provider } from "@generation";
import Link from "next/link";
import { flags } from "@/lib/flags";
import { listWorkspaceMembers, loadBrand } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";
import { brandCompanyProfileAction, brandProfileAction } from "../../actions";
import { ActionForm } from "../../forms";
import { Bar, Chip, ProgressMeter, SimulatedChip, StatusChip } from "../../ui";
import { BrandExtrasFields } from "../fields";

const ROLE = { owner: "Owner", reviewer: "Reviewer", member: "Member" } as const;

export default async function BusinessProfile() {
  const { user, db } = await requireAccount("brand", "/business/profile");
  const { state, workspace, member } = await loadBrand(db, user.id, user.emailVerified);
  const members = await listWorkspaceMembers(db, workspace.id);
  const owner = member.role === "owner";

  return (
    <>
      <Bar signedIn area="/business" current="profile" />
      <main className="acct-main acct-profile brand">
        <h1>Workspace profile</h1>
        <p className="lead">{owner ? "Requests include your company, CUI, advertiser, website and industry. Your billing email stays private." : "Only the workspace owner can change these details."}</p>

        <div className="acct-profile-grid">
          <div className="acct-profile-main">
            <section className="acct-panel" aria-labelledby="company">
              <h2 id="company">Company</h2>
              {owner ? (
                <ActionForm action={brandCompanyProfileAction} submit="Save company">
                  <label htmlFor="name">Company name</label>
                  <input id="name" name="name" type="text" defaultValue={workspace.name} readOnly={workspace.representativeStatus==="passed"} required autoComplete="organization" />
                  <label htmlFor="cui">CUI</label>
                  <input id="cui" name="cui" type="text" defaultValue={workspace.cui ?? ""} placeholder="RO18547290" required />
                  <label htmlFor="endClient">End client (the advertiser)</label>
                  <input id="endClient" name="endClient" type="text" defaultValue={workspace.endClient ?? ""} required />
                </ActionForm>
              ) : (
                <dl className="acct-dl">
                  <dt>Company</dt><dd>{workspace.name || "Not set"}</dd>
                  <dt>CUI</dt><dd>{workspace.cui ?? "Not set"}</dd>
                  <dt>End client</dt><dd>{workspace.endClient ?? "Not set"}</dd>
                </dl>
              )}
            </section>

            <section className="acct-panel" aria-labelledby="extras">
              <h2 id="extras">About the workspace <span className="muted">· optional</span></h2>
              {owner ? (
                <ActionForm action={brandProfileAction} submit="Save details">
                  <BrandExtrasFields workspace={workspace} />
                </ActionForm>
              ) : <BrandExtrasFields workspace={workspace} disabled />}
            </section>
          </div>

          <aside className="acct-profile-side">
            <section className="acct-panel" aria-labelledby="setup">
              <h2 id="setup">Setup</h2>
              <ProgressMeter state={state} />
              <p className="muted"><Link href="/business">See the checklist</Link></p>
            </section>

            <section className="acct-panel" aria-labelledby="generation">
              <h2 id="generation">Campaign generation</h2>
              {provider()==="mock" ? <p><SimulatedChip /> Local stills and motion previews</p> : <p>{provider()==="fal" ? "fal.ai · FLUX Kontext and Kling 2.1" : "Provider unavailable"}</p>}
              <p className="muted">Company name and CUI lock after verification. Changing advertisers blocks campaigns for the previous advertiser. Existing agreements keep the original terms.</p>
              <Link href="/business#campaigns">View campaigns</Link>
            </section>
            <section className="acct-panel" aria-labelledby="team">
              <h2 id="team">Team</h2>
              <table>
                <thead><tr><th scope="col">Member</th><th scope="col">Role</th></tr></thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td>{m.userId === user.id ? `You (${user.email})` : "Teammate"}</td>
                      <td>{ROLE[m.role as keyof typeof ROLE] ?? m.role}{workspace.reviewerMemberId === m.id ? " · reviews drafts" : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted">Inviting teammates comes later.</p>
            </section>

            <section className="acct-panel" aria-labelledby="verification">
              <h2 id="verification">Verification</h2>
              <dl className="acct-dl">
                <dt>Representative</dt>
                <dd>{workspace.representativeName ?? (owner ? <Link href="/business/onboarding?step=representative">Not verified yet</Link> : "Not verified yet")}</dd>
              </dl>
              <div className="chips">
                <StatusChip label="Representative" value={workspace.representativeStatus} />
                {flags.simulatedVerification ? <SimulatedChip /> : null}
              </div>
            </section>

            <section className="acct-panel" aria-labelledby="account">
              <h2 id="account">Account</h2>
              <dl className="acct-dl">
                <dt>Email</dt>
                <dd>{user.email} {user.emailVerified ? <Chip tone="sage" icon="check">Confirmed</Chip> : <Chip tone="butter" icon="clock">Not confirmed</Chip>}</dd>
                <dt>Account type</dt><dd>Brand</dd>
                <dt>Workspace ID</dt><dd><code>{workspace.id}</code></dd>
              </dl>
            </section>
          </aside>
        </div>
      </main>
    </>
  );
}
