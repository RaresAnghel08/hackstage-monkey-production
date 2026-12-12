import Link from "next/link";
import { redirect } from "next/navigation";
import { flags } from "@/lib/flags";
import { safeNext } from "@/lib/safe-next";
import { loadBrand } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";
import type { BrandStepId } from "@/server/accounts/onboarding";
import { brandCompanyAction, brandProfileStepAction, brandReviewerAction, brandVerifyAction } from "../../actions";
import { ActionForm } from "../../forms";
import { AccountFlow, Bar, SimulatedChip, StepList, WhyNote } from "../../ui";
import { BrandExtrasFields } from "../fields";

const IDS: BrandStepId[] = ["email", "workspace", "representative", "reviewer", "profile"];

export default async function BrandOnboarding({ searchParams }: { searchParams: Promise<{ step?: string; next?: string }> }) {
  const sp = await searchParams;
  const { user, db } = await requireAccount("brand", "/business/onboarding");
  const { state, workspace, member } = await loadBrand(db, user.id, user.emailVerified);
  const next = safeNext(sp.next);

  const asked = IDS.includes(sp.step as BrandStepId) ? (sp.step as BrandStepId) : null;
  const id = asked ?? state.next;
  if (!id) redirect(next ?? "/business");
  const step = state.steps.find((s) => s.id === id)!;
  const owner = member.role === "owner";

  const later = <Link href={next ?? "/business"} className="btn-link">{step.optional ? "Skip for now" : "Do this later"}</Link>;
  const hidden = next ? <input type="hidden" name="next" value={next} /> : null;
  const prereq = step.blockedBy[0] ? state.steps.find((s) => s.id === step.blockedBy[0]) : undefined;

  return (
    <>
      <Bar signedIn area="/business" />
      <AccountFlow
        tone="brand"
        hideArt
        title={step.label}
        description={step.why}
        progress={<StepList state={state} base="/business" active={id} />}
      >
        <section className="acct-panel">
          {!owner && id !== "email" ? (
            <p className="muted">Only the workspace owner can change this. Ask them to finish it.</p>
          ) : step.status === "blocked" && prereq ? (
            <>
              <p className="muted">{step.blocker}</p>
              <p>This step opens after <strong>{prereq.label.toLowerCase()}</strong>.</p>
              <div className="form-actions">
                <Link className="btn" href={`/business/onboarding?step=${prereq.id}`}>Go to {prereq.label.toLowerCase()}</Link>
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
          ) : id === "workspace" ? (
            <ActionForm action={brandCompanyAction} submit="Save and continue" secondary={later}>
              {hidden}
              <label htmlFor="name">Company name</label>
              <input id="name" name="name" type="text" defaultValue={workspace.name} required autoComplete="organization" />
              <label htmlFor="cui">CUI</label>
              <input id="cui" name="cui" type="text" defaultValue={workspace.cui ?? ""} placeholder="RO18547290" required />
              <label htmlFor="endClient">End client (the advertiser)</label>
              <input id="endClient" name="endClient" type="text" defaultValue={workspace.endClient ?? ""} required />
              <WhyNote>We check the CUI digits before saving. If you are an agency, the end client is the brand the ads are for.</WhyNote>
            </ActionForm>
          ) : id === "representative" ? (
            step.status === "done" ? <p>{workspace.representativeName ?? "Your representative"} is verified. {flags.simulatedVerification ? <SimulatedChip /> : null}</p> : (
              <>
                <p className="muted">Someone who can sign for {workspace.name}. {flags.simulatedVerification ? <SimulatedChip /> : null}</p>
                <ActionForm action={brandVerifyAction} submit={flags.simulatedVerification ? "Run simulated check" : "Verification unavailable"} disabled={!flags.simulatedVerification} secondary={later}>
                  {hidden}
                  <label htmlFor="representative">Representative name</label>
                  <input id="representative" name="representative" type="text" required />
                  <WhyNote>The verification provider keeps the documents. We store only the result and a reference.</WhyNote>
                </ActionForm>
              </>
            )
          ) : id === "reviewer" ? (
            step.status === "done" ? <p>You review drafts before they go to the creator.</p> : (
              <ActionForm action={brandReviewerAction} submit="I will review drafts" secondary={later}>
                {hidden}
                <p className="muted">For now you are the reviewer. Inviting teammates comes later.</p>
              </ActionForm>
            )
          ) : (
            <ActionForm action={brandProfileStepAction} submit="Save" secondary={later}>
              {hidden}
              <BrandExtrasFields workspace={workspace} />
            </ActionForm>
          )}
        </section>
      </AccountFlow>
    </>
  );
}
