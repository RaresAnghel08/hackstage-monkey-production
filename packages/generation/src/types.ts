/** Shapes shared with the capture module. `contracts/identity-package.v1.schema.json` is authoritative. */

export type Angle =
  | "front"
  | "three_quarter_left"
  | "three_quarter_right"
  | "profile_left"
  | "profile_right";

export type IdentityKind = "real_creator" | "fictional" | "synthetic";

export interface IdentityPackageV1 {
  schema: "identity-package/v1";
  asset_id: string;
  version: number;
  identity_kind: IdentityKind;
  content_hash: string;
  references: { angle: Angle; uri: string; sha256: string; width: number; height: number }[];
  provider_handles: Record<string, string>;
}

export interface AssetStatus {
  asset_id: string;
  identity_kind: IdentityKind;
  latest_version: number;
  content_hash: string;
  usable_for_generation: boolean;
  consent: { consent_id: string; active: boolean; expires_at: string; scopes: string[] } | null;
}

export type AspectRatio = "9:16" | "16:9" | "4:3" | "3:4" | "1:1" | "2:3" | "3:2";
export type Resolution = "720p" | "1080p";

export interface DraftRequest {
  asset_id: string;
  version: number;
  prompt: string;
  aspect_ratio?: AspectRatio;
  resolution?: Resolution;
  seed?: number;
}

/** Inputs the adapter needs; built by DraftService after the guard passes. */
export interface DraftJob extends DraftRequest {
  draft_id: string;
  identity_kind: IdentityKind;
  front_reference_png: Buffer;
}

export interface DraftResult {
  provider: string;
  provider_request_id: string | null;
  image_urls: string[];
}

/** architecture.md §10, trimmed to what the first provider needs. */
export interface GenerationAdapter {
  id: string;
  supports(output: "image" | "video"): boolean;
  generate(job: DraftJob): Promise<DraftResult>;
}

/** One outbox event from capture's pull feed. Payloads hold ids and hashes only. */
export interface CaptureEvent {
  seq: number;
  event_id: string;
  type: string;
  occurred_at: string;
  payload: Record<string, unknown>;
}

export interface EventsPage {
  stream_id: string;
  events: CaptureEvent[];
  next_after: number;
}
