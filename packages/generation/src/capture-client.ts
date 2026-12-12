import type { Angle, AssetStatus, IdentityPackageV1 } from "./types.js";

export interface CaptureApi {
  assetStatus(assetId: string): Promise<AssetStatus>;
  getPackage(assetId: string, version: number): Promise<IdentityPackageV1>;
  getReference(assetId: string, version: number, angle: Angle): Promise<Buffer>;
}

export class CaptureHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Client for the capture service's internal API (architecture.md §7.3). */
export class CaptureClient implements CaptureApi {
  constructor(private baseUrl: string, private token: string) {
    if (token.length < 16) throw new Error("CAPTURE_INTERNAL_TOKEN must be set");
  }

  private async get(path: string): Promise<Response> {
    const res = await fetch(this.baseUrl.replace(/\/$/, "") + path, {
      headers: { "X-Internal-Token": this.token },
    });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        detail = ((await res.json()) as { detail?: string }).detail ?? detail;
      } catch {}
      throw new CaptureHttpError(res.status, `capture ${res.status}: ${detail}`);
    }
    return res;
  }

  async assetStatus(assetId: string): Promise<AssetStatus> {
    return (await (await this.get(`/identity-assets/${encodeURIComponent(assetId)}/status`)).json()) as AssetStatus;
  }

  async getPackage(assetId: string, version: number): Promise<IdentityPackageV1> {
    const res = await this.get(`/identity-packages/${encodeURIComponent(assetId)}/versions/${version}`);
    return (await res.json()) as IdentityPackageV1;
  }

  async getReference(assetId: string, version: number, angle: Angle): Promise<Buffer> {
    const res = await this.get(
      `/identity-packages/${encodeURIComponent(assetId)}/versions/${version}/references/${angle}`,
    );
    return Buffer.from(await res.arrayBuffer());
  }
}
