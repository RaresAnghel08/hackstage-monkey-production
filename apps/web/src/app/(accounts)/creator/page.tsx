import { SavedModel } from "./saved-model";
import { scanVault } from "./model/vault";
import { Inbox } from "../campaigns/inbox";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { flags } from "@/lib/flags";
import { loadCreator } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";
import { CREATOR_MILESTONE_LABEL } from "@/server/accounts/onboarding";
import { Bar, Checklist, SimulatedChip, StatusChip } from "../ui";

export default async function CreatorHome() {
  const { user, db } = await requireAccount("creator", "/creator");
  const { state, profile } = await loadCreator(db, user.id, user.emailVerified);
  const ready = state.milestones.capture;
  const modelReady = ready && profile.modelStatus === "ready";
  const readyAt = profile.modelReadyAt?.toISOString().slice(0, 10);

  const path = [
    { label: "Confirm it's you", note: "30 sec", done: ready },
    { label: "Add 3 photos", note: "Scan or upload", done: modelReady },
    { label: "Generate your model", note: "One click", done: modelReady },
  ];

  return (
    <>
      <Bar signedIn area="/creator" current="home" />
      <main className="acct-main acct-home creator">
        <h1>{profile.displayName ? `Hello, ${profile.displayName}` : "Welcome to Statueto"}</h1>
        {modelReady ? (
          <SavedModel vault={scanVault(user.id)} readyAt={readyAt} />
        ) : <>
          <p className="lead">Create your model asset in a few minutes. Nothing is visible to brands until you choose to publish.</p>

          <section className="acct-card-tint model-hero" aria-labelledby="model-title">
            <div className="model-hero-head">
              <span className="model-hero-icon" aria-hidden="true"><Icon name="scanFace" size={24} /></span>
              <div>
                <h2 id="model-title">Create your model asset</h2>
                <p className="model-hero-sub">
                  Three photos of your face, then one click to generate.
                </p>
              </div>
            </div>

            <ol className="model-path" aria-label="Steps to your model">
              {path.map((p, i) => (
                <li key={p.label} className={p.done ? "done" : undefined}>
                  <span className="n" aria-hidden="true">{p.done ? <Icon name="check" size={14} /> : i + 1}</span>
                  <span>{p.label}<span className="muted">{p.note}</span>{p.done ? <span className="acct-sr-only"> (done)</span> : null}</span>
                </li>
              ))}
            </ol>

            <div className="form-actions">
              <Link className="btn" href="/become-a-model"><Icon name="camera" size={20} />Scan with camera</Link>
              <Link className="btn secondary" href="/creator/model"><Icon name="upload" size={20} />Upload 3 photos</Link>
            </div>
            {!ready ? <p className="model-hero-note">First a 30-second check: you are 18 or older, it is your own face and you may submit it.</p> : null}
          </section>
        </>}

        <Inbox />
        <Checklist state={state} base="/creator" unlockLabel={(m) => CREATOR_MILESTONE_LABEL[m]} />

        <section className="acct-status" aria-labelledby="status-title">
          <h2 id="status-title">Status</h2>
          <div className="chips">
            <StatusChip label="Email" value={user.emailVerified ? "verified" : "not confirmed"} />
            <StatusChip label="Model" value={modelReady ? "ready" : "none"} />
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
