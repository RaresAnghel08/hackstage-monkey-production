import Image from "next/image";
import type { LandingFace } from "@/content/faces";
import type { MaterialState } from "@/content/accounts";
import type { LicenseState } from "@/lib/accounts/license";
import { statusLabel } from "@/lib/accounts/license";
import { Icon, type IconName } from "./icon";

/** architecture.md rule 6 and design-rules.md section 6: on the element itself, never only in a footer. */
export function SimulatedChip({ label = "Simulated" }: { label?: string }) {
  return (
    <span className="ui-chip ui-chip-mist">
      <Icon name="simulated" size={12} />
      {label}
    </span>
  );
}

/** I-9: every generated or synthetic face carries a visible AI label. */
export function AiLabel() {
  return <span className="ui-chip ui-chip-plain">AI-generated</span>;
}

type Tone = "sage" | "butter" | "blush" | "mist";

export function StatusChip({ tone, icon, children }: { tone: Tone; icon: IconName; children: React.ReactNode }) {
  return (
    <span className={`ui-chip ui-chip-${tone}`}>
      <Icon name={icon} size={12} />
      {children}
    </span>
  );
}

export function LicenseChip({ state }: { state: LicenseState }) {
  const map: Record<LicenseState["status"], { tone: Tone; icon: IconName }> = {
    active: { tone: "sage", icon: "license" },
    upcoming: { tone: "mist", icon: "clock" },
    expiring: { tone: "butter", icon: "clock" },
    expired: { tone: "blush", icon: "denied" },
    withdrawn: { tone: "blush", icon: "denied" },
  };
  const { tone, icon } = map[state.status];
  return (
    <StatusChip tone={tone} icon={icon}>
      {statusLabel(state)}
    </StatusChip>
  );
}

export function MaterialChip({ state }: { state: MaterialState }) {
  if (state === "approved") return <StatusChip tone="sage" icon="check">Approved</StatusChip>;
  if (state === "pending") return <StatusChip tone="butter" icon="clock">Waiting for approval</StatusChip>;
  return <StatusChip tone="blush" icon="decline">Declined</StatusChip>;
}

export function FacePortrait({
  face,
  sizes = "(max-width: 720px) 100vw, 300px",
  priority,
  children,
}: {
  face: LandingFace;
  sizes?: string;
  priority?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <span className="ui-face">
      <Image src={face.src} alt={face.alt} fill sizes={sizes} priority={priority} />
      <AiLabel />
      {children}
    </span>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="ui-panel ui-stack ui-gap-12" style={{ alignItems: "flex-start" }}>
      <span className="ui-muted" style={{ color: "var(--fg-subtle)" }}>
        <Icon name={icon} size={32} />
      </span>
      <div className="ui-body-l">{title}</div>
      <p className="ui-muted">{body}</p>
      {action}
    </div>
  );
}
