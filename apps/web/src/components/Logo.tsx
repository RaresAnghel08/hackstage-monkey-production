/** Statueto mark: a bust inside a double arch. Strokes follow `currentColor`. */
export const LOGO_PATHS = [
  "M8 30a24 24 0 0 1 48 0v32L32 76 8 62Z",
  "M13 30a19 19 0 0 1 38 0v29L32 70 13 59Z",
  "M24 33C23.6 25.5 27.6 21 33 21s8.8 4.3 8.2 10.5C40.8 37.5 38 43 32.6 43c-5 0-8-5-8.6-10Z",
  "M24.3 31.2c3.7-.6 7.3-3.4 8.3-7.2 1.6 3.8 5 6.2 8.7 6.3",
  "M29 41.5v4c-6.5 1.5-10.8 5.5-11.6 15.7",
  "M36.4 41.3v4.2c6.1 1.5 10.2 5.5 10.2 15.7",
] as const;

export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 80"
      width={Math.round(size * 0.8)}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {LOGO_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
