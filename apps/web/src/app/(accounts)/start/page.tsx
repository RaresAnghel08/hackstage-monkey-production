import type { Metadata } from "next";
import Link from "next/link";
import { SimulatedChip } from "../../_ui/components";
import { Icon } from "../../_ui/icon";

export const metadata: Metadata = { title: "Get started | Statueto" };

export default function StartPage() {
  return (
    <main className="ui-page" style={{ minHeight: "100vh", justifyContent: "center", maxWidth: 960 }}>
      <div className="ui-stack ui-gap-16">
        <Link href="/" className="ui-wordmark">
          Statueto
        </Link>
        <h1 className="ui-display-xl">Who are you here as?</h1>
        <p className="ui-body-l ui-muted ui-measure">Pick one. You can add the other role later from the same account.</p>
      </div>

      <div className="ui-grid-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
        <Link href="/creator/onboarding" className="ui-card ui-stack ui-gap-24" style={{ color: "inherit", textDecoration: "none" }}>
          <span className="ui-avatar ui-avatar-lg" style={{ background: "var(--lavender-100)", color: "var(--lavender-ink)" }}>
            <Icon name="face" size={40} />
          </span>
          <span className="ui-stack ui-gap-8">
            <span className="ui-display-m">I am a creator</span>
            <span className="ui-muted">License your face to brands. You set the rules and approve every material.</span>
          </span>
          <span className="ui-row ui-gap-8" style={{ marginTop: "auto" }}>
            Four short steps <Icon name="chevronRight" size={16} />
          </span>
        </Link>

        <Link href="/business/onboarding" className="ui-card ui-stack ui-gap-24" style={{ color: "inherit", textDecoration: "none" }}>
          <span className="ui-avatar ui-avatar-lg" style={{ background: "var(--apricot-100)", color: "var(--apricot-ink)" }}>
            <Icon name="building" size={40} />
          </span>
          <span className="ui-stack ui-gap-8">
            <span className="ui-display-m">I am a business</span>
            <span className="ui-muted">Find a face, license a clear use and get certified, labeled material.</span>
          </span>
          <span className="ui-row ui-gap-8" style={{ marginTop: "auto" }}>
            Two short steps <Icon name="chevronRight" size={16} />
          </span>
        </Link>
      </div>

      <div className="ui-row ui-gap-8 ui-small ui-muted ui-wrap">
        <SimulatedChip label="Simulated sign-in" />
        Demo accounts only. Every person and company shown is fictional.
      </div>
    </main>
  );
}
