/** Grainy gradient panel with a thin line pattern, used as the top of each content card. */

export type ArtVariant = "waves" | "ribbons" | "bubbles" | "weave";

export interface ArtPalette {
  /** Left to right colour stops of the base gradient: pastel tokens only (design-rules.md 2.2, 7). */
  readonly stops: readonly [string, string, string, string];
}

export const PALETTES = {
  blushApricot: { stops: ["var(--blush-200)", "var(--apricot-200)", "var(--butter-200)", "var(--apricot-100)"] },
  mistLavender: { stops: ["var(--mist-200)", "var(--lavender-200)", "var(--blush-100)", "var(--lavender-200)"] },
  sageButter: { stops: ["var(--sage-200)", "var(--butter-200)", "var(--sage-100)", "var(--butter-100)"] },
  apricotBlush: { stops: ["var(--apricot-200)", "var(--blush-200)", "var(--lavender-100)", "var(--blush-100)"] },
} as const satisfies Record<string, ArtPalette>;

export type PaletteName = keyof typeof PALETTES;

function Pattern({ id, variant }: { id: string; variant: ArtVariant }) {
  switch (variant) {
    case "waves":
      return (
        <pattern id={id} width="120" height="56" patternUnits="userSpaceOnUse">
          <path d="M0 28 C20 -4 40 -4 60 28 S100 60 120 28" />
        </pattern>
      );
    case "ribbons":
      return (
        <pattern id={id} width="90" height="90" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
          <path d="M0 45 C22 45 22 10 45 10 S68 45 90 45" />
          <path d="M0 90 C22 90 22 55 45 55 S68 90 90 90" />
        </pattern>
      );
    case "bubbles":
      return (
        <pattern id={id} width="80" height="80" patternUnits="userSpaceOnUse">
          <rect x="8" y="8" width="64" height="64" rx="28" />
          <circle cx="40" cy="40" r="14" />
        </pattern>
      );
    case "weave":
      return (
        <pattern id={id} width="72" height="72" patternUnits="userSpaceOnUse">
          <path d="M0 18 H24 a12 12 0 0 1 12 12 V42 a12 12 0 0 0 12 12 H72" />
          <path d="M36 0 V6 a12 12 0 0 0 12 12 H72 M0 54 H12 a12 12 0 0 1 12 12 V72" />
        </pattern>
      );
  }
}

export function CardArt({
  uid,
  palette,
  variant,
  badge,
}: {
  uid: string;
  palette: PaletteName;
  variant: ArtVariant;
  badge: string;
}) {
  const { stops } = PALETTES[palette];
  const patternId = `pat-${uid}`;
  const noiseId = `noise-${uid}`;

  return (
    <div
      className="card-art"
      style={{
        background: `radial-gradient(60% 90% at 50% 40%, rgb(255 255 255 / 0.55), transparent 70%), linear-gradient(90deg, ${stops.join(", ")})`,
      }}
    >
      <svg className="card-art-svg" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice">
        <defs>
          <Pattern id={patternId} variant={variant} />
          <filter id={noiseId} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>
        <rect width="100%" height="100%" filter={`url(#${noiseId})`} opacity="0.4" style={{ mixBlendMode: "overlay" }} />
        <rect
          width="100%"
          height="100%"
          fill="none"
          stroke="none"
          style={{ fill: `url(#${patternId})` }}
          className="card-art-lines"
        />
      </svg>
      <span className="card-badge">{badge}</span>
    </div>
  );
}
