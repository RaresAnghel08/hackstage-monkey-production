import type { Metadata } from "next";
import { COMPANY } from "@/content/accounts";
import { getFlags } from "@/lib/flags";
import { SimulatedChip, StatusChip } from "../../../../_ui/components";
import { Icon } from "../../../../_ui/icon";

export const metadata: Metadata = { title: "Company profile | Statueto" };

export default function CompanyPage() {
  const { simulatedVerification } = getFlags();
  return (
    <main className="ui-page">
      <div className="ui-split" style={{ gap: 80 }}>
        <aside className="ui-stack ui-gap-24" style={{ width: "min(340px, 100%)", flexShrink: 0 }}>
          <span className="ui-avatar ui-avatar-lg" style={{ background: "var(--apricot-100)", color: "var(--apricot-ink)" }}>
            <Icon name="building" size={40} />
          </span>
          <div className="ui-stack ui-gap-8">
            <h1 className="ui-display-l">{COMPANY.name}</h1>
            <p className="ui-muted">{COMPANY.industry} · Bucharest</p>
          </div>
          <div className="ui-row ui-wrap ui-gap-8">
            <StatusChip tone="sage" icon="verified">
              Verified company
            </StatusChip>
            {simulatedVerification && <SimulatedChip label="Simulated check" />}
          </div>
          <p className="ui-small ui-muted">Creators see this check and your company name before they approve a request.</p>
        </aside>

        <div className="ui-main ui-stack ui-gap-40">
          <section className="ui-stack ui-gap-16" aria-labelledby="company-data">
            <span className="ui-label" id="company-data">Company details</span>
            <dl className="ui-dl">
              <div>
                <dt>CUI</dt>
                <dd style={{ fontFamily: "var(--font-mono)" }}>{COMPANY.cui}</dd>
              </div>
              <div>
                <dt>Name</dt>
                <dd>{COMPANY.name}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>{COMPANY.address}</dd>
              </div>
              <div>
                <dt>Industry</dt>
                <dd>{COMPANY.industry}</dd>
              </div>
            </dl>
            <p className="ui-small ui-muted">Filled in from your CUI. Contact us to correct them.</p>
          </section>

          <section className="ui-stack ui-gap-16" aria-labelledby="looking-for">
            <span className="ui-label" id="looking-for">What you look for</span>
            <div className="ui-row ui-wrap ui-gap-8">
              {[...COMPANY.lookingFor, ...COMPANY.channels, ...COMPANY.territories].map((v) => (
                <span key={v} className="ui-pill" style={{ background: "var(--apricot-100)", borderColor: "var(--apricot-200)", color: "var(--apricot-ink)", cursor: "default" }}>
                  {v}
                </span>
              ))}
            </div>
            <p className="ui-small ui-muted">Discover shows the creators who fit these first.</p>
          </section>

          <div className="ui-row ui-wrap ui-gap-12">
            <button type="button" className="ui-btn ui-btn-secondary">
              <Icon name="upload" size={18} /> Upload logo
            </button>
            <span className="ui-small ui-muted">Changes save on their own.</span>
          </div>
        </div>
      </div>
    </main>
  );
}
