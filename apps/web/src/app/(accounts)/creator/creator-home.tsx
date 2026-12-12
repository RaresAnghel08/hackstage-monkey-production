"use client";

import Link from "next/link";
import { useState } from "react";
import { COUNTRIES, OPTIONAL_EXCLUSIONS, ALWAYS_EXCLUDED } from "@/lib/accounts/creator-profile";
import { formatEuro } from "@/content/accounts";
import { SimulatedChip, StatusChip } from "../../_ui/components";
import { Icon } from "../../_ui/icon";
import { readSaved, useIsClient, useSavedRaw } from "../../_ui/use-saved";
import { PROFILE_KEY, type CreatorDraft } from "./onboarding/creator-onboarding";

type SavedProfile = CreatorDraft & { priceMinor: number };

export function CreatorHome({ simulatedVerification, simulatedPayment }: { simulatedVerification: boolean; simulatedPayment: boolean }) {
  const isClient = useIsClient();
  const raw = useSavedRaw(PROFILE_KEY);
  const profile = readSaved<SavedProfile>(raw);
  const [paused, setPaused] = useState(false);
  const [decision, setDecision] = useState<"approved" | "declined" | null>(null);

  if (!isClient) return <main className="ui-page" aria-busy="true" />;

  if (!profile) {
    return (
      <main className="ui-page" style={{ maxWidth: 640 }}>
        <h1 className="ui-display-l">Finish your sign-up first</h1>
        <p className="ui-muted">Your creator page opens after the four short steps.</p>
        <Link href="/creator/onboarding" className="ui-btn ui-btn-primary" style={{ alignSelf: "flex-start" }}>
          Continue sign-up
        </Link>
      </main>
    );
  }

  const country = COUNTRIES.find((c) => c.code === profile.about.country)?.name ?? "";
  const excluded = [
    ...ALWAYS_EXCLUDED.map((x) => x.label),
    ...OPTIONAL_EXCLUSIONS.filter((x) => profile.exclusions.includes(x.id)).map((x) => x.label),
  ];

  return (
    <div className="app-creator">
      <header className="ui-topbar">
        <Link href="/" className="ui-wordmark">
          Statueto
        </Link>
        <span className="ui-row ui-gap-8 ui-small ui-muted">
          <span className="ui-avatar ui-avatar-sm" style={{ background: "var(--lavender-100)", color: "var(--lavender-ink)" }}>
            <Icon name="user" size={16} />
          </span>
          Creator
        </span>
      </header>

      <main className="ui-page" style={{ maxWidth: 880 }}>
        <div className="ui-stack ui-gap-16">
          <h1 className="ui-display-l">{paused ? "New use is paused" : "Your face is live"}</h1>
          <div className="ui-row ui-wrap ui-gap-8">
            <StatusChip tone="sage" icon="verified">Identity verified</StatusChip>
            {simulatedVerification && <SimulatedChip />}
            {paused ? (
              <StatusChip tone="butter" icon="pause">Paused</StatusChip>
            ) : (
              <StatusChip tone="sage" icon="license">Listed in {country}</StatusChip>
            )}
          </div>
        </div>

        <section className="ui-card ui-stack ui-gap-16" aria-labelledby="request-title">
          <div className="ui-row ui-between ui-wrap ui-gap-8">
            <span className="ui-label" id="request-title">Waiting for you</span>
            <SimulatedChip label="Demo request" />
          </div>
          <div className="ui-stack ui-gap-4">
            <span className="ui-body-l">Lumen Studio SRL wants to publish a 15 second TikTok clip</span>
            <span className="ui-small ui-muted">Fashion · Romania · 30 days · 1 material</span>
          </div>
          {decision === null ? (
            <div className="ui-row ui-wrap ui-gap-12">
              <button type="button" className="ui-btn ui-btn-primary ui-btn-lg" onClick={() => setDecision("approved")}>
                <Icon name="check" size={18} /> Approve
              </button>
              <button type="button" className="ui-btn ui-btn-danger ui-btn-lg" onClick={() => setDecision("declined")}>
                <Icon name="decline" size={18} /> Decline
              </button>
            </div>
          ) : decision === "approved" ? (
            <StatusChip tone="sage" icon="check">Approved. The certificate is on its way to the business.</StatusChip>
          ) : (
            <StatusChip tone="blush" icon="decline">Declined. The business cannot use this material.</StatusChip>
          )}
        </section>

        <section className="ui-stack ui-gap-16" aria-labelledby="rules-title">
          <span className="ui-label" id="rules-title">Your rules</span>
          <dl className="ui-dl">
            <div>
              <dt>Starting price</dt>
              <dd className="ui-num">{formatEuro(profile.priceMinor)} per image</dd>
            </div>
            <div>
              <dt>Niches</dt>
              <dd>{profile.niches.join(", ")}</dd>
            </div>
            <div>
              <dt>Never in ads for</dt>
              <dd>{excluded.join(", ")}</dd>
            </div>
            <div>
              <dt>Approval</dt>
              <dd>{profile.approveEach ? "You approve every material" : "Automatic inside your rules"}</dd>
            </div>
          </dl>
          <Link href="/creator/onboarding" className="ui-btn ui-btn-secondary" style={{ alignSelf: "flex-start" }}>
            <Icon name="settings" size={18} /> Change rules
          </Link>
        </section>

        <section className="ui-panel ui-row ui-between ui-wrap ui-gap-16">
          <span className="ui-row ui-gap-12">
            <Icon name="wallet" size={24} />
            <span className="ui-stack">
              <span className="ui-small ui-strong-muted">Earned so far</span>
              <span className="ui-display-m ui-num">{formatEuro(decision === "approved" ? profile.priceMinor : 0)}</span>
            </span>
          </span>
          {simulatedPayment && <SimulatedChip label="Simulated payment" />}
        </section>

        <section className="ui-row ui-between ui-wrap ui-gap-16" style={{ paddingTop: 8, borderTop: "1px solid var(--border)" }}>
          <span className="ui-small ui-muted ui-measure">Pausing hides you from search and blocks new requests. Approved materials keep their license.</span>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setPaused((p) => !p)}>
            <Icon name="pause" size={18} /> {paused ? "Resume" : "Pause new use"}
          </button>
        </section>
      </main>
    </div>
  );
}
