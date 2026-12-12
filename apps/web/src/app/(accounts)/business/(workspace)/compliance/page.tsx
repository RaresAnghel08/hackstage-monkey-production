import type { Metadata } from "next";
import Link from "next/link";
import { CREATORS, DENIALS, LICENSES, MATERIALS, formatDate } from "@/content/accounts";
import { MaterialChip, SimulatedChip } from "../../../../_ui/components";
import { Icon } from "../../../../_ui/icon";

export const metadata: Metadata = { title: "Compliance | Statueto" };

function creatorName(licenseId: string) {
  const license = LICENSES.find((l) => l.id === licenseId);
  return CREATORS.find((c) => c.id === license?.creatorId)?.name ?? "";
}

export default function CompliancePage() {
  const approved = MATERIALS.filter((m) => m.state === "approved");
  const rows = [...MATERIALS].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <main className="ui-page">
      <div className="ui-page-head">
        <div className="ui-stack ui-gap-8">
          <h1 className="ui-display-l">Compliance</h1>
          <p className="ui-muted ui-measure">Every approved material leaves labeled and with a certificate. The evidence file is ready for your legal team.</p>
        </div>
        <span className="ui-row ui-gap-8">
          <SimulatedChip />
          <button type="button" className="ui-btn ui-btn-primary">
            <Icon name="download" size={18} /> Download evidence
          </button>
        </span>
      </div>

      <div className="ui-grid-3">
        <div className="ui-panel ui-stack ui-gap-8" style={{ padding: 24 }}>
          <span className="ui-small ui-strong-muted">Labeled as AI-generated</span>
          <span className="ui-display-l ui-num">
            {approved.length} of {approved.length}
          </span>
        </div>
        <div className="ui-panel ui-stack ui-gap-8" style={{ padding: 24 }}>
          <span className="ui-small ui-strong-muted">Certificates with QR</span>
          <span className="ui-display-l ui-num">{approved.filter((m) => m.certificateId).length}</span>
        </div>
        <div className="ui-panel ui-stack ui-gap-8" style={{ padding: 24 }}>
          <span className="ui-small ui-strong-muted">Requests blocked by rules</span>
          <span className="ui-display-l ui-num">{DENIALS.length}</span>
        </div>
      </div>

      {DENIALS.map((d) => (
        <div key={d.id} className="ui-row ui-wrap ui-gap-16" style={{ alignItems: "flex-start", padding: "20px 24px", borderRadius: "var(--radius-card)", background: "var(--blush-100)", border: "1px solid var(--blush-200)" }}>
          <span className="ui-avatar ui-avatar-sm" style={{ background: "var(--surface)", color: "var(--status-danger)" }}>
            <Icon name="denied" size={18} />
          </span>
          <div className="ui-stack ui-gap-4" style={{ flex: 1, minWidth: 240 }}>
            <span>{d.summary}</span>
            <span className="ui-small ui-strong-muted">{d.reason}</span>
            <span className="ui-mono ui-strong-muted">{d.code}</span>
          </div>
          <Link href="/business/discover" className="ui-btn ui-btn-secondary">
            Find another face
          </Link>
        </div>
      ))}

      <section className="ui-stack ui-gap-12" aria-labelledby="certs-title">
        <h2 id="certs-title" className="ui-label" style={{ margin: 0 }}>
          Materials and certificates
        </h2>
        <div className="ui-table-box">
          <table className="ui-table">
            <thead>
              <tr className="ui-label">
                <th scope="col">Material</th>
                <th scope="col">Creator</th>
                <th scope="col">License</th>
                <th scope="col">Date</th>
                <th scope="col">State</th>
                <th scope="col">
                  <span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
                    Certificate
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td>{m.title}</td>
                  <td className="ui-muted">{creatorName(m.licenseId)}</td>
                  <td className="ui-mono ui-muted">{m.licenseId}</td>
                  <td className="ui-muted ui-num">{formatDate(m.createdAt)}</td>
                  <td>
                    <MaterialChip state={m.state} />
                  </td>
                  <td>
                    {m.certificateId ? (
                      <button type="button" className="ui-icon-btn" aria-label={`Show QR certificate for ${m.title}`} title="QR certificate">
                        <Icon name="qr" size={18} />
                      </button>
                    ) : (
                      <span className="ui-caption" style={{ color: "var(--fg-subtle)" }}>
                        none yet
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="ui-row ui-gap-8 ui-small ui-muted">
        <Icon name="info" size={16} />
        EU AI Act, article 50: labeling is the duty of the company that publishes. Statueto adds the label for you.
      </div>
    </main>
  );
}
