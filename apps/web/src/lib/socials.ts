/**
 * Social links on a creator profile. The creator pastes any number of links; each one is
 * normalized and its platform detected from the host name, so the UI can show the right logo.
 * Pure functions, shared by the form (live detection) and the server (validation).
 */

export type SocialPlatform =
  | "instagram" | "tiktok" | "youtube" | "x" | "facebook" | "linkedin" | "threads"
  | "snapchat" | "pinterest" | "twitch" | "spotify" | "soundcloud" | "behance" | "dribbble"
  | "vimeo" | "github" | "telegram" | "website";

export interface SocialLink {
  platform: SocialPlatform;
  /** Normalized https URL that is stored and shown. */
  url: string;
  /** Account name taken from the path when the platform has one, without "@". */
  handle: string | null;
}

export const MAX_SOCIAL_LINKS = 20;

export const PLATFORM_LABEL: Record<SocialPlatform, string> = {
  instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", x: "X", facebook: "Facebook",
  linkedin: "LinkedIn", threads: "Threads", snapchat: "Snapchat", pinterest: "Pinterest",
  twitch: "Twitch", spotify: "Spotify", soundcloud: "SoundCloud", behance: "Behance",
  dribbble: "Dribbble", vimeo: "Vimeo", github: "GitHub", telegram: "Telegram", website: "Website",
};

/** Host (without www. or m.) to platform. Subdomains of these hosts match too. */
const HOSTS: Readonly<Record<string, SocialPlatform>> = {
  "instagram.com": "instagram", "instagr.am": "instagram",
  "tiktok.com": "tiktok",
  "youtube.com": "youtube", "youtu.be": "youtube",
  "x.com": "x", "twitter.com": "x",
  "facebook.com": "facebook", "fb.com": "facebook", "fb.me": "facebook",
  "linkedin.com": "linkedin",
  "threads.net": "threads", "threads.com": "threads",
  "snapchat.com": "snapchat",
  "pinterest.com": "pinterest", "pin.it": "pinterest",
  "twitch.tv": "twitch",
  "spotify.com": "spotify",
  "soundcloud.com": "soundcloud",
  "behance.net": "behance",
  "dribbble.com": "dribbble",
  "vimeo.com": "vimeo",
  "github.com": "github",
  "t.me": "telegram", "telegram.me": "telegram",
};

function platformForHost(host: string): SocialPlatform {
  const bare = host.replace(/^(www|m|mobile)\./, "");
  for (const [domain, platform] of Object.entries(HOSTS)) {
    if (bare === domain || bare.endsWith(`.${domain}`)) return platform;
  }
  // Country variants such as pinterest.co.uk or pinterest.de.
  if (/^([a-z]{2}\.)?pinterest\.[a-z.]+$/.test(bare)) return "pinterest";
  return "website";
}

/** First path segment that names an account, for platforms whose profile URLs have one. */
function handleFor(platform: SocialPlatform, segments: string[]): string | null {
  const [first, second] = segments;
  if (!first) return null;
  const clean = (s: string) => decodeURIComponent(s).replace(/^@/, "") || null;
  switch (platform) {
    case "tiktok":
    case "threads":
      return first.startsWith("@") ? clean(first) : null;
    case "youtube":
      if (first.startsWith("@")) return clean(first);
      return first === "c" || first === "user" ? (second ? clean(second) : null) : null;
    case "linkedin":
      return first === "in" || first === "company" ? (second ? clean(second) : null) : null;
    case "snapchat":
      return first === "add" && second ? clean(second) : null;
    case "instagram":
    case "x":
    case "facebook":
    case "pinterest":
    case "twitch":
    case "soundcloud":
    case "behance":
    case "dribbble":
    case "github":
    case "telegram":
      return ["p", "reel", "reels", "status", "share", "watch", "explore", "pin", "i", "home"].includes(first) ? null : clean(first);
    default:
      return null;
  }
}

/**
 * Parses one pasted link. Accepts it with or without "https://". Returns null for anything
 * that is not an http(s) link to a real-looking host.
 */
export function parseSocialLink(input: string): SocialLink | null {
  const raw = input.trim();
  if (!raw || /\s/.test(raw) || raw.length > 300) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw.replace(/^\/+/, "")}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return null;

  const platform = platformForHost(host);
  url.protocol = "https:";
  url.hash = "";
  const segments = url.pathname.split("/").filter(Boolean);
  const path = url.pathname.replace(/\/+$/, "");
  return {
    platform,
    url: `https://${host.replace(/^(www|m|mobile)\./, "")}${path}${url.search}`,
    handle: handleFor(platform, segments),
  };
}

export type SocialLinksResult = { ok: true; links: SocialLink[] } | { ok: false; error: string };

/** Validates a whole list: drops blanks and duplicates, rejects anything unparseable. */
export function parseSocialLinks(inputs: readonly string[]): SocialLinksResult {
  const links: SocialLink[] = [];
  for (const input of inputs) {
    if (!input.trim()) continue;
    const link = parseSocialLink(input);
    if (!link) return { ok: false, error: `“${input.trim().slice(0, 60)}” is not a link. Paste the full address of your page.` };
    if (!links.some((l) => l.url.toLowerCase() === link.url.toLowerCase())) links.push(link);
  }
  if (links.length > MAX_SOCIAL_LINKS) return { ok: false, error: `Add up to ${MAX_SOCIAL_LINKS} links.` };
  return { ok: true, links };
}
