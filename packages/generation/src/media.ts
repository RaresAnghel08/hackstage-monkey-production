const LOCAL = /^(localhost|.*\.localhost|.*\.local|.*\.internal|\[.*\]|\d+\.\d+\.\d+\.\d+)$/i;

/**
 * Bounded HTTPS download of a provider's output. Refuses IP literals and local names, and never
 * follows redirects, so a provider response cannot point the server at an internal address.
 */
export async function downloadMedia(
  rawUrl: string,
  maxBytes: number,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 60_000,
): Promise<Buffer> {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:") throw new Error("Provider returned a non-HTTPS file URL");
  if (LOCAL.test(url.hostname)) throw new Error("Provider returned a local file URL");
  const res = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(Math.max(1000, timeoutMs)) });
  if (!res.ok || !res.body) throw new Error(`Provider file download failed (${res.status})`);
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new Error("Provider file is too large");
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("Provider file is too large");
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
