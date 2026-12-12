"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import {
  CATEGORIES, CLOTH_COLORS, HAIR_COLORS, NONE, SKIN_TONES, clearLook, defaultLook, loadLook, loadManifest, saveLook, withPreset,
  type Category, type Look, type Manifest,
} from "@/lib/avatar/look";
import type { AvatarScene, View } from "@/lib/avatar/scene";
import type { Scan } from "@/lib/capture/reconstruct";

const VIEWS: { id: View; label: string }[] = [
  { id: "full", label: "Full body" },
  { id: "three-quarter", label: "Three-quarter" },
  { id: "portrait", label: "Portrait" },
];
const AI_LABEL = "AI-generated preview";

/**
 * Character-creator style look for the scanned face: stock CC0 body, hair and
 * clothes around the creator's own face mask, so they can picture an ad.
 */
export function AvatarStudio({ owner, scan, onPortrait }: { owner: string; scan: Scan; onPortrait: (png: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<AvatarScene | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [look, setLook] = useState<Look>(() => defaultLook());
  const [tab, setTab] = useState<Category>("hair");
  const [view, setView] = useState<View>("full");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [saved, setSaved] = useState<"clean" | "dirty" | "saved">("clean");
  const [rotation, setRotation] = useState({ yaw: 0, pitch: 0 });

  // Build the scene once, then keep it in sync with the look.
  useEffect(() => {
    let active = true;
    const target = canvas.current!;
    let observer: ResizeObserver | null = null;
    async function start() {
      const [m, { AvatarScene }] = await Promise.all([loadManifest(), import("@/lib/avatar/scene")]);
      if (!active) return;
      const stored = loadLook(owner);
      const first = stored && m.presets.some(p => p.id === stored.preset) ? stored : defaultLook(m.presets[0]?.id);
      const scene = new AvatarScene(target, m);
      sceneRef.current = scene;
      scene.onRotate = (yaw, pitch) => setRotation({ yaw, pitch });
      observer = new ResizeObserver(() => scene.resize());
      observer.observe(target);
      setManifest(m);
      setLook(first);
      await scene.setFace({ glb: scan.glb, front: scan.references.front });
      await scene.apply(first);
      if (!active) return;
      scene.frameView("full");
      setState("ready");
      if (stored) onPortrait(scene.snapshot("portrait", 880, 880, null));
    }
    start().catch(() => { if (active) setState("error"); });
    return () => {
      active = false;
      observer?.disconnect();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [owner, scan]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (state !== "ready") return;
    void sceneRef.current?.apply(look).catch(() => setState("error"));
  }, [look, state]);

  function update(next: Look) {
    setLook(next);
    setSaved("dirty");
  }
  const pick = (category: Category, id: string) => update({ ...look, pick: { ...look.pick, [category]: id } });
  const recolor = (category: Category, color: string) => update({ ...look, color: { ...look.color, [category]: color } });

  function changeView(next: View) {
    setView(next);
    sceneRef.current?.frameView(next);
  }

  function save() {
    saveLook(owner, look);
    setSaved("saved");
    const scene = sceneRef.current;
    if (scene) onPortrait(scene.snapshot("portrait", 880, 880, null));
  }

  function reset() {
    clearLook(owner);
    setLook(defaultLook(look.preset));
    setSaved("clean");
    onPortrait(null);
  }

  function download() {
    const scene = sceneRef.current;
    if (!scene) return;
    const shots: [View, number, number][] = [["portrait", 1024, 1024], ["three-quarter", 1024, 1280], ["full", 1024, 1536]];
    for (const [shot, w, h] of shots) {
      const a = document.createElement("a");
      a.href = scene.snapshot(shot, w, h, AI_LABEL);
      a.download = `avatar-${shot}.png`;
      a.click();
    }
  }

  const preset = manifest?.presets.find(p => p.id === look.preset);
  const items = preset?.items.filter(i => i.category === tab) ?? [];
  const groups = tab === "hair"
    ? [{ title: "Men's styles", list: items.filter(i => i.group === "men") }, { title: "Women's styles", list: items.filter(i => i.group === "women") }]
    : [{ title: "", list: items }];
  const palette = tab === "hair" ? HAIR_COLORS : CLOTH_COLORS;
  const busy = state !== "ready";

  return (
    <section className="avatar-studio" aria-labelledby="avatar-title">
      <div className="avatar-head">
        <h2 id="avatar-title">Avatar look</h2>
        <p className="muted">
          See how you could appear in an ad. Your scan covers the face only, so the head, ears, hair, body and clothes are stock
          models you can change.
        </p>
      </div>
      <div className="avatar-grid">
        <div className="avatar-view-col">
        <div className="avatar-stage">
          <canvas ref={canvas} hidden={state === "error"} aria-label="3D avatar preview. Drag to rotate." />
          {state === "loading" && <p className="avatar-status" role="status">Loading the 3D body…</p>}
          {state === "error" && <p className="error" role="alert">The 3D avatar could not load. Refresh to try again.</p>}
          <span className="chip mist avatar-ai">AI preview · stock body</span>
          <div className="avatar-views" role="group" aria-label="Camera">
            {VIEWS.map(v => (
              <button key={v.id} type="button" className="avatar-pill" aria-pressed={view === v.id} disabled={busy} onClick={() => changeView(v.id)}>{v.label}</button>
            ))}
          </div>
        </div>
        <RotatePad yaw={rotation.yaw} pitch={rotation.pitch} disabled={busy}
          onChange={(yaw, pitch) => sceneRef.current?.setRotation(yaw, pitch)} />
        </div>

        <div className="avatar-controls">
          <fieldset disabled={busy}>
            <legend>Body</legend>
            <div className="avatar-options">
              {manifest?.presets.map(p => (
                <button key={p.id} type="button" className="avatar-pill" aria-pressed={look.preset === p.id}
                  onClick={() => p.id !== look.preset && update(withPreset(look, p.id))}>{p.label}</button>
              ))}
            </div>
            <label className="avatar-slider">
              <span>Height</span>
              <input type="range" min="-1" max="1" step="0.05" value={look.height} onChange={e => update({ ...look, height: Number(e.target.value) })} />
            </label>
            <label className="avatar-slider">
              <span>Build</span>
              <input type="range" min="-1" max="1" step="0.05" value={look.build} onChange={e => update({ ...look, build: Number(e.target.value) })} />
            </label>
            <div className="avatar-swatches" role="group" aria-label="Skin tone">
              <button type="button" className="avatar-pill small" aria-pressed={look.skin === "match"} onClick={() => update({ ...look, skin: "match" })}>Match my face</button>
              {SKIN_TONES.map(c => (
                <button key={c} type="button" className="avatar-swatch" style={{ background: c }} aria-pressed={look.skin === c}
                  aria-label={"Skin tone " + c} onClick={() => update({ ...look, skin: c })} />
              ))}
            </div>
          </fieldset>

          <fieldset disabled={busy}>
            <legend className="sr-only">Hair and clothes</legend>
            <div className="avatar-tabs" role="tablist" aria-label="Hair and clothes">
              {CATEGORIES.map(c => (
                <button key={c.id} type="button" role="tab" aria-selected={tab === c.id} className="avatar-tab" onClick={() => setTab(c.id)}>{c.label}</button>
              ))}
            </div>
            <div role="tabpanel" aria-label={CATEGORIES.find(c => c.id === tab)?.label}>
              {groups.map(g => (
                <div key={g.title || "all"} className="avatar-group">
                  {g.title && <p className="avatar-group-title">{g.title}</p>}
                  <div className="avatar-options">
                    {g.list.map(i => (
                      <button key={i.id} type="button" className="avatar-pill" aria-pressed={look.pick[tab] === i.id} onClick={() => pick(tab, i.id)}>{i.label}</button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="avatar-options">
                <button type="button" className="avatar-pill" aria-pressed={look.pick[tab] === NONE} onClick={() => pick(tab, NONE)}>
                  {tab === "hair" ? "No hair" : "None"}
                </button>
              </div>
              <div className="avatar-swatches" role="group" aria-label={tab + " color"}>
                <button type="button" className="avatar-pill small" aria-pressed={look.color[tab] === ""} onClick={() => recolor(tab, "")}>Original</button>
                {palette.map(c => (
                  <button key={c} type="button" className="avatar-swatch" style={{ background: c }} aria-pressed={look.color[tab] === c}
                    aria-label={tab + " color " + c} onClick={() => recolor(tab, c)} />
                ))}
              </div>
            </div>
          </fieldset>

          <div className="form-actions">
            <button type="button" className="btn secondary small" disabled={busy || saved !== "dirty"} onClick={save}>
              {saved === "saved" ? <><Icon name="check" size={16} />Look saved</> : "Save look"}
            </button>
            <button type="button" className="btn secondary small" disabled={busy} onClick={download}>Download renders</button>
            <button type="button" className="btn-link" disabled={busy} onClick={reset}>Reset</button>
          </div>
          <p className="muted avatar-note">
            Saved in this browser only. Renders carry an “{AI_LABEL}” label. A saved look can replace your front photo as the listing
            image when you publish.
          </p>
        </div>
      </div>
    </section>
  );
}

/**
 * XY pad for turning the character: horizontal is left-right (yaw), vertical is
 * up-down (pitch), each the full -180..180 degrees. Arrow keys step 15 degrees.
 */
function RotatePad({ yaw, pitch, disabled, onChange }: {
  yaw: number; pitch: number; disabled: boolean; onChange: (yaw: number, pitch: number) => void;
}) {
  const pad = useRef<HTMLDivElement>(null);
  function fromPointer(e: React.PointerEvent<HTMLDivElement>) {
    const box = pad.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
    const y = Math.max(0, Math.min(1, (e.clientY - box.top) / box.height));
    onChange(Math.round(x * 360 - 180), Math.round(y * 360 - 180));
  }
  function onKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -15], ArrowDown: [0, 15] }[e.key];
    if (e.key === "Home") { e.preventDefault(); onChange(0, 0); return; }
    if (!step) return;
    e.preventDefault();
    onChange(yaw + step[0]!, pitch + step[1]!);
  }
  const deg = (d: number) => `${Math.round(d)}°`;
  return (
    <div className="avatar-rotate">
      <div
        ref={pad}
        className="avatar-rotate-pad"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label="Rotate character. Left and right turn it around, up and down tip it over. Home resets."
        aria-valuemin={-180}
        aria-valuemax={180}
        aria-valuenow={Math.round(yaw)}
        aria-valuetext={`Left-right ${deg(yaw)}, up-down ${deg(pitch)}`}
        onKeyDown={disabled ? undefined : onKey}
        onPointerDown={disabled ? undefined : e => { e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e); }}
        onPointerMove={disabled ? undefined : e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e); }}
      >
        <span className="avatar-rotate-dot" style={{ left: `${((yaw + 180) / 360) * 100}%`, top: `${((pitch + 180) / 360) * 100}%` }} />
      </div>
      <div className="avatar-rotate-info">
        <span className="avatar-rotate-title">Rotate 360°</span>
        <span className="muted">Left-right {deg(yaw)}</span>
        <span className="muted">Up-down {deg(pitch)}</span>
        <button type="button" className="btn-link" disabled={disabled} onClick={() => onChange(0, 0)}>Face front</button>
      </div>
    </div>
  );
}
