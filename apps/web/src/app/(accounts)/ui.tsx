import Link from "next/link";
import { Icon, type IconName } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import type { OnboardingState, Step } from "@/server/accounts/onboarding";
import { SignOut } from "./forms";

type Area = "/creator" | "/business";

export function Bar({ signedIn, area, current }: { signedIn: boolean; area?: Area; current?: "home" | "profile" }) {
  return (
    <header className="acct-bar">
      <Link href="/" className="brand" aria-label="Statueto home"><Logo size={24} />Statueto</Link>
      {signedIn ? (
        <nav className="acct-nav" aria-label="Account">
          {area ? (
            <>
              <Link href={area} aria-current={current === "home" ? "page" : undefined}><Icon name="home" size={20} /><span className="acct-nav-label">Home</span></Link>
              <Link href={`${area}/profile`} aria-current={current === "profile" ? "page" : undefined}>
                <Icon name={area === "/creator" ? "user" : "building"} size={20} /><span className="acct-nav-label">Profile</span>
              </Link>
            </>
          ) : null}
          <SignOut />
        </nav>
      ) : <Link href="/signin">Sign in</Link>}
    </header>
  );
}

type Tone = "sage" | "butter" | "blush" | "mist";

export function Chip({ tone, icon, children }: { tone: Tone; icon?: IconName; children: React.ReactNode }) {
  return <span className={`chip ${tone}`}>{icon ? <Icon name={icon} size={14} /> : null}{children}</span>;
}

export function SimulatedChip() {
  return <Chip tone="mist" icon="flask">Simulated</Chip>;
}

export function StatusChip({ label, value }: { label: string; value: string }) {
  const tone: Tone = value === "passed" || value === "verified" || value === "published" || value === "ready" ? "sage" : value === "failed" ? "blush" : value === "pending" || value === "not confirmed" ? "butter" : "mist";
  const icon: IconName | undefined = tone === "sage" ? "shieldCheck" : tone === "butter" ? "clock" : undefined;
  return <Chip tone={tone} icon={icon}>{label}: {value.replaceAll("_", " ")}</Chip>;
}

export function FlowArt({ tone = "neutral" }: { tone?: "neutral" | "creator" | "brand" }) {
  return (
    <div className={`acct-art ${tone}`} aria-hidden="true">
      <div className="acct-art-orbit" />
      <div className="acct-art-portrait" />
      <span className="acct-art-tile acct-art-tile-top"><Icon name={tone === "brand" ? "search" : "scanFace"} size={24} /></span>
      <span className="acct-art-tile acct-art-tile-bottom"><Icon name="shieldCheck" size={20} /></span>
    </div>
  );
}

export function AccountFlow({ tone = "neutral", title, description, progress, children, hideArt }: {
  tone?: "neutral" | "creator" | "brand";
  title: string;
  description: React.ReactNode;
  progress?: React.ReactNode;
  children: React.ReactNode;
  hideArt?: boolean;
}) {
  return (
    <main className={`acct-main acct-flow ${tone}`}>
      <div className="acct-flow-side">
        {hideArt ? null : <FlowArt tone={tone} />}
        {progress}
      </div>
      <div className="acct-flow-content">
        <h1>{title}</h1>
        <p className="lead">{description}</p>
        {children}
      </div>
    </main>
  );
}

/** "2 of 4 required steps" with a bar. Optional extras are counted separately and never hold anyone back. */
export function ProgressMeter<Id extends string, M extends string>({ state }: { state: OnboardingState<Id, M> }) {
  const { done, total, optionalDone, optionalTotal } = state.progress;
  const pct = total ? Math.round((done / total) * 100) : 100;
  return (
    <div className="acct-meter">
      <div className="acct-meter-head">
        <p className="acct-meter-count">{done} of {total} required steps</p>
        {optionalTotal ? <p className="muted">{optionalDone} of {optionalTotal} optional</p> : null}
      </div>
      <div className="acct-meter-track" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${done} of ${total} required steps done`}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const STEP_ICON: Record<string, IconName> = {
  email: "mail", about: "user", consent: "scanFace", verification: "shieldCheck", profile: "pencil", payout: "wallet",
  workspace: "building", representative: "shieldCheck", reviewer: "users",
};

function stepChip<Id extends string, M extends string>(step: Step<Id, M>, labelOf: (id: Id) => string) {
  if (step.status === "done") return <Chip tone="sage" icon="check">Done</Chip>;
  if (step.status === "later") return <Chip tone="mist" icon="clock">Coming later</Chip>;
  if (step.status === "blocked") return <span className="acct-row-hint"><Icon name="lock" size={14} /> After {labelOf(step.blockedBy[0]!).toLowerCase()}</span>;
  return step.estimate ? <span className="acct-row-hint"><Icon name="clock" size={14} /> {step.estimate}</span> : null;
}

/** One checklist row: icon, label, why we ask, what it unlocks, status, and a link to the step. */
export function ChecklistRow<Id extends string, M extends string>({ step, base, unlockLabel, labelOf }: {
  step: Step<Id, M>;
  base: Area;
  unlockLabel: (m: M) => string;
  labelOf: (id: Id) => string;
}) {
  const href = `${base}/onboarding?step=${step.id}`;
  const actionable = step.status === "todo" || (step.status === "done" && step.id !== "email");
  return (
    <li className={`acct-row ${step.status}`}>
      <span className="acct-row-icon" aria-hidden="true"><Icon name={step.status === "done" ? "check" : STEP_ICON[step.id] ?? "circle"} size={20} /></span>
      <div className="acct-row-body">
        <p className="acct-row-title">
          {actionable ? <Link href={href}>{step.label}</Link> : step.label}
          {step.status === "done" ? <span className="acct-sr-only"> (done)</span> : null}
        </p>
        <p className="acct-row-why">{step.why}</p>
        {step.unlocks && step.status !== "done" ? <p className="acct-row-unlocks">Needed to: {unlockLabel(step.unlocks).toLowerCase()}</p> : null}
      </div>
      <div className="acct-row-side">
        {stepChip(step, labelOf)}
        {step.status === "todo" ? <Link className="btn secondary small" href={href}>Start</Link> : null}
      </div>
    </li>
  );
}

/** The home checklist, grouped: do next, waiting on another step, optional, done. */
export function Checklist<Id extends string, M extends string>({ state, base, unlockLabel }: {
  state: OnboardingState<Id, M>;
  base: Area;
  unlockLabel: (m: M) => string;
}) {
  const labelOf = (id: Id) => state.steps.find((s) => s.id === id)?.label ?? id;
  const groups: [string, Step<Id, M>[]][] = [
    ["To get started", state.steps.filter((s) => !s.optional && s.stage === "start" && s.status !== "done")],
    ["Before you publish", state.steps.filter((s) => !s.optional && s.stage === "publish" && s.status !== "done")],
    ["Optional", state.steps.filter((s) => s.optional && s.status !== "done")],
    ["Done", state.steps.filter((s) => s.status === "done")],
  ];
  return (
    <div className="acct-checklist">
      {groups.filter(([, steps]) => steps.length).map(([title, steps]) => (
        <section key={title} aria-label={title}>
          <h3 className="acct-group">{title}</h3>
          <ul>{steps.map((s) => <ChecklistRow key={s.id} step={s} base={base} unlockLabel={unlockLabel} labelOf={labelOf} />)}</ul>
        </section>
      ))}
    </div>
  );
}

/** What each milestone needs, as a row of status chips. */
export function MilestoneChips<M extends string>({ milestones, labels }: { milestones: Record<M, boolean>; labels: Record<M, string> }) {
  return (
    <div className="chips">
      {(Object.keys(labels) as M[]).map((m) => milestones[m]
        ? <Chip key={m} tone="sage" icon="check">{labels[m]}</Chip>
        : <Chip key={m} tone="mist" icon="lock">{labels[m]}: not yet</Chip>)}
    </div>
  );
}

/** Onboarding sidebar: progress plus every step, each one a link when it can be opened. */
export function StepList<Id extends string, M extends string>({ state, base, active }: { state: OnboardingState<Id, M>; base: Area; active: Id }) {
  return (
    <nav className="acct-progress" aria-label="Setup progress">
      <ProgressMeter state={state} />
      <ol className="steps">
        {state.steps.map((s) => {
          const open = s.status === "todo" || (s.status === "done" && s.id !== "email");
          const body = (
            <>
              <span className="n" aria-hidden="true">
                {s.status === "done" ? <Icon name="check" size={14} /> : s.status === "blocked" || s.status === "later" ? <Icon name="lock" size={12} /> : <Icon name={STEP_ICON[s.id] ?? "circle"} size={14} />}
              </span>
              <span>
                {s.label}{s.optional ? <span className="muted"> · optional</span> : null}
                <span className="acct-sr-only"> ({s.status === "todo" ? "to do" : s.status === "later" ? "coming later" : s.status})</span>
              </span>
            </>
          );
          return (
            <li key={s.id} className={`${s.status}${s.id === active ? " current" : ""}`} aria-current={s.id === active ? "step" : undefined}>
              {open && s.id !== active ? <Link href={`${base}/onboarding?step=${s.id}`}>{body}</Link> : body}
            </li>
          );
        })}
      </ol>
      <Link href={base} className="acct-back"><Icon name="chevronLeft" size={16} /> Back to home</Link>
    </nav>
  );
}

/** Short "why we ask" note under a step form. */
export function WhyNote({ children }: { children: React.ReactNode }) {
  return <p className="acct-why"><Icon name="shieldCheck" size={16} /><span>{children}</span></p>;
}
