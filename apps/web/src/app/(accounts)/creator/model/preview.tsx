"use client";

import { useEffect, useRef, useState } from "react";
import { Mesh, PerspectiveCamera, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DEMO_ANGLES } from "@/lib/capture/demo-photos";
import type { Scan } from "@/lib/capture/reconstruct";

export function FaceViewer({ scan }: { scan: Scan }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rotation = useRef<HTMLInputElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const target = canvas.current!;
    const slider = rotation.current!;
    let disposed = false;
    let cleanup = () => {};
    async function render() {
      const { scene } = await new GLTFLoader().parseAsync(scan.glb, "");
      function release() {
        scene.traverse(obj => {
          if (obj instanceof Mesh) {
            obj.geometry.dispose();
            obj.material.map?.image?.close?.();
            obj.material.map?.dispose();
            obj.material.dispose();
          }
        });
      }
      if (disposed) return release();
      cleanup = release;
      const renderer = new WebGLRenderer({ canvas: target, antialias: true, alpha: true });
      renderer.setSize(768, 768, false);
      const camera = new PerspectiveCamera(35, 1, 0.01, 2);
      camera.position.z = 0.46;
      const draw = () => {
        scene.rotation.y = Number(slider.value) * Math.PI / 180;
        renderer.render(scene, camera);
      };
      slider.addEventListener("input", draw);
      cleanup = () => { slider.removeEventListener("input", draw); renderer.dispose(); release(); };
      draw();
    }
    render().catch(() => { if (!disposed) setUnavailable(true); });
    return () => { disposed = true; cleanup(); };
  }, [scan.glb]);
  return <div>
    <canvas ref={canvas} hidden={unavailable} aria-label="Textured 3D face" style={{ width: "100%", aspectRatio: "1", background: "var(--lavender-100)", borderRadius: 16 }} />
    <input ref={rotation} hidden={unavailable} aria-label="Rotate face" type="range" min="-75" max="75" defaultValue="0" style={{ width: "100%" }} />
    {unavailable && <>
      {/* eslint-disable-next-line @next/next/no-img-element -- private local reference */}
      <img src={scan.references.front} alt="Front reference" style={{ width: "100%", borderRadius: 16 }} />
      <p className="muted">Showing the front photo. 3D preview unavailable.</p>
    </>}
  </div>;
}

export function Preview({ scan }: { scan: Scan }) {
  const download = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([scan.glb], { type: "model/gltf-binary" }));
    download.current!.href = url;
    return () => URL.revokeObjectURL(url);
  }, [scan.glb]);
  return <>
    <div className="studio-result">
      <FaceViewer scan={scan} />
      <div>
        <h2>Estimated 3D face</h2>
        <p className="muted">Rotate to inspect the surface. Depth and scale are approximate. Hair, ears and the back of the head are excluded.</p>
        <a className="btn secondary small" ref={download} download="face.glb">Save GLB</a>
      </div>
    </div>
    <ul className="studio-slots">
      {DEMO_ANGLES.map(({ angle, label }) => <li className="studio-slot" key={angle}>
        <a href={scan.references[angle]} download={angle + ".png"}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private, local PNG */}
          <img style={{ aspectRatio: "1" }} src={scan.references[angle]} alt={label + " reference"} />
          {label} PNG
        </a>
      </li>)}
    </ul>
  </>;
}
