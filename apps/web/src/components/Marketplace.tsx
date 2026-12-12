"use client";

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Icon } from "./Icon";
import { ModelCard } from "./ModelCard";
import { MARKETPLACE_PROFILES, searchProfiles } from "@/content/profiles";

const PLACEHOLDER = "Describe the face you need, for example: woman in her 20s, curly hair, broad smile";

function PromptSearch({ onSearch }: { onSearch: (query: string) => void }) {
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();
  const expanded = focused || draft.length > 0;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    onSearch(draft);
  }

  function clear() {
    setDraft("");
    onSearch("");
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape") {
      inputRef.current?.blur();
    }
  }

  return (
    <form
      className="prompt"
      data-expanded={expanded}
      role="search"
      onSubmit={submit}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <label className="prompt-field">
        <Icon name="search" className="prompt-icon" />
        <span className="sr-only">Describe the face you are looking for</span>
        <textarea
          ref={inputRef}
          className="prompt-input"
          value={draft}
          rows={1}
          placeholder={PLACEHOLDER}
          aria-describedby={hintId}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </label>
      <div className="prompt-footer">
        <span className="prompt-hint" id={hintId}>
          Enter to search. Shift and Enter for a new line.
        </span>
        <div className="prompt-actions">
          {draft.length > 0 && (
            <button type="button" className="icon-btn" aria-label="Clear search" title="Clear search" onClick={clear}>
              <Icon name="x" />
            </button>
          )}
          <button type="submit" className="prompt-submit" aria-label="Search" title="Search">
            <Icon name="arrowUp" />
          </button>
        </div>
      </div>
    </form>
  );
}

function toggle(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function Marketplace({available=[]}:{available?:{id:string;name:string;portrait:string;channel:string;territory:string;fee:number}[]}) {

  const [query, setQuery] = useState("");
  const [liked, setLiked] = useState<ReadonlySet<string>>(new Set());
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);

  const matches = available.filter(l => [l.name,l.channel,l.territory].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const results = searchProfiles(MARKETPLACE_PROFILES, query);
  const searching = query.trim().length > 0;

  return (
    <>
      <section className="mk-head" aria-labelledby="mk-title">
        <div className="mk-title-row">
          <h1 id="mk-title" className="mk-title">
            Find a model for your next creatives.
          </h1>
        </div>
        <PromptSearch
          onSearch={(next) => {
            setQuery(next);
            setOpenId(null);
          }}
        />
      </section>

      <section className="mk-results" id="available">
        <div className="models-panel">
          <div className="models-head"><h2>Available for inquiries</h2><p>{matches.length} published</p></div>
          {matches.length===0 && <p>No published models match yet.</p>}
          <ul className="models-grid">{matches.map(l=><li key={l.id}>
            <a className="deal-card" href={"/business/request/"+l.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- public thumbnail */}
              <img src={"data:image/jpeg;base64,"+l.portrait} alt={l.name}/>
              <strong>{l.name} · €{l.fee/100}</strong>
              <span>{l.channel} · {l.territory} · 30 days</span>
              <span className="btn btn-solid">Request permission</span>
            </a>
          </li>)}</ul>
        </div>
      </section>
      <section className="mk-results" aria-labelledby="mk-results-title">
        <div className="models-panel">
          <div className="models-head">
            <h2 id="mk-results-title" aria-live="polite">
              {searching
                ? `${results.length} ${results.length === 1 ? "face matches" : "faces match"} your brief`
                : `${MARKETPLACE_PROFILES.length} faces`}
            </h2>
            <p>Sample profiles, fictional people.{searching ? " Sorted by match." : ""}</p>
          </div>
          {results.length === 0 ? (
            <div className="mk-empty">
              <Icon name="search" size={32} />
              <p className="mk-empty-title">No faces match that description.</p>
              <p>Try fewer words, or describe age, hair or expression.</p>
            </div>
          ) : (
            <ul className="models-grid">
              {results.map((profile) => {
                const id = profile.face.id;
                return (
                  <li key={id}>
                    <ModelCard
                      profile={profile}
                      open={openId === id}
                      liked={liked.has(id)}
                      saved={saved.has(id)}
                      onToggleOpen={() => setOpenId((current) => (current === id ? null : id))}
                      onHoverChange={(hovered) =>
                        setOpenId((current) => (hovered ? id : current === id ? null : current))
                      }
                      onToggleLike={() => setLiked((current) => toggle(current, id))}
                      onToggleSave={() => setSaved((current) => toggle(current, id))}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
