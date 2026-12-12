import "server-only";
import { createHmac } from "node:crypto";
import type { Vault } from "@/lib/capture/private-scan";

export function scanVault(userId: string): Vault {
  const secret = process.env.SCAN_VAULT_SECRET;
  if (!secret || secret.length < 32) throw new Error("Set SCAN_VAULT_SECRET for private model storage.");
  const key = createHmac("sha256", secret).update("local-scan-v1:" + userId).digest("base64");
  return { owner: "scan:" + userId, key };
}
