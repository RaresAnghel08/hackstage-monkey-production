import Link from "next/link";
import { flags } from "@/lib/flags";
import { CONSENT_VERSION } from "@/server/accounts/onboarding";
import { COUNTRIES, LANGUAGES, LANGUAGE_CODES, splitCodes } from "@/server/accounts/profile-options";
import { loadCreator } from "@/server/accounts/service";
import { requireAccount } from "@/server/accounts/session";
import { creatorProfileAction } from "../../actions";
import { ActionForm } from "../../forms";
import { Bar, Chip, ProgressMeter, SimulatedChip, StatusChip } from "../../ui";

const fmt = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function CreatorProfile() {
  const { user, db } = await requireAccount("creator", "/creator/profile");
  const { state, profile, data } = await loadCreator(db, user.id, user.emailVerified);
  const langs = splitCodes(profile.languages, LANGUAGE_CODES);
  const consentOk = state.steps.find((s) => s.id === "consent")?.status === "done";

  return (
    <>
      <Bar signedIn area="/creator" current="profile" />
      <main className="acct-main acct-profile creator">
        <h1>Your profile</h1>
        <p className="lead">Private to you. Brands see these details only on a listing you choose to publish.</p>

        <div className="acct-profile-grid">
          <section className="acct-panel" aria-labelledby="details">
            <h2 id="details">Details</h2>
            <ActionForm action={creatorProfileAction} submit="Save changes">
              <label htmlFor="displayName">Name shown to brands</label>
              <input id="displayName" name="displayName" type="text" defaultValue={profile.displayName ?? ""} autoComplete="name" />
              <label htmlFor="city">City</label>
              <input id="city" name="city" type="text" defaultValue={profile.city ?? ""} autoComplete="address-level2" />
              <label htmlFor="countryCode">Country</label>
              <select id="countryCode" name="countryCode" defaultValue={profile.countryCode ?? ""}>
                <option value="">Choose one</option>
                {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </select>
              <label htmlFor="bio">Short bio</label>
              <textarea id="bio" name="bio" maxLength={280} rows={4} defaultValue={profile.bio ?? ""} placeholder="Warm on camera, at ease with lifestyle and product spots." />
              <p className="muted">Up to 280 characters.</p>
              <fieldset>
                <legend>Languages you can perform in</legend>
                <div className="acct-options">
                  {LANGUAGES.map(([code, name]) => (
                    <label key={code} className="acct-option"><input type="checkbox" name="languages" value={code} defaultChecked={langs.includes(code)} />{name}</label>
                  ))}
                </div>
              </fieldset>
              <label htmlFor="socialHandle">Instagram or TikTok handle <span className="muted">· optional</span></label>
              <input id="socialHandle" name="socialHandle" type="text" defaultValue={profile.socialHandle ?? ""} placeholder="@yourhandle" />
              <p className="muted">Shown to brands as context only. Audience size never changes your place in search.</p>
            </ActionForm>
          </section>

          <aside className="acct-profile-side">
            <section className="acct-panel" aria-labelledby="setup">
              <h2 id="setup">Setup</h2>
              <ProgressMeter state={state} />
              <p className="muted"><Link href="/creator">See the checklist</Link></p>
            </section>

            <section className="acct-panel" aria-labelledby="permissions">
              <h2 id="permissions">Permissions</h2>
              <dl className="acct-dl">
                <dt>18 or older</dt>
                <dd>{data.adultConfirmed ? <>Confirmed {fmt(profile.adultConfirmedAt)}</> : <Link href="/creator/onboarding?step=about">Not confirmed</Link>}</dd>
                <dt>Likeness consent</dt>
                <dd>{consentOk ? <>Version {CONSENT_VERSION}</> : <Link href="/creator/onboarding?step=consent">Not given</Link>}</dd>
              </dl>
              <div className="chips">
                <StatusChip label="Verification" value={profile.verificationStatus} />
                <StatusChip label="Listing" value={profile.listingStatus} />
                <StatusChip label="Payout" value={profile.payoutStatus} />
                {flags.simulatedVerification ? <SimulatedChip /> : null}
              </div>
            </section>

            <section className="acct-panel" aria-labelledby="account">
              <h2 id="account">Account</h2>
              <dl className="acct-dl">
                <dt>Email</dt>
                <dd>{user.email} {user.emailVerified ? <Chip tone="sage" icon="check">Confirmed</Chip> : <Chip tone="butter" icon="clock">Not confirmed</Chip>}</dd>
                <dt>Account type</dt>
                <dd>Creator</dd>
                <dt>Creator ID</dt>
                <dd><code>{profile.id}</code></dd>
              </dl>
            </section>
          </aside>
        </div>
      </main>
    </>
  );
}
