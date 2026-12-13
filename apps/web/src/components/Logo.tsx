/**
 * Statueto mark: the official logo file (public/logo.png, 91×130, transparent background),
 * used as-is everywhere. Decorative next to the "Statueto" wordmark, so it has empty alt text.
 */
export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static brand mark; no resizing needed
    <img
      className={className}
      src="/logo.png"
      alt=""
      aria-hidden="true"
      width={Math.round((size * 91) / 130)}
      height={size}
      decoding="async"
    />
  );
}
