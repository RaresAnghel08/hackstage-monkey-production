import Link from "next/link";
import { redirect } from "next/navigation";
import { flags } from "@/lib/flags";
import { safeNext } from "@/lib/safe-next";
import { loadCreator } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";
import { CONSENT_VERSION, type CreatorStepId } from "@/server/accounts/onboarding";
import { LANGUAGES, splitCodes, LANGUAGE_CODES } from "@/server/accounts/profile-options";
import { creatorAboutAction, creatorConsentAction, creatorProfileStepAction, creatorVerifyAction } from "../../actions";
import { ActionForm } from "../../forms";
import { AccountFlow, Bar, SimulatedChip, StepList, WhyNote } from "../../ui";

const IDS: CreatorStepId[] = ["email", "about", "consent", "verification", "profile", "payout"];

export default async function CreatorOnboarding({ searchParams }: { searchParams: Promise<{ step?: string; next?: string }> }) {
  const sp = await searchParams;
  const { user, db } = await requireAccount("creator", "/creator/onboarding");
  const { state, profile } = await loadCreator(db, user.id, user.emailVerified);
  const next = safeNext(sp.next);

  const asked = IDS.includes(sp.step as CreatorStepId) ? (sp.step as CreatorStepId) : null;
  const id = asked ?? state.next;
  if (!id) redirect(next ?? "/creator");
  const step = state.steps.find((s) => s.id === id)!;

  const later = (
    <Link href={next ?? "/creator"} className="btn-link">{step.optional ? "Skip for now" : "Do this later"}</Link>
  );
  const hidden = next ? <input type="hidden" name="next" value={next} /> : null;
  const prereq = step.blockedBy[0] ? state.steps.find((s) => s.id === step.blockedBy[0]) : undefined;

  return (
    <>
      <Bar signedIn area="/creator" />
      <AccountFlow
        tone="creator"
        hideArt
        title={step.label}
        description={step.why}
        progress={<StepList state={state} base="/creator" active={id} />}
      >
        <section className="acct-panel">
          {next === "/become-a-model" ? (
            <p className="acct-note">Two quick steps before you capture your face: <strong>About you</strong> and <strong>your likeness and permission</strong>.</p>
          ) : null}

          {step.status === "blocked" && prereq ? (
            <>
              <p className="muted">{step.blocker}</p>
              <p>This step opens after <strong>{prereq.label.toLowerCase()}</strong>.</p>
              <div className="form-actions">
                <Link className="btn" href={`/creator/onboarding?step=${prereq.id}${next ? `&next=${encodeURIComponent(next)}` : ""}`}>Go to {prereq.label.toLowerCase()}</Link>
                {later}
              </div>
            </>
          ) : id === "email" ? (
            step.status === "done" ? <p>Your email {user.email} is confirmed.</p> : (
              <>
                <p className="muted">We sent a link to {user.email}. Open it, then reload this page.</p>
                <div className="form-actions">{later}</div>
              </>
            )
          ) : id === "about" ? (
            <ActionForm action={creatorAboutAction} submit="Save and continue" secondary={later}>
              {hidden}
              <label htmlFor="displayName">Name shown to brands</label>
              <input id="displayName" name="displayName" type="text" defaultValue={profile.displayName ?? ""} required autoComplete="name" />
              <label htmlFor="city">City</label>
              <input id="city" name="city" type="text" defaultValue={profile.city ?? ""} required autoComplete="address-level2" />
              <div className="check">
                <input id="adult" name="adult" type="checkbox" defaultChecked={profile.adultConfirmedAt !== null} />
                <label htmlFor="adult">I am 18 or older.</label>
              </div>
              <WhyNote>We keep only that you confirmed 18+ and when. Not your date of birth.</WhyNote>
            </ActionForm>
          ) : id === "consent" ? (
            step.status === "done" ? (
              <p>You confirmed version {CONSENT_VERSION}. Nothing is published without a separate opt-in later.</p>
            ) : (
              <ActionForm action={creatorConsentAction} submit="Confirm and continue" secondary={later}>
                {hidden}
                <p className="muted">Version {CONSENT_VERSION}.</p>
                <div className="check"><input id="owns" name="owns" type="checkbox" /><label htmlFor="owns">The face I will submit is my own.</label></div>
                <div className="check"><input id="permission" name="permission" type="checkbox" /><label htmlFor="permission">I have permission to submit it and license its use.</label></div>
                <WhyNote>Your captures stay private. Brands see nothing until you verify, review a preview and choose to publish.</WhyNote>
              </ActionForm>
            )
          ) : id === "verification" ? (
            step.status === "done" ? <p>Your identity is verified. {flags.simulatedVerification ? <SimulatedChip /> : null}</p> : (
              <>
                <p className="muted">{step.blocker} {flags.simulatedVerification ? <SimulatedChip /> : null}</p>
                <ActionForm action={creatorVerifyAction} submit={flags.simulatedVerification ? "Run simulated check" : "Verification unavailable"} disabled={!flags.simulatedVerification} secondary={later}>
                  {hidden}
                  <WhyNote>The verification provider keeps the documents. We store only the result and a reference.</WhyNote>
                </ActionForm>
              </>
            )
          ) : id === "profile" ? (
            <ActionForm action={creatorProfileStepAction} submit="Save" secondary={later}>
              {hidden}
              <label htmlFor="bio">Short bio <span className="muted">· optional</span></label>
              <textarea id="bio" name="bio" maxLength={280} rows={4} defaultValue={profile.bio ?? ""} placeholder="Warm on camera, at ease with lifestyle and product spots." />
              <fieldset>
                <legend>Languages you can perform in</legend>
                <div className="acct-options">
                  {LANGUAGES.map(([code, name]) => (
                    <label key={code} className="acct-option">
                      <input type="checkbox" name="languages" value={code} defaultChecked={splitCodes(profile.languages, LANGUAGE_CODES).includes(code)} />
                      {name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="muted">More details live on your <Link href="/creator/profile">profile</Link>.</p>
            </ActionForm>
          ) : (
            <>
              <p className="muted">Payouts are not available yet. You will add a payout method before your first paid license.</p>
              <div className="form-actions"><Link href="/creator" className="btn-link">Back to home</Link></div>
            </>
          )}
        </section>
      </AccountFlow>
    </>
  );
}
