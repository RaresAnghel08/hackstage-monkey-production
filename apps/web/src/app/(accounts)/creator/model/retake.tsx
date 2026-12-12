"use client";

import { useEffect, useRef, useState } from "react";
import { DEMO_ANGLES, type DemoAngle } from "@/lib/capture/demo-photos";

export function RetakeCamera({ angle, onClose, onPhoto }: {
  angle: DemoAngle;
  onClose: () => void;
  onPhoto: (photo: File) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState<number | null>(null);
  const shot = DEMO_ANGLES.find(item => item.angle === angle)!;

  useEffect(() => {
    const modal = dialog.current!;
    const player = video.current!;
    modal.showModal();
    let closed = false;
    let stream: MediaStream | undefined;
    const stop = () => stream?.getTracks().forEach(track => track.stop());
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: "user", width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (closed) return stop();
        player.srcObject = stream;
        await player.play();
      } catch {
        if (!closed) setError("Camera unavailable. Check camera permissions or cancel and upload a photo.");
      }
    }
    void open();
    return () => { closed = true; stop(); player.srcObject = null; modal.close(); };
  }, []);

  useEffect(() => {
    if (seconds === null) return;
    if (seconds > 0) {
      const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
      return () => clearTimeout(timer);
    }
    const player = video.current!;
    const canvas = document.createElement("canvas");
    canvas.width = player.videoWidth;
    canvas.height = player.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx || !canvas.width || player.readyState < 2) {
      queueMicrotask(() => setError("Camera interrupted. Cancel and try again."));
      return;
    }
    ctx.drawImage(player, 0, 0);
    canvas.toBlob(blob => {
      if (!player.isConnected) return;
      if (blob) onPhoto(new File([blob], angle + ".jpg", { type: blob.type }));
      else setError("Could not take this photo. Cancel and try again.");
    }, "image/jpeg", 0.95);
  }, [seconds, angle, onPhoto]);

  return <dialog className="studio-camera" ref={dialog} onCancel={onClose} aria-labelledby="camera-title">
    <h2 id="camera-title">Retake {shot.label.toLowerCase()} photo</h2>
    <p>{shot.hint}. Hold still until the countdown ends.</p>
    <video ref={video} muted playsInline onPlaying={() => setReady(true)} hidden={!!error} />
    {error && <p className="error" role="alert">{error}</p>}
    <div className="form-actions">
      {!error && <button className="btn" disabled={!ready || seconds !== null}
        onClick={() => setSeconds(3)} aria-live="polite">
        {seconds === null ? "Take photo in 3s" : seconds || "Saving…"}
      </button>}
      <button className="btn secondary" onClick={onClose}>Cancel</button>
    </div>
  </dialog>;
}
