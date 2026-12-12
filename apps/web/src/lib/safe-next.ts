/** Only same-site paths, so a crafted link cannot send people elsewhere after sign-in. */
export function safeNext(v: string | null | undefined): string | null {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.includes("\\") ? v : null;
}
