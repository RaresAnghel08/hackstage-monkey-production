import { Inbox } from "../campaigns/inbox";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { flags } from "@/lib/flags";
import { BRAND_MILESTONE_LABEL } from "@/server/accounts/onboarding";
import { loadBrand } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";
import { Bar, Checklist, MilestoneChips, ProgressMeter, SimulatedChip, StatusChip } from "../ui";

export default async function BusinessHome() {
  const { user, db } = await requireAccount("brand", "/business");
  const { state, workspace } = await loadBrand(db, user.id, user.emailVerified);
  const next = state.steps.find((s) => s.id === state.next);

  return (
    <>
      <Bar signedIn area="/business" current="home" />
      <main className="acct-main acct-home brand">
        <h1>{workspace.name || "Your brand workspace"}</h1>
        <p className="lead">
          {state.complete
            ? "Workspace ready. Search the catalog, request a scoped use and draft once the creator agrees."
            : "Browse the catalog now. Finish the steps below when you are ready to request a face or use one commercially."}
        </p>

        <section className="acct-card-tint" aria-labelledby="progress-title">
          <h2 id="progress-title" className="acct-sr-only">Setup progress</h2>
          <ProgressMeter state={state} />
          <MilestoneChips milestones={state.milestones} labels={BRAND_MILESTONE_LABEL} />
          <div className="form-actions">
            {next ? <Link className="btn" href={`/business/onboarding?step=${next.id}`}>Continue: {next.label.toLowerCase()}</Link> : null}
            <Link className={next ? "btn-link" : "btn"} href="/marketplace"><Icon name="search" size={20} />Browse the catalog</Link>
          </div>
        </section>

        <Inbox />
        <Checklist state={state} base="/business" unlockLabel={(m) => BRAND_MILESTONE_LABEL[m]} />

        <section className="acct-status" aria-labelledby="status-title">
          <h2 id="status-title">Status</h2>
          <div className="chips">
            <StatusChip label="Email" value={user.emailVerified ? "verified" : "not confirmed"} />
            <StatusChip label="Representative" value={workspace.representativeStatus} />
            {flags.simulatedVerification ? <SimulatedChip /> : null}
          </div>
        </section>
      </main>
    </>
  );
}
