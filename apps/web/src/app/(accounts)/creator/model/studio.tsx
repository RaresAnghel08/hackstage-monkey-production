"use client";

import { Publish } from "./publish";
import { DescriptionEditor } from "./description-editor";
import { RetakeCamera } from "./retake";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import {
  ACCEPTED_TYPES, DEMO_ANGLES, checkUpload, clearDemoPhotos, loadDemoPhotos, saveDemoPhotos, toDataUrl,
  type DemoAngle, type DemoPhotos,
} from "@/lib/capture/demo-photos";
import { readScan, saveScan, deleteScan, type Vault } from "@/lib/capture/private-scan";
import type { Scan } from "@/lib/capture/reconstruct";
import dynamic from "next/dynamic";
import { generateModelAction } from "../../actions";

const Preview = dynamic(() => import("./preview").then(m => m.Preview), { ssr: false });
const AvatarStudio = dynamic(() => import("./avatar-studio").then(m => m.AvatarStudio), { ssr: false });
const STEPS = ["Checking your photos", "Aligning reference photos", "Texturing the 3D face", "Describing facial features, hair and skin"];

type Run = { kind: "idle" } | { kind: "running"; step: number } | { kind: "done" } | { kind: "error"; message: string };

export function ModelStudio({ vault, modelReady, readyAt, fictionalOnly }: { vault: Vault; modelReady: boolean; readyAt: string | null; fictionalOnly: boolean }) {
  const router = useRouter();
  const [retake, setRetake] = useState<DemoAngle | null>(null);
  const [redo, setRedo] = useState(false);
  const [photos, setPhotos] = useState<DemoPhotos>({});
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<DemoAngle, string>>>({});
  const [run, setRun] = useState<Run>({ kind: "idle" });
  const [scan, setScan] = useState<Scan | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [unsynced, setUnsynced] = useState<boolean | null>(null);
  const [reading, setReading] = useState(false);
  const [avatarPortrait, setAvatarPortrait] = useState<string | null>(null);
  const busy = reading || run.kind === "running" || !loaded;
  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const previous = await readScan(vault);
        if (active) setScan(previous);
      } catch {
        if (active) setRun({ kind: "error", message: "Could not open this browser’s saved scan. Check the original encryption key." });
      } finally {
        if (active) {
          setPhotos(loadDemoPhotos(vault.owner));
          setLoaded(true);
        }
      }
    }
    void restore();
    return () => { active = false; };
  }, [vault.owner, vault.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = DEMO_ANGLES.filter((a) => photos[a.angle]).length;
  const complete = count === DEMO_ANGLES.length;
  const showResult = scan && !redo && count === 0;

  async function onFile(angle: DemoAngle, file: File | undefined) {
    if (!file || busy) return;
    const problem = checkUpload(file);
    if (problem) return setErrors((e) => ({ ...e, [angle]: problem }));
    try {
      setReading(true);
      setConfirmed(false);
      const url = await toDataUrl(file);
      const next = { ...photos, [angle]: url };
      saveDemoPhotos(vault.owner, next);
      setPhotos(next);
      setErrors((e) => ({ ...e, [angle]: undefined }));
      setRun({ kind: "idle" });
    } catch {
      setErrors((e) => ({ ...e, [angle]: "We could not read that photo. Try another one or free browser storage." }));
    } finally {
      setReading(false);
    }
  }

  async function syncReceipt(ready: boolean) {
    setUnsynced(ready);
    try {
      const response = await generateModelAction(vault.owner, ready, confirmed);
      if (response && "error" in response) {
        setRun({ kind: "error", message: response.error });
        return;
      }
      setUnsynced(null);
      setRun({ kind: ready ? "done" : "idle" });
      router.refresh();
    } catch {
      setRun({ kind: "error", message: "Local changes saved. Reconnect to update your account status." });
    }
  }

  async function generate() {
    if (!complete || busy || (fictionalOnly && !confirmed)) return;
    setRun({ kind: "running", step: 0 });
    try {
      const { reconstruct, Retake } = await import("@/lib/capture/reconstruct");
      let result: Scan;
      try {
        result = await reconstruct(photos, step => setRun({ kind: "running", step }));
      } catch (error) {
        if (error instanceof Retake) {
          setErrors({ [error.angle]: error.message });
          return setRun({ kind: "error", message: "Retake the " + error.angle + " photo and try again. " + error.message });
        }
        throw error;
      }
      await saveScan(vault, result);
      setScan(result);
      setRedo(false);
      setConfirmed(false);
      clearDemoPhotos(vault.owner);
      setPhotos({});
      await syncReceipt(true);
    } catch {
      setRun({ kind: "error", message: "Could not finish saving the scan. Check your connection and browser storage, then retry." });
    }
  }

  async function saveDescription(text: string) {
    if (!scan?.description) return;
    setReading(true);
    try {
      const updated = { ...scan, description: { ...scan.description, text, edited: true } };
      await saveScan(vault, updated);
      setScan(updated);
    } finally { setReading(false); }
  }

  async function startOver() {
    setReading(true);
    try {
      await deleteScan(vault);
      clearDemoPhotos(vault.owner);
      setScan(null);
      setPhotos({});
      setConfirmed(false);
      setErrors({});
      await syncReceipt(false);
    } catch {
      setRun({ kind: "error", message: "Could not finish removal. Please retry." });
    } finally { setReading(false); }
  }

  function discardDraft() {
    clearDemoPhotos(vault.owner);
    setPhotos({});
    setErrors({});
    setConfirmed(false);
    setRedo(false);
    setRun({ kind: "idle" });
  }

  if (!loaded) return <p role="status">Opening your model…</p>;

  return <>
    <h1>{showResult ? "Your model asset is ready" : scan ? "Redo your model" : "Create your model"}</h1>
    <p className="lead">{showResult
      ? "Saved privately in this browser. Continue to your dashboard or try another scan."
      : scan ? "Your current model stays saved until the new one is ready."
      : "Turn three views into aligned photos and a private 3D face."}</p>
    <div className="studio">
      {retake && <RetakeCamera angle={retake} onClose={() => setRetake(null)} onPhoto={file => {
        setRetake(null);
        void onFile(retake, file);
      }} />}
      {run.kind === "error" && <p className="error" role="alert">{run.message}</p>}
      {unsynced !== null && !busy && <button className="btn secondary" onClick={() => void syncReceipt(unsynced)}>Retry status update</button>}
      {showResult ? <section className="acct-panel studio-review">
        <Preview scan={scan} />
        <div className="form-actions">
          <Link className="btn" href="/creator">Continue</Link>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => setRedo(true)}>Redo</button>
        </div>
        <AvatarStudio owner={vault.owner} scan={scan} onPortrait={setAvatarPortrait} />
        {scan.description && <details className="studio-option">
          <summary>Face description · AI draft</summary>
          <DescriptionEditor description={scan.description} busy={busy} onSave={saveDescription} />
        </details>}
        <Publish front={scan.references.front} avatar={avatarPortrait} fictionalOnly={fictionalOnly} />
        <details className="studio-option">
          <summary>Local storage</summary>
          <p className="muted">Clearing site data removes this copy.</p>
          <button type="button" className="btn-link" disabled={busy} onClick={startOver}>Delete local scan and photos</button>
        </details>
      </section> : <>
      {scan && <button className="btn-link" disabled={busy} onClick={discardDraft}>
        {count ? "Discard new photos and return to saved model" : "Return to saved model"}
      </button>}
      <section className="acct-panel studio-step" aria-labelledby="photos-title">
        <div className="studio-step-head">
          <span className="studio-n" aria-hidden="true">{complete ? <Icon name="check" size={16} /> : 1}</span>
          <div>
            <h2 id="photos-title">Add three photos</h2>
            <p className="muted">Front, left side and right side. Neutral expression, even light. {count} of 3 added.</p>
          </div>
        </div>

        <div className="studio-sources">
          <Link className="studio-source" href="/become-a-model">
            <span className="studio-source-icon" aria-hidden="true"><Icon name="camera" size={24} /></span>
            <span><strong>Scan with your camera</strong><span className="muted">Guided, with live checks. About 1 minute.</span></span>
          </Link>
          <p className="studio-or" aria-hidden="true">or upload below</p>
        </div>

        <ul className="studio-slots">
          {DEMO_ANGLES.map(({ angle, label, hint }) => {
            const url = photos[angle];
            return (
              <li key={angle} className={`studio-slot${url ? " filled" : ""}`}>
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local data URL, never uploaded
                  <img src={url} alt={`${label} photo`} />
                ) : (
                  <span className="studio-slot-empty" aria-hidden="true"><Icon name="upload" size={24} /></span>
                )}
                <div className="studio-slot-label">
                  <span className="studio-slot-title">{label}</span>
                  <span className="muted">{hint}</span>
                </div>
                <div className="studio-photo-actions">
                  {url && <button type="button" className="btn secondary small" disabled={busy}
                    aria-label={`Retake ${label.toLowerCase()} photo`} onClick={() => setRetake(angle)}>Retake</button>}
                  <label className="studio-upload">
                    <span className={url ? "btn-link" : "btn secondary small"}>Upload</span>
                    <input
                      type="file" disabled={busy}
                      accept={ACCEPTED_TYPES.join(",")}
                      aria-label={`Upload ${label.toLowerCase()} photo`}
                      onChange={(e) => { void onFile(angle, e.currentTarget.files?.[0]); e.currentTarget.value = ""; }}
                    />
                  </label>
                </div>
                {errors[angle] ? <p className="error" role="alert">{errors[angle]}</p> : null}
              </li>
            );
          })}
        </ul>
        <p className="acct-why">
          <Icon name="shieldCheck" size={16} />
          <span>Your photos stay in this browser tab. Only the finished scan is saved locally.{fictionalOnly ? " Use photos of a fictional character, not a real person." : ""}</span>
        </p>
      </section>

      {/* Step 2: generate */}
      <section className="acct-panel studio-step" aria-labelledby="generate-title">
        <div className="studio-step-head">
          <span className="studio-n" aria-hidden="true">2</span>
          <div>
            <h2 id="generate-title">Generate your model asset</h2>
            <p className="muted">
              Check each angle, build a textured 3D face and draft an editable description of facial features, hair and skin. A successful scan replaces the previous local copy.
            </p>
          </div>
        </div>

        {run.kind === "running" ? (
          <ol className="studio-progress" aria-live="polite">
            {STEPS.map((s, i) => (
              <li key={s} className={i < run.step ? "done" : i === run.step ? "current" : undefined}>
                <Icon name={i < run.step ? "check" : i === run.step ? "clock" : "circle"} size={16} />{s}
              </li>
            ))}
          </ol>
        ) : (
          <>
            {modelReady && loaded && !scan && !complete ? (
              <p className="acct-note">
                Your account records a previous run from {readyAt ?? "earlier"}. No scan is available in this browser.
              </p>
            ) : null}
            {fictionalOnly && <label className="check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />These three photos show the same fictional character.</label>}
            {!scan && count > 0 && <button className="btn-link" disabled={busy} onClick={discardDraft}>Discard draft photos</button>}
            <div className="form-actions">
              <button type="button" className="btn" disabled={!complete || busy || (fictionalOnly && !confirmed)} onClick={() => void generate()}>
                <Icon name="scanFace" size={20} />Generate my model
              </button>
              {!complete ? <span className="muted">Add all three photos first.</span> : null}
            </div>
          </>
        )}
      </section>
      </>}
    </div>
  </>;
}
