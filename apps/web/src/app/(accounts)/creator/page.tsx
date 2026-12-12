import Link from "next/link";
import { Icon } from "@/components/Icon";
import { flags } from "@/lib/flags";
import { CREATOR_MILESTONE_LABEL } from "@/server/accounts/onboarding";
import { loadCreator } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";
import { Bar, Checklist, MilestoneChips, ProgressMeter, SimulatedChip, StatusChip } from "../ui";

export default async function CreatorHome() {
  const { user, db } = await requireAccount("creator", "/creator");
  const { state, profile } = await loadCreator(db, user.id, user.emailVerified);
  const next = state.steps.find((s) => s.id === state.next);

  return (
    <>
      <Bar signedIn area="/creator" current="home" />
      <main className="acct-main acct-home creator">
        <h1>{profile.displayName ? `Hello, ${profile.displayName}` : "Welcome to Statueto"}</h1>
        <p className="lead">
          {state.complete
            ? "Your account is ready. Capture your face, review a private preview, then decide whether to publish."
            : "Set up at your own pace. Each step says why we ask and what it unlocks. Nothing is visible to brands until you publish."}
        </p>

        <section className="acct-card-tint" aria-labelledby="progress-title">
          <h2 id="progress-title" className="acct-sr-only">Setup progress</h2>
          <ProgressMeter state={state} />
          <MilestoneChips milestones={state.milestones} labels={CREATOR_MILESTONE_LABEL} />
          <div className="form-actions">
            {state.milestones.capture ? (
              <Link className="btn" href="/become-a-model"><Icon name="camera" size={20} />Capture your face</Link>
            ) : next ? (
              <Link className="btn" href={`/creator/onboarding?step=${next.id}`}>Continue: {next.label.toLowerCase()}</Link>
            ) : null}
            {state.milestones.capture && next ? <Link className="btn-link" href={`/creator/onboarding?step=${next.id}`}>Next step: {next.label.toLowerCase()}</Link> : null}
          </div>
        </section>

        <Checklist state={state} base="/creator" unlockLabel={(m) => CREATOR_MILESTONE_LABEL[m]} />

        <section className="acct-status" aria-labelledby="status-title">
          <h2 id="status-title">Status</h2>
          <div className="chips">
            <StatusChip label="Email" value={user.emailVerified ? "verified" : "not confirmed"} />
            <StatusChip label="Verification" value={profile.verificationStatus} />
            <StatusChip label="Listing" value={profile.listingStatus} />
            <StatusChip label="Payout" value={profile.payoutStatus} />
            {flags.simulatedVerification ? <SimulatedChip /> : null}
          </div>
        </section>
      </main>
    </>
  );
}
