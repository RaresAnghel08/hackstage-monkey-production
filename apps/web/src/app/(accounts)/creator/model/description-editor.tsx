"use client";

import { useState } from "react";
import type { Scan } from "@/lib/capture/reconstruct";

export function DescriptionEditor({ description, busy, onSave }: {
  description: NonNullable<Scan["description"]>;
  busy: boolean;
  onSave: (text: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState(false);
  async function save() {
    if (!draft?.trim()) return;
    try {
      await onSave(draft.trim());
      setDraft(null);
    } catch { setError(true); }
  }
  return <div className="studio-description">
    <p className="muted">{description.edited ? "Edited AI draft" : "AI draft"} · {description.source}</p>
    <p className="muted">Estimates from the front photo. Edit anything that looks off. Changes affect only this private text.</p>
    {description.partial && <p role="status">Hair and skin analysis was unavailable. You can add those details by hand.</p>}
    {draft === null ? <>
      <p className="studio-copy">{description.text}</p>
      <button className="btn secondary" disabled={busy} onClick={() => {
        setError(false);
        setDraft(description.text);
      }}>Edit description</button>
    </> : <>
      <textarea aria-label="Face description" rows={16} value={draft} disabled={busy}
        onChange={event => setDraft(event.target.value)} />
      {error && <p role="alert" className="error">Could not save your edits. Check browser storage and retry.</p>}
      <div className="form-actions">
        <button className="btn" disabled={busy || !draft.trim()} onClick={save}>Save description</button>
        <button className="btn secondary" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
      </div>
    </>}
  </div>;
}
