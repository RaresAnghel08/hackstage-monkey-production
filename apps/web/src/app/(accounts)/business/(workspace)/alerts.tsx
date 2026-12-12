import Link from "next/link";
import type { AlertKind, BrandAlert } from "@/content/accounts";
import { SimulatedChip } from "../../../_ui/components";
import { Icon, type IconName } from "../../../_ui/icon";

const LOOK: Record<AlertKind, { icon: IconName; bg: string; fg: string }> = {
  withdrawn: { icon: "denied", bg: "var(--blush-100)", fg: "var(--status-danger)" },
  expiring: { icon: "clock", bg: "var(--butter-100)", fg: "var(--butter-ink)" },
  approved: { icon: "check", bg: "var(--sage-100)", fg: "var(--sage-ink)" },
  unlicensed_use: { icon: "warning", bg: "var(--mist-100)", fg: "var(--mist-ink)" },
};

function ago(iso: string, now: Date): string {
  const hours = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 3_600_000));
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** The registered company's alerts. Used in the library and in the top bar popover. */
export function AlertList({ alerts, companyName, now }: { alerts: readonly BrandAlert[]; companyName: string; now: Date }) {
  return (
    <div className="ui-stack ui-gap-20" style={{ gap: 20 }}>
      <div className="ui-row ui-between ui-gap-8">
        <span className="ui-row ui-gap-8">
          <Icon name="bell" />
          <span className="ui-body-l">Alerts</span>
        </span>
        <span className="ui-small ui-muted">for {companyName}</span>
      </div>
      {alerts.map((a) => {
        const look = LOOK[a.kind];
        return (
          <div key={a.id} className="ui-alert">
            <span className="ui-avatar ui-avatar-sm" style={{ background: look.bg, color: look.fg }}>
              <Icon name={look.icon} size={16} />
            </span>
            <div className="ui-stack ui-gap-4" style={{ minWidth: 0 }}>
              <span>{a.title}</span>
              {a.body && <span className="ui-small ui-muted">{a.body}</span>}
              <span className="ui-row ui-wrap ui-gap-8">
                <span className="ui-caption" style={{ color: "var(--fg-subtle)" }}>
                  {ago(a.at, now)}
                </span>
                {a.simulated && <SimulatedChip />}
              </span>
              {a.href && a.action && (
                <Link href={a.href} className="ui-btn ui-btn-secondary ui-btn-sm" style={{ alignSelf: "flex-start", marginTop: 4 }}>
                  {a.action}
                </Link>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
