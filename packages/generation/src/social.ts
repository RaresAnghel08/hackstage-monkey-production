/**
 * Social media campaign planning (ADR 0015). Pure functions, no I/O: given the agreed campaign
 * terms and a target platform, produce the generation input (prompt or spoken script, aspect
 * ratio) and the post copy (caption, hashtags, AI disclosure).
 *
 * The campaign agreement forbids claims, testimonials and implied endorsements, so copy is
 * descriptive and third-person, and every spoken script opens with an AI disclosure (I-9).
 * `checkScript` is the guard for scripts a brand edits by hand.
 */

export type MediaKind = "image" | "video";
/** Output ratios we crop to. Providers get the closest ratio they support (see `generatorAspect`). */
export type PostAspect = "9:16" | "4:5" | "1:1" | "16:9";

/** Where the agreed channel lets a placement appear (policy `channels`). */
export type Reach = "social" | "website";

export interface Platform {
  id: string;
  label: string;
  kind: MediaKind;
  reach: Reach;
  aspect: PostAspect;
  /** Hard cap on caption characters, hashtags included. */
  captionMax: number;
  hashtagsMax: number;
  /** Longest clip we render for this placement, in seconds. */
  maxSeconds: number;
  /** How the platform asks for AI content to be disclosed, shown to the brand next to the copy. */
  disclosure: string;
}

const META = "Turn on Meta's “AI info” label when posting (realistic AI-made media must be labeled).";
export const PLATFORMS: readonly Platform[] = [
  {
    id: "instagram_reel",
    label: "Instagram Reel",
    kind: "video",
    reach: "social",
    aspect: "9:16",
    captionMax: 2200,
    hashtagsMax: 5,
    maxSeconds: 30,
    disclosure: META,
  },
  {
    id: "tiktok",
    label: "TikTok",
    kind: "video",
    reach: "social",
    aspect: "9:16",
    captionMax: 2200,
    hashtagsMax: 5,
    maxSeconds: 30,
    disclosure: "Switch on “AI-generated content” in TikTok's post settings.",
  },
  {
    id: "youtube_short",
    label: "YouTube Short",
    kind: "video",
    reach: "social",
    aspect: "9:16",
    captionMax: 100,
    hashtagsMax: 3,
    maxSeconds: 30,
    disclosure: "Answer “Yes” to altered or synthetic content in YouTube Studio.",
  },
  {
    id: "instagram_feed",
    label: "Instagram feed post",
    kind: "image",
    reach: "social",
    aspect: "4:5",
    captionMax: 2200,
    hashtagsMax: 5,
    maxSeconds: 0,
    disclosure: META,
  },
  {
    id: "facebook_feed",
    label: "Facebook feed post",
    kind: "image",
    reach: "social",
    aspect: "4:5",
    captionMax: 2200,
    hashtagsMax: 3,
    maxSeconds: 0,
    disclosure: META,
  },
  {
    id: "linkedin",
    label: "LinkedIn post",
    kind: "image",
    reach: "social",
    aspect: "1:1",
    captionMax: 3000,
    hashtagsMax: 3,
    maxSeconds: 0,
    disclosure: "Say in the post text that the image is AI-generated.",
  },
  {
    id: "x_post",
    label: "X post",
    kind: "image",
    reach: "social",
    aspect: "16:9",
    captionMax: 280,
    hashtagsMax: 2,
    maxSeconds: 0,
    disclosure: "Say in the post text that the image is AI-generated.",
  },
  {
    id: "website_banner",
    label: "Website banner",
    kind: "image",
    reach: "website",
    aspect: "16:9",
    captionMax: 300,
    hashtagsMax: 0,
    maxSeconds: 0,
    disclosure: "Show “AI-generated model” next to the image on the page.",
  },
  {
    id: "website_video",
    label: "Website video",
    kind: "video",
    reach: "website",
    aspect: "16:9",
    captionMax: 300,
    hashtagsMax: 0,
    maxSeconds: 30,
    disclosure: "Show “AI-generated presenter” next to the player on the page.",
  },
];

export function platform(id: string): Platform | undefined {
  return PLATFORMS.find((p) => p.id === id);
}

/** Agreed channel (policy `channels`) → where its placements may appear. Unknown channels get none. */
export function reachOf(channel: string): Reach | null {
  if (channel === "Organic social" || channel === "Paid social") return "social";
  if (channel === "Brand website") return "website";
  return null;
}

/**
 * Placements a campaign may target: the agreed format decides image, video or both, and the agreed
 * channel decides social or website placements (I-1: nothing outside the terms).
 */
export function platformsFor(format: string, channel: string): Platform[] {
  const reach = reachOf(channel);
  return PLATFORMS.filter((p) => p.reach === reach && (format === "both" || p.kind === format));
}

/** The subset of agreed terms copy is built from. Matches `Terms` in apps/web licensing. */
export interface CampaignBrief {
  title: string;
  advertiser: string;
  product: string;
  scene: string;
  website?: string | null;
}

export interface PostCopy {
  platform: string;
  caption: string;
  hashtags: string[];
  disclosure: string;
}

export interface PostPlan {
  platform: Platform;
  /** Image prompt (image placements) or scene direction for the clip (video placements). */
  prompt: string;
  /** Words the presenter says; only for video placements. */
  script: string | null;
  copy: PostCopy;
}

export const SPOKEN_DISCLOSURE = "This presenter is AI-generated.";
export const CAPTION_DISCLOSURE = "AI-generated model. #AIgenerated";
const SCRIPT_MAX_WORDS = 70;

const SCENE_DIRECTION: Record<string, string> = {
  "Soft daylight studio": "soft daylight studio, seamless light backdrop, gentle window light",
  "Neutral editorial backdrop": "neutral editorial backdrop, even softbox light, magazine framing",
  "Outdoor city portrait": "outdoor city street, late afternoon light, shallow depth of field",
};

const FRAMING: Record<PostAspect, string> = {
  "9:16": "vertical full-height framing with room above the head",
  "4:5": "portrait framing from the chest up",
  "1:1": "centered square head-and-shoulders framing",
  "16:9": "wide framing with the model on the left third",
};

export function plan(brief: CampaignBrief, platformId: string): PostPlan {
  const p = platform(platformId);
  if (!p) throw new Error("Unknown platform");
  const scene = SCENE_DIRECTION[brief.scene] ?? brief.scene;
  const product = brief.product.toLowerCase();
  const prompt =
    `${scene}, ${FRAMING[p.aspect]}. The same adult fictional model wearing or holding ${product} ` +
    `for ${clean(brief.advertiser)}. Neutral relaxed expression, fully clothed, no text, logos, claims or endorsements.`;
  const script = p.kind === "video" ? defaultScript(brief) : null;
  return { platform: p, prompt, script, copy: copy(brief, p) };
}

export function defaultScript(brief: CampaignBrief): string {
  const where = brief.website ? ` Find out more at ${domain(brief.website)}.` : "";
  return (
    `${SPOKEN_DISCLOSURE} Meet ${clean(brief.title)}, the new ${brief.product.toLowerCase()} ` +
    `collection from ${clean(brief.advertiser)}.${where}`
  );
}

/** Caption with hashtags and the AI disclosure, cut to the platform's limit. */
export function copy(brief: CampaignBrief, p: Platform): PostCopy {
  const hashtags = [tag(brief.advertiser), tag(brief.product), tag(brief.title)]
    .filter((t, i, all) => t.length > 1 && all.indexOf(t) === i)
    .slice(0, Math.max(0, p.hashtagsMax - 1));
  if (p.hashtagsMax > 0) hashtags.push("#AIgenerated");
  const lead = `${clean(brief.title)} · ${brief.product} by ${clean(brief.advertiser)}.`;
  const link = brief.website ? ` ${domain(brief.website)}` : "";
  const tail = ` ${CAPTION_DISCLOSURE.replace(" #AIgenerated", "")} ${hashtags.join(" ")}`.trimEnd();
  const room = p.captionMax - tail.length;
  const body = (lead + link).slice(0, Math.max(0, room)).trimEnd();
  return { platform: p.id, caption: (body + tail).trim(), hashtags, disclosure: p.disclosure };
}

export const SCRIPT_MAX_CHARS = 500;
const FIRST_PERSON = /\b(i|i'm|i've|i'd|me|my|mine|myself|we|we're|our|ours|us)\b/i;
const CLAIMS =
  /\b(best|number one|guarantee[ds]?|proven|clinically|cures?|heals?|doctor|recommend(s|ed)?|love[sd]?|favou?rite|changed my|works for|results)\b|(^|\s)#1\b/i;
const DOMAIN = /\b[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/gi;

/** Remove the agreed names (advertiser, title, product) and bare domains before testing wording. */
function withoutAgreedNames(text: string, brief?: CampaignBrief): string {
  let out = text.replace(DOMAIN, " ");
  for (const name of brief ? [brief.advertiser, brief.title, brief.product] : []) {
    const n = clean(name);
    if (n.length >= 2) out = out.split(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")).join(" ");
  }
  return out;
}

/**
 * Guard for a spoken script (ADR 0015): opens with the AI disclosure, has no first-person speech
 * (testimonials), no claims or recommendations, no links other than a bare domain, and fits a
 * short clip. Returns plain-language reasons; empty means allowed.
 */
export function checkScript(script: string, p?: Platform, brief?: CampaignBrief): string[] {
  const reasons: string[] = [];
  const text = script.trim();
  if (text.length > SCRIPT_MAX_CHARS) return [`Keep it under ${SCRIPT_MAX_CHARS} characters`];
  const words = text.split(/\s+/).filter(Boolean).length;
  const disclosed = text.startsWith(SPOKEN_DISCLOSURE);
  if (!disclosed) reasons.push(`Start the script with “${SPOKEN_DISCLOSURE}”`);
  const rest = withoutAgreedNames(disclosed ? text.slice(SPOKEN_DISCLOSURE.length) : text, brief);
  if (FIRST_PERSON.test(rest)) reasons.push("Write it in the third person: the model cannot give a testimonial");
  if (CLAIMS.test(rest)) reasons.push("Remove claims, recommendations and endorsements");
  if (/https?:\/\/|www\./i.test(text)) reasons.push("Say a bare domain instead of a link");
  if (words > SCRIPT_MAX_WORDS) reasons.push(`Keep it under ${SCRIPT_MAX_WORDS} words`);
  if (p && p.kind !== "video") reasons.push("Scripts are only for video placements");
  if (/[<>{}]/.test(text)) reasons.push("Remove markup characters");
  return reasons;
}

/** Closest ratio the providers accept: Higgsfield Soul 2 has no 4:5, HeyGen has no 3:4. */
export function generatorAspect(aspect: PostAspect, provider: "higgsfield" | "heygen"): string {
  if (aspect === "4:5") return provider === "higgsfield" ? "3:4" : "4:5";
  return aspect;
}

/** ffmpeg filter that centre-crops any frame to the exact post ratio. */
export function cropFilter(aspect: PostAspect): string {
  const [w, h] = aspect.split(":").map(Number) as [number, number];
  return `crop='min(iw,ih*${w}/${h})':'min(ih,iw*${h}/${w})'`;
}

function clean(s: string): string {
  return s.replace(/[\r\n<>{}]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

function tag(s: string): string {
  const words = s.normalize("NFKD").replace(/[^\p{L}\p{N} ]+/gu, " ").trim().split(/\s+/).filter(Boolean);
  return "#" + words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join("").slice(0, 30);
}

function domain(url: string): string {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : "https://" + url).hostname.replace(/^www\./, "");
  } catch {
    return clean(url);
  }
}
