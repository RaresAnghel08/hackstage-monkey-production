# Design rules

Binding for every screen in `apps/web/`: creator, brand and public QR pages. These rules sit under [architecture.md](architecture.md) and [soul.md](soul.md). If they conflict, those win.

**The look:** the ElevenLabs aesthetic, in a softer, more tonal key. Quiet, warm white, light display type, pill controls, generous space, black ink, and a palette of pale pastel tints. Pale only: no saturated color in the interface.

**What we copy and what we do not.** We copy the system: tokens, proportions, behavior. We do not copy ElevenLabs brand assets: their logo, their imagery, their copy, or their licensed display font. Everything on screen is ours or fictional.

Neutral, type, shape and layout values below were measured on elevenlabs.com (homepage, 1440px) on 2026-12-12. Source data: `~/Desktop/elevenlabs-brand/raw.json`. **The pastel palette (section 2.2) is our addition.** ElevenLabs' own interface is monochrome, so this is where we deliberately differ. The icon section is also a prescription, not a measurement.

---

## 1. Principles

1. **Black ink, pale color.** Text and primary buttons are black. Color arrives only as pale tints behind content: panels, chips, tiles, orbs. Never a saturated fill, never colored text on white.
2. **Faces stay the loudest thing.** Faces, generated previews and product screenshots carry the real color. Tints support them and never compete. If a screen has two loud things, remove one.
3. **Space before borders.** Separate with whitespace first, a hairline second, a shadow almost never.
4. **One primary action per view.** One black pill. Everything else is secondary or text.
5. **Plain words.** Sentence case. Short declarative headlines. Concrete numbers over adjectives.
6. **Status is always visible and honest.** Simulated, pending and denied states are labeled in plain language (architecture.md rule 6 and section 6 below).

---

## 2. Color tokens

### 2.1 Neutrals

Define as CSS variables in one place (`apps/web/app/_ui/tokens.css`). Never hard-code a hex in a component.

| Token | Hex | Use |
| --- | --- | --- |
| `--bg` | `#FDFCFC` | page background |
| `--surface` | `#FFFFFF` | cards, menus, inputs, active tab |
| `--surface-stone` | `#F5F3F1` | panels, tab tracks, showcase areas, hover fills |
| `--fg` | `#000000` | headings, body, primary button fill |
| `--fg-muted` | `#777169` | secondary text, descriptions, inactive nav |
| `--fg-subtle` | `#A59F97` | placeholders, disabled text, inactive icons |
| `--fg-strong-muted` | `#44403B` | emphasized secondary text |
| `--border` | `#E5E5E5` | default hairline |
| `--border-warm` | `#EBE8E4` | hairline on stone surfaces |
| `--overlay-5` | `rgba(0,0,0,0.05)` | subtle hover and pressed fills |
| `--overlay-30` | `rgba(0,0,0,0.30)` | modal scrim |

Status colors exist for state only, never decoration, and always pair with an icon and a label:

| Token | Hex | Use |
| --- | --- | --- |
| `--status-danger` | `#F41A2F` | denied, failed, destructive: text, icon and border |
| `--status-info` | `#0A59D2` | links in body copy, focus ring accent |

For status fills and chips use the pastel pairs in 2.2: Sage (`--sage-100` / `--sage-ink`) for approved, Butter for pending, Blush for declined, Mist for info and simulated. Status colors above are for text, icons and borders on `--bg` and `--surface` only.

Rules:
- Text on `--bg` or `--surface` is `--fg` or `--fg-muted`. On any pastel tint, use `--fg` or `--fg-strong-muted`, never `--fg-muted` (it falls to about 4.0:1 on tints). Nothing lighter than `--fg-subtle`, and `--fg-subtle` only for placeholder and disabled.
- Primary text must meet 4.5:1. Check every new pairing.
- Gradients appear only inside imagery (orbs, backdrops), as a soft blend between two pastel tints, and as a white fade at the edge of scrolling lists. Never on buttons, text or borders.
- Dark mode is out of scope for v1. Do not half-build it.

### 2.2 Pastel palette

Six pale hues, warm and slightly desaturated so they read as premium paper tones, not candy. Each hue has three tokens: `100` (fill), `200` (stronger fill, hover, hairline) and `ink` (icon and label color on that tint).

| Hue | `-100` fill | `-200` stronger | `-ink` | Mood |
| --- | --- | --- | --- | --- |
| Blush | `#F9EAE6` | `#F2D6CF` | `#7A3A2E` | rose, warm |
| Apricot | `#FBEEDF` | `#F5DCC0` | `#7A4A17` | peach, welcoming |
| Butter | `#F8F2D9` | `#EFE4B3` | `#6B5A12` | soft yellow, light |
| Sage | `#E6EFE4` | `#CFE1CB` | `#2F5A3A` | calm green |
| Mist | `#E5EEF6` | `#CCDDEC` | `#274E78` | cool blue, clear |
| Lavender | `#EDE9F6` | `#DAD2EC` | `#4B3F7A` | soft violet |

Name them `--blush-100`, `--blush-200`, `--blush-ink`, and so on.

Contrast, computed: every `-ink` on its own `-100` is 6.0:1 to 7.7:1 and on its `-200` 5.3:1 to 6.3:1. `--fg` on any `-100` is above 17:1. All pass 4.5:1.

**What each hue means.** Fixed roles, so color teaches the product:

| Hue | Role |
| --- | --- |
| Lavender | Creator surfaces: creator dashboard accents, capture steps, likeness and identity |
| Apricot | Brand surfaces: brand workspace accents, catalog, licensing requests |
| Sage | Approved, verified, active license, success |
| Butter | Pending review, waiting, expiring |
| Blush | Declined, paused, denied (fill only; text and icon use `--status-danger`) |
| Mist | Info, help, and the "Simulated" chip |

**How to use them:**
- A view uses at most **one hue as its surface tint** (Lavender on creator screens, Apricot on brand screens) plus status chips. No rainbow pages.
- Tint goes on large calm areas: the showcase panel, section bands, empty states, selected rows, the active step. Page background stays `--bg`.
- Chips: `-100` fill, `-ink` icon and text, no border. Hover or selected: `-200`.
- Selected card or row: `-100` fill and a 1px `-200` border.
- Primary button stays black. Never a tinted primary button.
- Text is `--fg` on tinted areas. `-ink` is for icons, chip labels and short emphasis only, never body copy.
- Do not use a hue outside its role. If you need a decorative tint, use the surface hue for that view or `--surface-stone`.
- Never stack one pastel directly on another. Put a `--surface` card between them. The one exception is a status chip on the view's own tint.

**Imagery orbs** use the same six hues. Blend two or three neighbors (for example Blush to Apricot to Butter, or Mist to Lavender) with film grain. See section 7.

---

## 3. Typography

| Role | Family | Weight | Notes |
| --- | --- | --- | --- |
| Display | Waldenburg, or the stand-in below | 300 | headlines only |
| Body and UI | Inter | 400, 500 | everything else |
| Mono | Geist Mono | 400 | IDs (`lic_...`), hashes, code, technical labels |

**Waldenburg is a licensed commercial font.** Do not copy the files from elevenlabs.com. Until we buy a license, use **Inter at weight 300** for display with the same sizes and tracking below. Swap by changing `--font-display` only.

Scale (measured values marked *):

| Style | Size / line | Tracking | Weight |
| --- | --- | --- | --- |
| Display XL (hero H1) | 44px / 48px * | -0.02em (-0.88px) * | 300 |
| Display L | 36px / 40px | -0.01em | 300 |
| Display M | 28px / 34px | -0.01em | 300 |
| Body L | 18px / 28.8px * | 0 | 400 |
| Body | 15px / 22px * | 0.01em (0.15px) * | 400 |
| Small | 14px / 21px * | 0.01em * | 400 |
| Caption | 12px / 16px | 0.01em | 400 |
| Label (UI, uppercase) | 12px / 16px | 0.04em | 500 |

Rules:
- Headlines are sentence case, at most two lines, left aligned. No bold headlines. Light is the look.
- Only weights 300, 400 and 500 exist. Never 600 or 700.
- Body copy line length stays under 70 characters.
- Numbers in tables and prices use tabular figures (`font-variant-numeric: tabular-nums`).

---

## 4. Shape, spacing and layout

**Radius** (measured: 9999px, 16px, 12px, 4px):

| Token | Value | Use |
| --- | --- | --- |
| `--radius-pill` | `9999px` | buttons, tabs, chips, inputs in toolbars, avatars |
| `--radius-card` | `16px` | cards, panels, modals, media tiles |
| `--radius-card-sm` | `12px` | nested cards, menus, popovers |
| `--radius-xs` | `4px` | tags, code, table cells with fills |

**Spacing:** 4px base grid. Allowed steps: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 120, 160.

**Layout** (measured from the site's own variables):
- Header height `4rem`.
- Content max width `81.625rem` (about 1306px), centered. Page gutter `1.25rem` on mobile, `6.25rem` content inset on wide desktop.
- Section vertical padding up to `10rem` on desktop, `5rem` on mobile. Do not tighten it to fit more in. Cut content instead.
- Hero pattern: headline left, one short paragraph right, CTA pills below. Stacks on mobile.
- Product or catalog showcases sit in a `--surface-stone` panel with a segmented tab control on top.

**Elevation:** none by default. Use a 1px `--border`. The only shadow allowed is a soft one on floating layers (menus, modals, toasts): `0 8px 30px rgba(0,0,0,0.08)`.

**Motion:** 150ms to 200ms ease-out for hover, press and tab changes. Panels slide or fade, no bounce. Respect `prefers-reduced-motion`: replace movement with an instant or cross-fade change.

---

## 5. Icons

Every action, nav item, status and empty state gets an icon. Icons are part of the system, not decoration.

**Library:** `lucide-react`. One library only, no mixing. It matches the thin, rounded, monochrome line style of the ElevenLabs interface. This is our choice, not something measured on their site. Choosing it needs a short ADR in `docs/adr/` (architecture.md rule 10).

**Wrapper:** all icons go through one `<Icon>` component in `apps/web/app/_ui/icon.tsx`. Components never import `lucide-react` directly.

| Property | Rule |
| --- | --- |
| Stroke | 1.5px, round caps and joins. Never filled, except the play glyph on media tiles and the pressed state of Like (`--blush-200` fill, `--blush-ink` stroke) and Save (`--butter-200` fill, `--butter-ink` stroke) in the marketplace. These two are reaction states, a deliberate exception to the hue roles in 2.2. |
| Sizes | 16px inline with Small text, 20px default UI, 24px nav and empty states, 32px or 48px empty-state heroes |
| Color | `currentColor`. Inherits `--fg` or `--fg-muted`. Never its own color. |
| Inactive | `--fg-subtle` |
| Hit area | 40px minimum square (44px on mobile approval screens), even when the glyph is 16px |
| Label | Icon-only buttons need `aria-label` and a tooltip. Anything destructive or legal gets a text label too. |
| Decorative | Icon next to text is `aria-hidden`. |

Where icons go:
- **Nav and tabs:** icon + label, 20px, 8px gap. Active tab: white pill with `--fg`; inactive: `--fg-muted`.
- **Buttons:** leading icon for the action (`Upload`, `Camera`, `Download`), trailing arrow (`ArrowUpRight`) for links that leave the current flow. Never both.
- **Form fields:** leading icon optional, 16px, `--fg-subtle`. Validation icon trailing.
- **Status chips:** always icon + word. Never color alone.
- **Empty states:** one 32px or 48px stroke icon in `--fg-subtle`, a one-line title, one sentence, one action.
- **Lists and tables:** row actions as icon buttons in a trailing `MoreHorizontal` menu, not a row of five icons.

Canonical icon map. Use these for these meanings everywhere:

| Meaning | Icon |
| --- | --- |
| Capture, camera | `Camera`, `ScanFace` |
| Upload | `Upload` |
| Face, creator, likeness | `ScanFace`, `User` |
| Brand workspace | `Building2` |
| Search | `Search` |
| Shortlist, save | `Bookmark` |
| Like | `Heart` |
| Glasses (capture tip) | `Glasses` |
| Lighting (capture tip) | `Sun` |
| Retake | `RotateCcw` |
| Delete | `Trash2` |
| Privacy, stays on device | `ShieldCheck` |
| Social link, website or LinkedIn | `Link` |
| Add | `Plus` |
| Location, country | `MapPin` |
| Followers, audience | `Users` |
| Send prompt | `ArrowUp` |
| Clear, close | `X` |
| License, permission | `FileCheck2` |
| Approve | `Check` |
| Decline | `X` |
| Pause use | `Pause` |
| Pending review | `Clock` |
| Verified | `BadgeCheck` |
| Denied, blocked | `ShieldX` |
| Export, download | `Download` |
| QR verify | `QrCode` |
| Simulated | `FlaskConical` |
| Info, help | `Info` |
| Warning | `TriangleAlert` |
| Settings | `Settings2` |
| Earnings, payout | `Wallet` |
| Play preview | `Play` (filled) |
| External link | `ArrowUpRight` |
| Back, next | `ChevronLeft`, `ChevronRight` |

Until `lucide-react` and its ADR land, glyphs are inlined from lucide's paths in `apps/web/src/components/Icon.tsx`. Call sites use `<Icon name>` either way.

Do not invent a second icon for a meaning in this table. If a meaning is missing, add it to this table in the same PR.

Do not use emoji as icons. Do not use ElevenLabs' icons or logo.

---

## 6. Components

**Buttons** (all `--radius-pill`, 40px high default, 48px on mobile approval, 15px / 500 text, 20px horizontal padding):

| Variant | Look | Use |
| --- | --- | --- |
| Primary | `--fg` fill, white text | one per view: Sign up, Publish, Approve |
| Secondary | `--surface` fill, 1px `--border`, `--fg` text | Contact sales, Cancel, Log in |
| Ghost | no fill, `--fg-muted` text, `--overlay-5` on hover | tertiary, toolbar |
| Danger | `--surface` fill, 1px `--status-danger`, danger text | Decline, Delete. Never a solid red fill. |

Hover: every button (all variants, icon buttons included) takes a random `-200` pastel from section 2.2 as its background, a different one from its last hover, with `--fg` text (`HoverTint.tsx`). Nothing moves, scales or lifts on hover anywhere on the site. Navigation links get a 1px `currentColor` underline that draws in from the left, and the same underline marks the current page. Disabled: `--fg-subtle` text on `--surface-stone`, no pointer. Focus: 2px `--fg` ring with 2px `--bg` offset, always visible.

**Tabs (segmented):** stone track (`--surface-stone`, pill), active segment white pill with 1px `--border`, icon + label. Used for the main creator/brand switchers and catalog sections.

**Cards:** `--surface`, 1px `--border` (selected: `-100` tint of the view's hue with a 1px `-200` border), `--radius-card`, 20px to 24px padding. No shadow. Media cards put the image first, full bleed to the radius, text below.

**Inputs:** 44px high, `--surface`, 1px `--border`, pill radius for single-line fields in toolbars and search, `--radius-card-sm` for textareas and selects. Placeholder `--fg-subtle`. Error: border `--status-danger`, icon, and message below in danger text.

Account forms cap their field column at 320px and use 12px horizontal input padding. Keep the 44px input height on small screens.

**Navigation:** 4rem top bar on `--bg`, black wordmark left, links in Body at `--fg`, Log in secondary pill and Sign up primary pill right. Mobile: collapses to a menu icon button and a full-screen sheet.

**Face and asset tiles:** square or 4:5 image, `--radius-card`, no overlay gradient except a bottom fade for text legibility. Name below in Body 500, one-line descriptor in Small `--fg-muted`. Price and license badge in a row under it, chips with icons.

**Modals and sheets:** `--surface`, `--radius-card`, `--overlay-30` scrim, close icon button top right. Mobile approval uses a bottom sheet.

**Toasts:** pill or `--radius-card-sm`, black fill with white text for neutral, with an icon. One at a time.

**Simulation and denial (required by architecture.md):**
- Anything simulated carries a "Simulated" chip: `FlaskConical` icon, `--mist-100` fill with `--mist-ink`, 12px label, on the element itself, not only in a footer. Controlled by the flags in architecture.md section 11.
- A policy denial shows `ShieldX`, a one-sentence reason in plain language, and the next step. No raw error codes in the body. The code may appear in Mono caption below.

---

## 7. Imagery

- The house style is **grainy gradient orbs** for categories and empty heroes: soft round forms, film grain, blended **pale** color from the palette in 2.2 (for example Blush to Apricot, Mist to Lavender, Sage to Butter), on `--surface-stone`. No saturated oranges, blues or violets. Generate our own. Do not reuse ElevenLabs' assets.
- Faces on the platform are fictional or consented creators only (architecture.md rule 5). Show them in uncropped, square or 4:5 tiles with `--radius-card`.
- Product UI screenshots are shown inside a `--radius-card` frame with a 1px `--border`.
- No stock photography of generic people. No illustrations of robots, circuits or waveforms as decoration.
- Always provide `alt` text. Decorative orbs get `alt=""`.

---

## 8. Voice

- Confident, plain, sentence case. Short sentences. Verbs first on buttons.
- Concrete over adjective: "Approve in under a minute", not "Seamless approvals".
- Product and surface names are proper nouns in sentence-case text.
- CTAs: "Sign up", "Log in", "Contact sales", "Publish face", "Request permission", "Approve", "Decline". Max three words.
- Errors say what happened and what to do: "That photo is too dark. Retake it near a window."
- No exclamation marks. No emoji.

Examples of the voice, from the reference: "Bringing technology to life." "Deploy agents that talk, type, and take action." Ours should read the same way, about licensing and approval.

---

## 9. Accessibility and checks

- Contrast 4.5:1 for body, 3:1 for large text and icons that carry meaning.
- Every interactive element reachable by keyboard with the focus ring from section 6.
- Touch targets 44px on mobile approval and capture screens.
- Status is never color alone.
- Respect `prefers-reduced-motion`.
- Check each new screen at 1440px and 390px before opening a PR. Look for overflow, wrapped pills, and text under 14px.

---

## 10. Definition of done for a UI change

1. Uses tokens only. No raw hex, no raw px outside the scales above. Pastel hues are used only for their assigned roles (section 2.2).
2. Icons come from `<Icon>` and the map in section 5.
3. One primary button per view.
4. Simulated and denied states are labeled.
5. Checked at 1440px and 390px.
6. If you added a token, an icon meaning or a component variant, you updated this file in the same PR.

## Brand logos

Social platform logos (Instagram, TikTok, YouTube and others) are the only non-lucide marks. They come from `simple-icons` (CC0), render in `--ink` on a pastel tile, and appear only next to a link to that platform. Never recolor them in brand colors or use them as decoration.
