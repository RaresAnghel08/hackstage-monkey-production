"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { readScan, type Vault } from "@/lib/capture/private-scan";
import type { Scan } from "@/lib/capture/reconstruct";

const FaceViewer = dynamic(() => import("./model/preview").then(m => m.FaceViewer), { ssr: false });

export function SavedModel({ vault: { owner, key }, readyAt }: { vault: Vault; readyAt?: string }) {
  const [scan, setScan] = useState<Scan | null | undefined>();
  useEffect(() => {
    let active = true;
    readScan({ owner, key }).catch(() => null).then(result => {
      if (active) setScan(result);
    });
    return () => { active = false; };
  }, [owner, key, readyAt]);

  return (
    <section className={`acct-card-tint model-hero${scan === null ? "" : " model-saved"}`} aria-labelledby="model-title">
      {scan !== null && <div className="model-saved-view">
        {scan ? <FaceViewer scan={scan} /> : <p role="status">Opening your model…</p>}
      </div>}
      <div>
        <h2 id="model-title">{scan === null ? "Your saved model" : "Your model asset is ready"}</h2>
        <p className="model-hero-sub">
          {scan === null
            ? "This browser couldn’t open your model. Try the browser where you created it or scan again."
            : "Drag the slider to rotate your model."}
        </p>
        <div className="form-actions">
          <Link className="btn" href="/creator/model">Open model studio</Link>
          <Link className="btn secondary" href="/become-a-model"><Icon name="camera" size={20} />Scan again</Link>
        </div>
      </div>
    </section>
  );
}
