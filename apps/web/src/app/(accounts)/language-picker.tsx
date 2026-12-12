"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { LANGUAGES, LANGUAGE_TERMS } from "@/server/accounts/profile-options";

/** Lower case, no accents, so "Română", "romana" and "ROMANA" match alike. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Checkbox list of languages the creator does not accept, with a search box.
 * Every word typed must match the name, code, native name or a family term
 * (for example "romance", "slavic", "cyrillic"). Hidden boxes still submit.
 */
export function LanguagePicker({ defaultChecked }: { defaultChecked: readonly string[] }) {
  const [query, setQuery] = useState("");
  const words = useMemo(() => fold(query).split(/\s+/).filter(Boolean), [query]);

  const matches = (code: string, name: string) => {
    const haystack = fold([code, name, ...(LANGUAGE_TERMS[code] ?? [])].join(" "));
    return words.every((word) => haystack.includes(word));
  };
  const visibleCount = LANGUAGES.filter(([code, name]) => matches(code, name)).length;

  return (
    <fieldset>
      <legend>Languages you don’t accept</legend>
      <p className="muted">Leave everything unchecked if you accept every language.</p>
      <div className="acct-lang-search">
        <Icon name="search" size={16} />
        <input
          type="search"
          aria-label="Search languages"
          placeholder="Search, for example romance or cyrillic"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
        />
      </div>
      <div className="acct-options">
        {LANGUAGES.map(([code, name]) => (
          <label key={code} className="acct-option" hidden={!matches(code, name)}>
            <input type="checkbox" name="languages" value={code} defaultChecked={defaultChecked.includes(code)} />
            <span className="acct-option-box" aria-hidden="true"><Icon name="check" size={12} /></span>
            {name}
          </label>
        ))}
      </div>
      {visibleCount === 0 ? <p className="muted">No language matches. Try a family, such as “slavic”.</p> : null}
    </fieldset>
  );
}
