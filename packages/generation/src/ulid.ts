import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Prefixed ULID, same format as the capture service (architecture.md §5). */
export function newId(prefix: "drf", nowMs: number = Date.now()): string {
  let value = (BigInt(nowMs) & ((1n << 48n) - 1n)) << 80n;
  value |= BigInt("0x" + randomBytes(10).toString("hex"));
  let out = "";
  for (let i = 0; i < 26; i++) {
    out = ALPHABET[Number(value & 31n)] + out;
    value >>= 5n;
  }
  return `${prefix}_${out}`;
}
