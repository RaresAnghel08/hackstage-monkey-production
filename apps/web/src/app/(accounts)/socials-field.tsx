"use client";

import { useId, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import {
  siBehance, siDribbble, siFacebook, siGithub, siInstagram, siPinterest, siSnapchat, siSoundcloud,
  siSpotify, siTelegram, siThreads, siTiktok, siTwitch, siVimeo, siX, siYoutube,
} from "simple-icons";
import { Icon } from "@/components/Icon";
import { MAX_SOCIAL_LINKS, PLATFORM_LABEL, parseSocialLink, type SocialLink, type SocialPlatform } from "@/lib/socials";

/** Brand marks from simple-icons (CC0). LinkedIn is not in that set, so it and websites use a link glyph. */
const MARKS: Partial<Record<SocialPlatform, { path: string }>> = {
  instagram: siInstagram, tiktok: siTiktok, youtube: siYoutube, x: siX, facebook: siFacebook,
  threads: siThreads, snapchat: siSnapchat, pinterest: siPinterest, twitch: siTwitch, spotify: siSpotify,
  soundcloud: siSoundcloud, behance: siBehance, dribbble: siDribbble, vimeo: siVimeo, github: siGithub,
  telegram: siTelegram,
};

export function PlatformMark({ platform, size = 18 }: { platform: SocialPlatform; size?: number }) {
  const mark = MARKS[platform];
  if (!mark) return <Icon name="link" size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={mark.path} />
    </svg>
  );
}

const displayFor = (l: SocialLink) => (l.handle ? `@${l.handle}` : l.url.replace(/^https:\/\//, ""));

/**
 * Any number of social links. Paste one or several (separated by spaces or new lines) and each
 * becomes a row with its platform logo. Every row submits as a "socialLinks" value; text left in
 * the box submits too, so a link typed but not added is not lost. The server validates again.
 */
export function SocialLinksField({ defaultLinks }: { defaultLinks: readonly SocialLink[] }) {
  const id = useId();
  const [links, setLinks] = useState<SocialLink[]>([...defaultLinks]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const detected = parseSocialLink(draft);
  const full = links.length >= MAX_SOCIAL_LINKS;

  const add = (text: string) => {
    const parts = text.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return;
    const next = [...links];
    const bad: string[] = [];
    for (const part of parts) {
      const link = parseSocialLink(part);
      if (!link) bad.push(part);
      else if (!next.some((l) => l.url.toLowerCase() === link.url.toLowerCase()) && next.length < MAX_SOCIAL_LINKS) next.push(link);
    }
    setLinks(next);
    setDraft(bad.join(" "));
    setError(bad.length ? `“${bad.join(" ").slice(0, 60)}” is not a link. Paste the full address of your page.` : null);
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    if (!draft && text.trim()) {
      event.preventDefault();
      add(text);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault(); // add the link, do not submit the whole form
      add(draft);
    }
  };

  return (
    <fieldset className="acct-socials">
      <legend>Socials <span className="muted">· optional</span></legend>
      {links.length > 0 ? (
        <ul className="acct-social-list">
          {links.map((l) => (
            <li key={l.url} className="acct-social-row">
              <span className="acct-social-mark"><PlatformMark platform={l.platform} /></span>
              <span className="acct-social-text">
                <span className="acct-social-platform">{PLATFORM_LABEL[l.platform]}</span>
                <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">{displayFor(l)}</a>
              </span>
              <input type="hidden" name="socialLinks" value={l.url} />
              <button
                type="button"
                className="acct-social-remove"
                aria-label={`Remove ${PLATFORM_LABEL[l.platform]} ${displayFor(l)}`}
                onClick={() => setLinks(links.filter((x) => x.url !== l.url))}
              >
                <Icon name="x" size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="acct-social-add">
        <span className="acct-social-mark" data-empty={detected ? undefined : ""}>
          {detected ? <PlatformMark platform={detected.platform} /> : <Icon name="link" size={18} />}
        </span>
        <input
          id={id}
          type="text"
          name="socialLinks"
          inputMode="url"
          autoComplete="off"
          aria-label="Paste a link to one of your social pages"
          aria-describedby={`${id}-hint`}
          placeholder={full ? `Up to ${MAX_SOCIAL_LINKS} links` : "Paste a link, for example instagram.com/yourname"}
          disabled={full}
          value={draft}
          onChange={(event) => { setDraft(event.target.value); setError(null); }}
          onPaste={onPaste}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="btn secondary small" onClick={() => add(draft)} disabled={!draft.trim()}>
          <Icon name="plus" size={16} /> Add
        </button>
      </div>
      {detected && draft ? <p className="muted acct-social-detected">{PLATFORM_LABEL[detected.platform]} link</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p id={`${id}-hint`} className="muted">
        Add as many as you like. Shown to brands as context only. Audience size never changes your place in search.
      </p>
    </fieldset>
  );
}
