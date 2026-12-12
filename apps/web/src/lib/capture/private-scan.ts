import { get, set, del } from "idb-keyval";
import type { Scan } from "./reconstruct";

export type Vault = { owner: string; key: string };
async function keyFor(vault: Vault) {
  return crypto.subtle.importKey("raw", Uint8Array.from(atob(vault.key), c => c.charCodeAt(0)), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function saveScan(vault: Vault, scan: Scan) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const refs = new TextEncoder().encode(JSON.stringify({ ...scan.references, description: scan.description }));
  const bytes = new Uint8Array(4 + refs.length + scan.glb.byteLength);
  new DataView(bytes.buffer).setUint32(0, refs.length);
  bytes.set(refs, 4);
  bytes.set(new Uint8Array(scan.glb), 4 + refs.length);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFor(vault), bytes);
  await set(vault.owner, { iv, data });
}

export async function readScan(vault: Vault): Promise<Scan | null> {
  const record = await get<{ iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }>(vault.owner);
  if (!record) return null;
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: record.iv }, await keyFor(vault), record.data);
  const offset = 4 + new DataView(bytes).getUint32(0);
  const { description, ...references } = JSON.parse(new TextDecoder().decode(bytes.slice(4, offset)));
  return { references, description, glb: bytes.slice(offset) };
}

export const deleteScan = (vault: Vault) => del(vault.owner);
