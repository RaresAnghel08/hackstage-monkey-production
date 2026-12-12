"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveDemoPhotos, toDataUrl, type DemoPhotos } from "@/lib/capture/demo-photos";
import { Icon, type IconName } from "@/components/Icon";
import {
  THRESHOLDS,
  cueFor,
  exposure,
  grayFromRgba,
  issuesFor,
  lightingRatio,
  poseFromMatrix,
  sharpness,
  type Angle,
  type FrameMeasure,
  type Issue,
} from "@/lib/capture/checks";
import { bridgeEdgeScore, looksLikeGlasses, medianScore, type Point } from "@/lib/capture/glasses";
import { createFaceLandmarker, type FaceLandmarker } from "@/lib/capture/landmarker";

// Three shots, per the three-photo prototype spec (docs/adr/0009): front, then each side turned
// about 45-60 degrees with the same lens, distance and light.
interface Shot {
  readonly angle: Angle;
  readonly label: string;
  readonly instruction: string;
  readonly arrow: "left" | "right" | null;
}

const SHOTS: readonly Shot[] = [
  { angle: "front", label: "Front", instruction: "Look straight at the camera.", arrow: null },
  { angle: "left", label: "Left side", instruction: "Slowly turn your head to your left, about halfway.", arrow: "left" },
  { angle: "right", label: "Right side", instruction: "Slowly turn your head to your right, about halfway.", arrow: "right" },
];

const HOLD_MS = 700; // the pose must pass every check this long before the photo is taken
const PIXEL_CHECK_MS = 150; // sharpness, light and glasses run on pixels, so less often
const GLASSES_WINDOW = 7;
const EXPRESSION_KEYS = ["jawOpen", "mouthSmileLeft", "mouthSmileRight"];
const CROP_MARGIN = 0.15; // room around the face box for the pixel checks

type Phase = "intro" | "starting" | "camera" | "review" | "error";

interface Photo {
  readonly url: string;
  readonly blob: Blob;
}

interface Live {
  readonly cue: string;
  readonly issue: Issue | null;
  readonly hold: number; // 0..1
}

const IDLE: Live = { cue: "Starting the camera.", issue: null, hold: 0 };

function cameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera access is blocked. Allow the camera for this site in your browser settings, then try again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "We could not find a camera. Connect one, or switch to a phone, then try again.";
  }
  if (name === "NotReadableError") {
    return "Another app is using the camera. Close it, then try again.";
  }
  return "The face guide could not start. Check your connection, then try again.";
}

export function FaceCapture({ owner }: { owner: string }) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [error, setError] = useState("");
  const [index, setIndex] = useState(0);
  const [photos, setPhotos] = useState<Partial<Record<Angle, Photo>>>({});
  const [live, setLive] = useState<Live>(IDLE);
  const [glassesDismissed, setGlassesDismissed] = useState(false);
  const [flash, setFlash] = useState(false);
  const [handoffError, setHandoffError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const router = useRouter();
  const audio = useRef<AudioContext | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [previousShot, setPreviousShot] = useState("");
  const beep = useCallback((frequency: number, duration: number) => {
    const context = audio.current;
    if (!context || context.state !== "running") return;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.frequency.value = frequency;
    volume.gain.setValueAtTime(0.12, context.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
    oscillator.connect(volume).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + duration);
  }, []);

  /** Hands the photos to the model page in this tab only (sessionStorage); nothing is uploaded. */
  const handOffPhotos = async () => {
    setSubmitted(true);
    try {
      const out: DemoPhotos = {};
      for (const s of SHOTS) {
        const p = photos[s.angle];
        if (p) out[s.angle] = await toDataUrl(p.blob);
      }
      saveDemoPhotos(owner, out);
      router.push("/creator/model");
    } catch {
      setSubmitted(false);
      setHandoffError("This tab could not save the photos. Free browser storage and try again.");
    }
  };

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const tickRef = useRef<() => void>(() => undefined);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Mutable loop state, kept out of React so the loop does not re-render 30 times a second.
  const loop = useRef({
    shutterAt: 0,
    count: 0,
    index: 0,
    retakeOnly: false,
    glassesDismissed: false,
    holdStart: 0,
    lastPixelCheck: 0,
    lastUi: 0,
    pixel: { sharpness: null, exposure: null, lightingRatio: null } as Pick<FrameMeasure, "sharpness" | "exposure" | "lightingRatio">,
    glassesScores: [] as number[],
    capturing: false,
  });

  const shot = SHOTS[index] ?? SHOTS[0]!;

  const cancelTimer = useCallback(() => {
    loop.current.shutterAt = 0;
    loop.current.count = 0;
    setSeconds(0);
  }, []);

  const armShutter = () => {
    if (loop.current.capturing || loop.current.shutterAt) return;
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume().then(() => {
        if (loop.current.count === 3) beep(660, 0.15);
      }).catch(() => undefined);
    } catch { /* Visual countdown still works without Web Audio. */ }
    loop.current.shutterAt = performance.now() + 3000;
    loop.current.count = 3;
    setSeconds(3);
    setPreviousShot("");
    setLive({ cue: shot.instruction, issue: null, hold: 0 });
  };

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) cancelTimer();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void audio.current?.close();
      audio.current = null;
    };
  }, [cancelTimer]);

  const stopCamera = useCallback(() => {
    loop.current.shutterAt = 0;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  // Release camera, model and photo URLs when the page goes away.
  useEffect(() => {
    return () => {
      stopCamera();
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, [stopCamera]);

  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => Object.values(photosRef.current).forEach((p) => p && URL.revokeObjectURL(p.url)), []);

  useEffect(() => {
    loop.current.glassesDismissed = glassesDismissed;
  }, [glassesDismissed]);

  const takePhoto = useCallback(async (still?: HTMLCanvasElement) => {
    const video = videoRef.current;
    const state = loop.current;
    const current = SHOTS[state.index];
    if (!video || !current || state.capturing) return;
    state.capturing = true;
    const canvas = still ?? document.createElement("canvas");
    if (!still) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d")?.drawImage(video, 0, 0);
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.95));
    state.capturing = false;
    if (video !== videoRef.current || !streamRef.current) return;
    if (!blob) {
      cancelTimer();
      setLive({ cue: "Could not save this photo. Try again.", issue: null, hold: 0 });
      return;
    }
    cancelTimer();
    if (still) beep(1046, 0.55);
    setPreviousShot(current.label + " saved. Face the screen again.");

    setFlash(true);
    window.setTimeout(() => setFlash(false), 180);
    setPhotos((prev) => {
      const old = prev[current.angle];
      if (old) URL.revokeObjectURL(old.url);
      return { ...prev, [current.angle]: { url: URL.createObjectURL(blob), blob } };
    });

    state.holdStart = 0;
    state.glassesScores = [];
    const next = state.retakeOnly ? SHOTS.length : state.index + 1;
    if (next >= SHOTS.length) {
      stopCamera();
      setPhase("review");
      return;
    }
    state.index = next;
    setIndex(next);
    setLive({ cue: SHOTS[next]!.instruction, issue: null, hold: 0 });
  }, [stopCamera, cancelTimer, beep]);

  const tick = useCallback(() => {
    rafRef.current = requestAnimationFrame(() => tickRef.current());
    const video = videoRef.current;
    const landmarker = landmarkerRef.current;
    const state = loop.current;
    const current = SHOTS[state.index];
    if (!video || !landmarker || !current || video.readyState < 2 || state.capturing) return;

    const now = performance.now();
    // Side shots use the preview only for framing. Analyze the exact still
    // at the shutter, then wait for the user to start the next shot.
    let still: HTMLCanvasElement | undefined;
    if (current.angle !== "front") {
      if (!state.shutterAt) return;
      const remaining = Math.ceil((state.shutterAt - now) / 1000);
      if (remaining > 0) {
        if (remaining !== state.count) {
          state.count = remaining;
          setSeconds(remaining);
          beep(660, 0.15);
        }
        return;
      }
      still = document.createElement("canvas");
      still.width = video.videoWidth;
      still.height = video.videoHeight;
      still.getContext("2d")!.drawImage(video, 0, 0);
      state.lastPixelCheck = -Infinity;
      state.glassesScores = [];
      state.pixel = { sharpness: null, exposure: null, lightingRatio: null };
    }
    const result = landmarker.detectForVideo(still ?? video, now);
    const faces = result.faceLandmarks.length;
    const landmarks = result.faceLandmarks[0];
    const matrix = result.facialTransformationMatrixes[0];
    const W = video.videoWidth;
    const H = video.videoHeight;

    let measure: FrameMeasure;
    if (!landmarks || !matrix) {
      measure = { faces: 0, pose: null, faceHeightPx: 0, landmarkVisibility: 0, expression: 0, sharpness: null, exposure: null, lightingRatio: null, glasses: null };
    } else {
      const xs = landmarks.map((p) => p.x);
      const ys = landmarks.map((p) => p.y);
      const inside = landmarks.filter((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1).length / landmarks.length;
      const clamp = (v: number) => Math.min(1, Math.max(0, v));
      const box = {
        x: clamp(Math.min(...xs)) * W,
        y: clamp(Math.min(...ys)) * H,
        w: (clamp(Math.max(...xs)) - clamp(Math.min(...xs))) * W,
        h: (clamp(Math.max(...ys)) - clamp(Math.min(...ys))) * H,
      };
      const shapes = result.faceBlendshapes[0]?.categories ?? [];
      const expression = Math.max(0, ...shapes.filter((c) => EXPRESSION_KEYS.includes(c.categoryName)).map((c) => c.score));

      // Pixel checks on the face crop, a few times a second.
      if (now - state.lastPixelCheck > PIXEL_CHECK_MS && box.w > 8 && box.h > 8) {
        state.lastPixelCheck = now;
        const canvas = (canvasRef.current ??= document.createElement("canvas"));
        const mx = box.w * CROP_MARGIN;
        const my = box.h * CROP_MARGIN;
        const cx0 = Math.max(0, Math.floor(box.x - mx));
        const cy0 = Math.max(0, Math.floor(box.y - my));
        const cw = Math.min(W, Math.ceil(box.x + box.w + mx)) - cx0;
        const ch = Math.min(H, Math.ceil(box.y + box.h + my)) - cy0;
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx && cw > 2 && ch > 2) {
          ctx.drawImage(still ?? video, cx0, cy0, cw, ch, 0, 0, cw, ch);
          const gray = grayFromRgba(ctx.getImageData(0, 0, cw, ch).data, cw, ch);
          state.pixel = { sharpness: sharpness(gray), exposure: exposure(gray), lightingRatio: lightingRatio(gray) };
          if (box.h >= THRESHOLDS.minFaceHeightPx) {
            const local: Point[] = landmarks.map((p) => ({ x: (p.x * W - cx0) / cw, y: (p.y * H - cy0) / ch }));
            const score = bridgeEdgeScore(gray, local);
            if (score !== null) state.glassesScores = [...state.glassesScores, score].slice(-GLASSES_WINDOW);
          }
        }
      }

      measure = {
        faces,
        pose: poseFromMatrix(matrix.data),
        faceHeightPx: box.h,
        landmarkVisibility: inside,
        expression,
        ...state.pixel,
        glasses: state.glassesDismissed ? false : looksLikeGlasses(medianScore(state.glassesScores)),
      };
    }

    const issues = issuesFor(current.angle, measure);
    const ready = issues.length === 0 && measure.sharpness !== null;
    if (still) {
      if (ready) {
        void takePhoto(still);
      } else {
        cancelTimer();
        beep(220, 0.6);
        const issue = issues[0] ?? null;
        const cue = issue ? cueFor(issue, current.angle) : "Keep your face inside the oval.";
        setLive({ cue: "Try again. " + cue, issue, hold: 0 });
      }
      return;
    }
    if (ready) {
      if (state.holdStart === 0) state.holdStart = now;
    } else {
      state.holdStart = 0;
    }
    const hold = state.holdStart === 0 ? 0 : Math.min(1, (now - state.holdStart) / HOLD_MS);

    if (now - state.lastUi > 100 || hold >= 1) {
      state.lastUi = now;
      const issue = issues[0] ?? null;
      setLive({ cue: issue ? cueFor(issue, current.angle) : "Hold still.", issue, hold });
    }
    if (hold >= 1) void takePhoto();
  }, [takePhoto, cancelTimer, beep]);

  useEffect(() => {
    tickRef.current = tick;
  }, [tick]);

  // Attach the camera to the preview once the camera view has mounted, then start the loop.
  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (phase !== "camera" || !video || !stream) return;
    let cancelled = false;
    video.srcObject = stream;
    void video
      .play()
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        setLive({ cue: SHOTS[loop.current.index]!.instruction, issue: null, hold: 0 });
        rafRef.current = requestAnimationFrame(() => tickRef.current());
      });
    return () => {
      cancelled = true;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [phase]);

  const startCamera = useCallback(
    async (startIndex: number, retakeOnly: boolean) => {
      cancelTimer();
      setPreviousShot("");
      setPhase("starting");
      setError("");
      setLive(IDLE);
      Object.assign(loop.current, { index: startIndex, retakeOnly, holdStart: 0, glassesScores: [], pixel: { sharpness: null, exposure: null, lightingRatio: null } });
      setIndex(startIndex);
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("no camera API", "NotFoundError");
        const [stream, landmarker] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          }),
          landmarkerRef.current ? Promise.resolve(landmarkerRef.current) : createFaceLandmarker(),
        ]);
        landmarkerRef.current = landmarker;
        streamRef.current = stream;
        setPhase("camera"); // the effect below attaches the stream once the <video> exists
      } catch (e) {
        stopCamera();
        setError(cameraError(e));
        setPhase("error");
      }
    },
    [stopCamera, cancelTimer],
  );

  const retake = (angle: Angle) => {
    setSubmitted(false);
    void startCamera(SHOTS.findIndex((s) => s.angle === angle), true);
  };

  const deleteAll = () => {
    Object.values(photos).forEach((p) => p && URL.revokeObjectURL(p.url));
    setPhotos({});
    setSubmitted(false);
    setPhase("intro");
  };

  return (
    <section className="cap" aria-labelledby="cap-title">
      <div className="cap-head">
        <span className="chip chip-lavender">
          <Icon name="scanFace" size={14} />
          Creator setup
        </span>
        <h1 id="cap-title" className="cap-title">
          {phase === "review" ? "Check your three photos." : "Scan your face in three photos."}
        </h1>
        <p className="cap-lede">
          {phase === "review"
            ? "All three photos passed the checks. Retake any you do not like."
            : "The front photo is automatic. For each side, start the timer while facing the screen, then turn halfway toward your shoulder."}
        </p>
      </div>

      <Stepper photos={photos} index={index} phase={phase} />

      {phase === "intro" && <Intro onStart={() => void startCamera(0, false)} />}

      {phase === "error" && (
        <div className="cap-panel cap-error" role="alert">
          <Icon name="camera" size={32} />
          <p className="cap-error-title">The camera did not start.</p>
          <p>{error}</p>
          <button type="button" className="btn btn-solid" onClick={() => void startCamera(index, false)}>
            Try again
          </button>
        </div>
      )}

      {(phase === "starting" || phase === "camera") && (
        <div className="cap-stage">
          <div className="cap-viewport" data-ready={live.hold > 0}>
            {phase === "camera" ? (
              <video ref={videoRef} className="cap-video" playsInline muted aria-label="Camera preview, mirrored" />
            ) : (
              <div className="cap-loading">Loading the face guide.</div>
            )}
            <Guide hold={live.hold} arrow={shot.arrow} />
            {seconds > 0 && <span className="cap-countdown" aria-hidden="true">{seconds}</span>}
            {flash && <div className="cap-flash" aria-hidden="true" />}
          </div>
          <div className="cap-side">
            <p className="cap-shot-label">
              Photo {index + 1} of {SHOTS.length}: {shot.label}
            </p>
            {previousShot && <p role="status">{previousShot}</p>}
            <p className="cap-cue" aria-live="polite">
              {live.cue}
            </p>
            {phase === "camera" && shot.angle !== "front" && (
              <>
                <button type="button" className="btn btn-solid" onClick={seconds ? cancelTimer : armShutter}>
                  <Icon name="camera" size={20} />
                  {seconds ? "Cancel timer" : `Take ${shot.angle} photo in 3s`}
                </button>
                <p aria-live="polite">{seconds ? `Photo in ${seconds}` : "Turn after you press the button. Hold still through the third tick, then look back after the final tone."}</p>
              </>
            )}
            {live.issue === "glasses" && (
              <button type="button" className="btn btn-outline" onClick={() => setGlassesDismissed(true)}>
                I am not wearing glasses
              </button>
            )}
            <ul className="cap-tips">
              <Tip icon="sun">Face a window or a lamp. Nothing bright behind you.</Tip>
              <Tip icon="glasses">Glasses off, hair away from your face.</Tip>
              <Tip icon="scanFace">Neutral expression, mouth closed.</Tip>
            </ul>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                cancelTimer();
                stopCamera();
                setPhase(Object.keys(photos).length === SHOTS.length ? "review" : "intro");
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {phase === "review" && (
        <div className="cap-review">
          <ul className="cap-photos">
            {SHOTS.map((s) => {
              const photo = photos[s.angle];
              return (
                <li key={s.angle} className="cap-photo">
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local blob URL, not an optimizable asset
                    <img src={photo.url} alt={`Your ${s.label.toLowerCase()} photo`} />
                  ) : (
                    <div className="cap-photo-empty">Missing</div>
                  )}
                  <div className="cap-photo-row">
                    <span className="cap-photo-label">
                      <Icon name="check" size={16} />
                      {s.label}
                    </span>
                    <button type="button" className="btn btn-outline btn-sm" disabled={submitted} onClick={() => retake(s.angle)}>
                      <Icon name="rotateCcw" size={16} />
                      Retake
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="cap-submit">
            <div className="cap-submit-text">
              <p>Continue to check the photos and build a private 3D preview in this browser.</p>
              {handoffError && <p role="alert">{handoffError}</p>}
            </div>
            <div className="cap-submit-actions">
              <button type="button" className="btn btn-outline" disabled={submitted} onClick={deleteAll}>
                <Icon name="trash" size={16} />
                Delete photos
              </button>
              <button type="button" className="btn btn-solid" onClick={() => void handOffPhotos()} disabled={submitted}>
                {submitted ? "One moment…" : "Use these photos"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Stepper({ photos, index, phase }: { photos: Partial<Record<Angle, Photo>>; index: number; phase: Phase }) {
  return (
    <ol className="cap-steps" aria-label="Photos">
      {SHOTS.map((s, i) => {
        const done = Boolean(photos[s.angle]);
        const active = phase === "camera" && i === index;
        return (
          <li key={s.angle} className="cap-step" data-done={done} data-active={active} aria-current={active ? "step" : undefined}>
            <span className="cap-step-dot" aria-hidden="true">
              {done ? <Icon name="check" size={14} /> : i + 1}
            </span>
            {s.label}
            <span className="sr-only">{done ? ", taken" : ", not taken yet"}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Intro({ onStart }: { onStart: () => void }) {
  return (
    <div className="cap-panel cap-intro">
      <ul className="cap-intro-list">
        <Tip icon="camera">Your browser asks for the camera. Allow it.</Tip>
        <Tip icon="sun">Sit facing a window or a lamp, with nothing bright behind you.</Tip>
        <Tip icon="glasses">Take off glasses and hats. Keep hair away from your face.</Tip>
        <Tip icon="scanFace">On side shots, listen for three ticks. A high tone means saved. A low tone means try again.</Tip>
      </ul>
      <div className="cap-privacy">
        <Icon name="shieldCheck" size={20} />
        <p>
          The face guide runs in your browser. Video never leaves this device, and the photos stay here until
          you choose to use them.
        </p>
      </div>
      <button type="button" className="btn btn-solid btn-lg" onClick={onStart}>
        <Icon name="camera" size={20} />
        Start camera
      </button>
    </div>
  );
}

function Tip({ icon, children }: { icon: IconName; children: React.ReactNode }) {
  return (
    <li className="cap-tip">
      <Icon name={icon} size={20} />
      <span>{children}</span>
    </li>
  );
}

/**
 * Oval face guide over the mirrored preview. The oval is sized in CSS so it fits portrait
 * phones and landscape laptops alike; the ring fills while the pose is held.
 */
function Guide({ hold, arrow }: { hold: number; arrow: "left" | "right" | null }) {
  return (
    <div className="cap-guide" aria-hidden="true">
      <div className="cap-oval">
        <svg viewBox="0 0 78 100">
          <ellipse cx="39" cy="50" rx="38" ry="49" className="cap-guide-oval" />
          {/* Starts at the top and runs clockwise; drawn as a path because rotating an ellipse turns it sideways. */}
          <path
            d="M39 1 A38 49 0 1 1 39 99 A38 49 0 1 1 39 1"
            className="cap-guide-progress"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 * (1 - hold)}
            opacity={hold > 0 ? 1 : 0}
          />
        </svg>
      </div>
      {/* The preview is mirrored, so "your left" is on the left of the screen. */}
      {arrow && (
        <svg className="cap-arrow" data-side={arrow} viewBox="0 0 24 24">
          <path d={arrow === "left" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
        </svg>
      )}
    </div>
  );
}
