"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { COMPANY } from "@/content/accounts";
import { NICHES } from "@/lib/accounts/creator-profile";
import { isValidCui } from "@/lib/accounts/cui";
import { SimulatedChip } from "../../../_ui/components";
import { Icon } from "../../../_ui/icon";
import { readSaved, useIsClient, useSavedRaw, writeSaved } from "../../../_ui/use-saved";

export const BUSINESS_KEY = "statueto.business.v1";

const CHANNELS = ["Instagram", "TikTok", "YouTube", "Facebook"] as const;
const TERRITORIES = ["Romania", "Moldova", "European Union", "Worldwide"] as const;

export interface BusinessDraft {
  step: number;
  cui: string;
  found: boolean;
  lookingFor: string[];
  channels: string[];
  territories: string[];
}

const EMPTY: BusinessDraft = { step: 0, cui: "", found: false, lookingFor: [], channels: [], territories: ["Romania"] };

function toggle(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function BusinessOnboarding() {
  const isClient = useIsClient();
  const raw = useSavedRaw(BUSINESS_KEY);
  if (!isClient) return <main className="ui-onboarding" aria-busy="true" />;
  return <Steps initial={{ ...EMPTY, ...readSaved<BusinessDraft>(raw) }} />;
}

function Steps({ initial }: { initial: BusinessDraft }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [cuiError, setCuiError] = useState<string>();

  function update(patch: Partial<BusinessDraft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    writeSaved(BUSINESS_KEY, next);
  }

  function lookUp() {
    if (!isValidCui(draft.cui)) {
      setCuiError("That CUI does not look right. Check the digits and try again.");
      return;
    }
    setCuiError(undefined);
    update({ found: true });
  }

  const ready = draft.lookingFor.length > 0 && draft.channels.length > 0 && draft.territories.length > 0;

  return (
    <main className="ui-onboarding app-brand" style={{ maxWidth: 560 }}>
      <div className="ui-row ui-between">
        {draft.step === 0 ? (
          <Link href="/start" className="ui-btn ui-btn-ghost ui-btn-sm">
            <Icon name="chevronLeft" size={16} /> Back
          </Link>
        ) : (
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => update({ step: 0 })}>
            <Icon name="chevronLeft" size={16} /> Back
          </button>
        )}
        <span className="ui-small ui-muted ui-num">Step {draft.step + 1} of 2</span>
      </div>
      <div className="ui-steps" aria-hidden="true">
        <span data-done="true" />
        <span data-done={draft.step === 1} />
      </div>

      {draft.step === 0 ? (
        <>
          <div className="ui-stack ui-gap-8">
            <h1 className="ui-display-m">Your company</h1>
            <p className="ui-small ui-muted">Only the tax ID. We fill in the rest.</p>
          </div>
          <label className="ui-field">
            CUI
            <span className="ui-row ui-gap-8">
              <input
                className="ui-input"
                style={{ fontFamily: "var(--font-mono)" }}
                placeholder={`For example ${COMPANY.cui}`}
                value={draft.cui}
                aria-invalid={Boolean(cuiError)}
                onChange={(e) => update({ cui: e.target.value, found: false })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") lookUp();
                }}
              />
              <button type="button" className="ui-btn ui-btn-secondary" onClick={lookUp}>
                <Icon name="search" size={18} /> Find
              </button>
            </span>
            {cuiError && (
              <span className="ui-error">
                <Icon name="warning" size={16} />
                {cuiError}
              </span>
            )}
          </label>

          {draft.found && (
            <div className="ui-stack ui-gap-12">
              <div className="ui-row ui-between">
                <span className="ui-label">From the company registry</span>
                <SimulatedChip label="Simulated lookup" />
              </div>
              <dl className="ui-dl">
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
            </div>
          )}

          <div className="ui-onboarding-foot">
            <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block" disabled={!draft.found} onClick={() => update({ step: 1 })}>
              Continue
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="ui-stack ui-gap-8">
            <h1 className="ui-display-m">What are you looking for?</h1>
            <p className="ui-small ui-muted">Discover shows the faces that fit first. Change it any time.</p>
          </div>
          <PillGroup label="Niches" options={NICHES} selected={draft.lookingFor} onToggle={(v) => update({ lookingFor: toggle(draft.lookingFor, v) })} />
          <PillGroup label="Where you publish" options={CHANNELS} selected={draft.channels} onToggle={(v) => update({ channels: toggle(draft.channels, v) })} />
          <PillGroup label="Where it runs" options={TERRITORIES} selected={draft.territories} onToggle={(v) => update({ territories: toggle(draft.territories, v) })} />
          <div className="ui-onboarding-foot">
            <button
              type="button"
              className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block"
              disabled={!ready}
              onClick={() => {
                writeSaved(BUSINESS_KEY, { ...draft, done: true });
                router.push("/business");
              }}
            >
              Open my library
            </button>
            <span className="ui-caption ui-muted" style={{ textAlign: "center" }}>
              Pick at least one in each group. Saved as you go.
            </span>
          </div>
        </>
      )}
    </main>
  );
}

function PillGroup({ label, options, selected, onToggle }: { label: string; options: readonly string[]; selected: readonly string[]; onToggle: (v: string) => void }) {
  return (
    <div className="ui-stack ui-gap-8" role="group" aria-label={label}>
      <span className="ui-small ui-muted">{label}</span>
      <div className="ui-row ui-wrap ui-gap-8">
        {options.map((o) => (
          <button key={o} type="button" className="ui-pill" aria-pressed={selected.includes(o)} onClick={() => onToggle(o)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
