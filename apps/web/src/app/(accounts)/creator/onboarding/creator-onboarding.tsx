"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ALWAYS_EXCLUDED,
  CONTENT_TYPES,
  COUNTRIES,
  DEFAULT_EXCLUSIONS,
  MIN_NICHES,
  NICHES,
  OPTIONAL_EXCLUSIONS,
  PLATFORMS,
  SEXES,
  continentOf,
  parsePriceMinor,
  suggestContentTypes,
  suggestNiches,
  validateAboutYou,
  validateNiches,
  type AboutYou,
  type AboutYouErrors,
  type ContentTypeId,
  type ExclusionId,
  type PlatformId,
} from "@/lib/accounts/creator-profile";
import { SimulatedChip, StatusChip } from "../../../_ui/components";
import { Icon } from "../../../_ui/icon";
import { readSaved, useIsClient, useSavedRaw, writeSaved } from "../../../_ui/use-saved";

export const DRAFT_KEY = "statueto.creator.onboarding.v1";
export const PROFILE_KEY = "statueto.creator.profile.v1";

export interface CreatorDraft {
  step: number;
  about: AboutYou;
  postsOnline: "yes" | "no" | "";
  connected: PlatformId[];
  contentTypes: ContentTypeId[];
  niches: string[];
  exclusions: ExclusionId[];
  price: string;
  approveEach: boolean;
  verified: boolean;
  consent: boolean;
}

const EMPTY: CreatorDraft = {
  step: 0,
  about: { birthYear: "", sex: "", country: "" },
  postsOnline: "",
  connected: [],
  contentTypes: [],
  niches: [],
  exclusions: [...DEFAULT_EXCLUSIONS],
  price: "150",
  approveEach: true,
  verified: false,
  consent: false,
};

/** Mock follower counts for the simulated platform connection. */
const MOCK_FOLLOWERS: Record<PlatformId, string> = { instagram: "48K", tiktok: "120K", youtube: "9K", facebook: "3K" };

const TITLES = ["Tell us about you", "Do you already post online?", "Which niches fit you?", "Your face, your rules"];

function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function CreatorOnboarding({ simulatedVerification }: { simulatedVerification: boolean }) {
  const isClient = useIsClient();
  const raw = useSavedRaw(DRAFT_KEY);
  if (!isClient) return <main className="ui-onboarding" aria-busy="true" />;
  return <Wizard initial={{ ...EMPTY, ...readSaved<CreatorDraft>(raw) }} simulatedVerification={simulatedVerification} />;
}

function Wizard({ initial, simulatedVerification }: { initial: CreatorDraft; simulatedVerification: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = useState<CreatorDraft>(initial);
  const [errors, setErrors] = useState<AboutYouErrors>({});

  function update(patch: Partial<CreatorDraft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    writeSaved(DRAFT_KEY, next);
  }

  const step = draft.step;
  const nicheError = validateNiches(draft.niches);
  const priceMinor = parsePriceMinor(draft.price);
  const canFinish = draft.verified && draft.consent && priceMinor !== undefined;

  function next() {
    if (step === 0) {
      const found = validateAboutYou(draft.about, new Date());
      setErrors(found);
      if (Object.keys(found).length > 0) return;
    }
    if (step === 1 && draft.niches.length === 0) {
      update({ step: 2, niches: suggestNiches(draft.connected) });
      return;
    }
    update({ step: Math.min(step + 1, 3) });
  }

  function finish() {
    if (!canFinish || priceMinor === undefined) return;
    writeSaved(PROFILE_KEY, { ...draft, priceMinor, finishedAt: new Date().toISOString() });
    router.push("/creator");
  }

  function connect(p: PlatformId) {
    const connected = toggle(draft.connected, p);
    const suggested = suggestContentTypes(connected);
    update({ connected, contentTypes: Array.from(new Set([...draft.contentTypes, ...suggested])) });
  }

  return (
    <main className="ui-onboarding app-creator">
      <div className="ui-row ui-between">
        {step > 0 ? (
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => update({ step: step - 1 })}>
            <Icon name="chevronLeft" size={16} /> Back
          </button>
        ) : (
          <Link href="/start" className="ui-btn ui-btn-ghost ui-btn-sm">
            <Icon name="chevronLeft" size={16} /> Back
          </Link>
        )}
        <span className="ui-small ui-muted ui-num">Step {step + 1} of 4</span>
      </div>

      <div className="ui-steps" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} data-done={i <= step} />
        ))}
      </div>

      <h1 className="ui-display-m">{TITLES[step]}</h1>

      {step === 0 && (
        <div className="ui-stack ui-gap-24">
          <label className="ui-field">
            Year you were born
            <input
              className="ui-input ui-num"
              inputMode="numeric"
              autoComplete="bday-year"
              placeholder="1999"
              maxLength={4}
              value={draft.about.birthYear}
              aria-invalid={Boolean(errors.birthYear)}
              onChange={(e) => update({ about: { ...draft.about, birthYear: e.target.value } })}
            />
            {errors.birthYear && <FieldError text={errors.birthYear} />}
          </label>

          <div className="ui-field" role="group" aria-label="Sex">
            Sex
            <div className="ui-tabs ui-tabs-fill" role="radiogroup">
              {SEXES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={draft.about.sex === s.id}
                  className="ui-tab"
                  onClick={() => update({ about: { ...draft.about, sex: s.id } })}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {errors.sex && <FieldError text={errors.sex} />}
          </div>

          <label className="ui-field">
            Country
            <select
              className="ui-input"
              value={draft.about.country}
              aria-invalid={Boolean(errors.country)}
              onChange={(e) => update({ about: { ...draft.about, country: e.target.value } })}
            >
              <option value="">Choose your country</option>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            {errors.country && <FieldError text={errors.country} />}
          </label>

          {continentOf(draft.about.country) && (
            <div className="ui-row ui-gap-8 ui-small ui-muted">
              <Icon name="info" size={16} />
              <span>
                Continent: <span style={{ color: "var(--fg)" }}>{continentOf(draft.about.country)}</span>, from your country
              </span>
            </div>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="ui-stack ui-gap-24">
          <div className="ui-tabs ui-tabs-fill" role="radiogroup" aria-label="Do you already post online?">
            <button type="button" role="radio" aria-checked={draft.postsOnline === "yes"} className="ui-tab" onClick={() => update({ postsOnline: "yes" })}>
              Yes
            </button>
            <button type="button" role="radio" aria-checked={draft.postsOnline === "no"} className="ui-tab" onClick={() => update({ postsOnline: "no", connected: [] })}>
              Not yet
            </button>
          </div>

          {draft.postsOnline === "yes" && (
            <div className="ui-stack">
              <div className="ui-row ui-between" style={{ paddingBottom: 8 }}>
                <span className="ui-label">Connect your accounts</span>
                {draft.connected.length > 0 && <SimulatedChip />}
              </div>
              {PLATFORMS.map((p) => {
                const on = draft.connected.includes(p.id);
                return (
                  <div key={p.id} className="ui-row ui-between" style={{ padding: "12px 0", borderTop: "1px solid var(--border)" }}>
                    <span className="ui-stack">
                      <span>{p.label}</span>
                      {on && <span className="ui-caption ui-muted">{MOCK_FOLLOWERS[p.id]} followers</span>}
                    </span>
                    {on ? (
                      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => connect(p.id)} aria-label={`Disconnect ${p.label}`}>
                        <StatusChip tone="sage" icon="check">
                          Connected
                        </StatusChip>
                      </button>
                    ) : (
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => connect(p.id)} aria-label={`Connect ${p.label}`}>
                        Connect
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {draft.postsOnline !== "" && (
            <div className="ui-stack ui-gap-8">
              <span className="ui-small ui-muted">
                {draft.postsOnline === "yes" ? "What you post (from your accounts, change it if needed)" : "What would you like to post?"}
              </span>
              <div className="ui-row ui-wrap ui-gap-8">
                {CONTENT_TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="ui-pill"
                    aria-pressed={draft.contentTypes.includes(t.id)}
                    onClick={() => update({ contentTypes: toggle(draft.contentTypes, t.id) })}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="ui-small ui-muted">Linking accounts is optional. It never changes your rank in search.</p>
        </div>
      )}

      {step === 2 && (
        <div className="ui-stack ui-gap-24">
          <p className="ui-small ui-muted">Pick {MIN_NICHES} or more. Businesses find you by them.</p>
          <div className="ui-row ui-wrap ui-gap-8">
            {NICHES.map((n) => (
              <button key={n} type="button" className="ui-pill" aria-pressed={draft.niches.includes(n)} onClick={() => update({ niches: toggle(draft.niches, n) })}>
                {n}
              </button>
            ))}
          </div>
          {draft.connected.length > 0 && suggestNiches(draft.connected).length > 0 && (
            <div className="ui-row ui-gap-8 ui-small ui-muted">
              <Icon name="info" size={16} />
              <span>We picked {new Intl.ListFormat("en", { type: "conjunction" }).format(suggestNiches(draft.connected))} from your accounts.</span>
            </div>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="ui-stack ui-gap-24">
          <div className="ui-tint-creator ui-row ui-gap-12" style={{ padding: 16 }}>
            <span className="ui-avatar" style={{ background: "var(--surface)", color: "var(--lavender-ink)" }}>
              <Icon name="face" />
            </span>
            <span className="ui-stack" style={{ flex: 1 }}>
              <span>Confirm it is you</span>
              <span className="ui-caption ui-strong-muted">A selfie, then a 2 minute guided capture</span>
            </span>
            {draft.verified ? (
              <span className="ui-stack ui-gap-4" style={{ alignItems: "flex-end" }}>
                <StatusChip tone="sage" icon="verified">
                  Verified
                </StatusChip>
                {simulatedVerification && <SimulatedChip />}
              </span>
            ) : (
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => update({ verified: true })}>
                <Icon name="camera" size={16} /> Start
              </button>
            )}
          </div>

          <div className="ui-stack ui-gap-8">
            <span className="ui-small ui-muted">Never show me in ads for</span>
            <div className="ui-row ui-wrap ui-gap-8">
              {ALWAYS_EXCLUDED.map((x) => (
                <button key={x.id} type="button" className="ui-pill" aria-pressed="true" disabled aria-label={`${x.label}, always blocked`}>
                  <Icon name="denied" size={14} /> {x.label}
                </button>
              ))}
              {OPTIONAL_EXCLUSIONS.map((x) => (
                <button key={x.id} type="button" className="ui-pill" aria-pressed={draft.exclusions.includes(x.id)} onClick={() => update({ exclusions: toggle(draft.exclusions, x.id) })}>
                  {x.label}
                </button>
              ))}
            </div>
            <span className="ui-caption ui-muted">The first three are blocked for everyone. Requests that break your rules are refused before you see them.</span>
          </div>

          <div className="ui-stack">
            <label className="ui-row ui-between ui-gap-16" style={{ padding: "12px 0", borderTop: "1px solid var(--border)" }}>
              <span>Starting price per image</span>
              <span className="ui-row ui-gap-8">
                <input
                  className="ui-input ui-num"
                  style={{ width: 96, textAlign: "right" }}
                  inputMode="numeric"
                  value={draft.price}
                  aria-invalid={priceMinor === undefined}
                  onChange={(e) => update({ price: e.target.value })}
                />
                €
              </span>
            </label>
            {priceMinor === undefined && <FieldError text="Enter a whole number of euros, 10 or more." />}
            <div className="ui-row ui-between" style={{ padding: "12px 0", borderTop: "1px solid var(--border)", borderBottom: "1px solid var(--border)" }}>
              <span id="approve-each">I approve every material</span>
              <button type="button" role="switch" className="ui-switch" aria-checked={draft.approveEach} aria-labelledby="approve-each" onClick={() => update({ approveEach: !draft.approveEach })} />
            </div>
          </div>

          <label className="ui-row ui-gap-12 ui-small" style={{ alignItems: "flex-start" }}>
            <input type="checkbox" checked={draft.consent} onChange={(e) => update({ consent: e.target.checked })} style={{ width: 20, height: 20, marginTop: 1, accentColor: "var(--fg)" }} />
            <span>I am the person in these photos, I am 18 or older, and I agree to license my face under these rules. I can pause or withdraw at any time.</span>
          </label>
        </div>
      )}

      <div className="ui-onboarding-foot">
        {step < 3 ? (
          <button
            type="button"
            className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block"
            onClick={next}
            disabled={(step === 1 && draft.postsOnline === "") || (step === 2 && nicheError !== undefined)}
          >
            {step === 2 && nicheError ? `Pick ${MIN_NICHES} or more · ${draft.niches.length} chosen` : "Continue"}
          </button>
        ) : (
          <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block" onClick={finish} disabled={!canFinish}>
            Sign and finish
          </button>
        )}
        <span className="ui-caption ui-muted" style={{ textAlign: "center" }}>
          Saved as you go. You can change everything later.
        </span>
      </div>
    </main>
  );
}

function FieldError({ text }: { text: string }) {
  return (
    <span className="ui-error">
      <Icon name="warning" size={16} />
      {text}
    </span>
  );
}
