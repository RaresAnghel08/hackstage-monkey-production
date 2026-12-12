import { GENERATORS, GENERATOR_CODES, INDUSTRIES, TEAM_SIZES, splitCodes } from "@/server/accounts/profile-options";

interface Extras { website: string | null; industry: string | null; teamSize: string | null; intendedGenerators: string | null; billingEmail: string | null }

/** Optional workspace fields, shared by the onboarding step and the profile page. */
export function BrandExtrasFields({ workspace: w, disabled }: { workspace: Extras; disabled?: boolean }) {
  const chosen = splitCodes(w.intendedGenerators, GENERATOR_CODES);
  return (
    <fieldset disabled={disabled} className="acct-fieldset">
      <label htmlFor="website">Website</label>
      <input id="website" name="website" type="text" inputMode="url" defaultValue={w.website ?? ""} placeholder="example.ro" autoComplete="url" />
      <label htmlFor="industry">Industry</label>
      <select id="industry" name="industry" defaultValue={w.industry ?? ""}>
        <option value="">Choose one</option>
        {INDUSTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
      </select>
      <label htmlFor="teamSize">Team size</label>
      <select id="teamSize" name="teamSize" defaultValue={w.teamSize ?? ""}>
        <option value="">Choose one</option>
        {TEAM_SIZES.map((t) => <option key={t} value={t}>{t === "1" ? "Just me" : `${t} people`}</option>)}
      </select>
      <fieldset>
        <legend>Generators you use</legend>
        <div className="acct-options">
          {GENERATORS.map(([c, n]) => (
            <label key={c} className="acct-option"><input type="checkbox" name="generators" value={c} defaultChecked={chosen.includes(c)} />{n}</label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="billingEmail">Billing email</label>
      <input id="billingEmail" name="billingEmail" type="email" defaultValue={w.billingEmail ?? ""} autoComplete="email" />
    </fieldset>
  );
}
