# ADR-0009: Three-photo face capture in the browser with MediaPipe Face Landmarker and a nose-bridge glasses hint

**Status:** Accepted
**Date:** 2026-12-12
**Deciders:** interface (web)

## Context
"Become a model" is where a creator supplies the three photos of the three-photo prototype ("Statueto · Three-photo prototype", 12 December 2026):

| Photo | Instruction |
| --- | --- |
| Front | Look straight at the camera, whole head in frame, neutral expression. |
| Left | Turn about 45–60°, same lens, distance and light. |
| Right | The same turn on the other side. |

Soft, even light. A shot that is blurry, shadowed, clipped or outside its angle gets a retake of that view only. The photos then go to a separate processing pipeline (cleanup, background removal, alignment, optional estimated GLB). That pipeline is not part of this decision and is not connected yet.

The page needs live positioning cues and a glasses check. No open-source package does guided capture with positioning, glasses and occlusion out of the box. The complete products (Innovatrics DOT, IDEMIA WebCapture, BioPass) are commercial SDKs.

## Decision
1. **Live guidance uses `@mediapipe/tasks-vision` (Face Landmarker, Apache-2.0)** in the browser. It gives a 478-point mesh, a head-pose matrix and expression blendshapes, and the prototype spec names it for pose checks. The rules live in `apps/web/src/lib/capture/checks.ts` as pure functions with tests.
2. **Pose:** yaw, pitch and roll come from MediaPipe's facial transformation matrix, which is column-major on the web. On the 35 fictional portraits and their mirror images, yaw was always positive when the nose pointed to the image right of the unmirrored frame (the person's own left).
3. **Angles:** front is yaw −10° to +10°. Left is +45° to +60°. Right is −60° to −45°. Pitch must stay within ±15° and roll within ±20°. Each target is one entry in `YAW_BINS`.
4. **Quality checks**, starting values to calibrate on real captures (`web-capture/v1`):
   - Face at least 260 px tall, with at least 80 % of landmarks in frame ("Keep your whole face in view", "Move a little closer").
   - Mean face brightness 70–190, with at most 5 % clipped pixels at either end ("Too dark", "Too bright").
   - Sharpness: variance of the Laplacian at least 100 ("Hold still").
   - Lighting balance, darker half over brighter half, at least 0.6 on the front photo only. A face turned 45–60° is lit unevenly by nature.
   - Expression: jawOpen and smile blendshapes at most 0.3.
   - A photo is taken automatically after every check has passed for 0.7 s. Retake replaces one photo only.
5. **Glasses** are a hint, not a verdict. MediaPipe does not report glasses, and no open-source browser model with commercial-safe weights covers it. `glasses.ts` measures horizontal edges across the nose bridge between the inner eye corners. The score is noise-resistant (rows averaged), size-independent (16 bins) and divided by brightness. It is smoothed over 7 readings. If it fires, auto-capture pauses and the person can dismiss it ("I am not wearing glasses").
   Calibration: on the 35 fictional portraits in `public/faces` (12 wear glasses), at 1.6× and 2.2× scale, with and without Gaussian noise σ = 5, glasses scored ≥ 1.63 and bare faces ≤ 1.38. The threshold is 1.55. Smaller faces are rejected as too far before glasses are checked.
6. **Privacy:** video is processed in the browser. The WebAssembly runtime is served from our own origin (`scripts/copy-mediapipe.mjs`). The model file comes from Google's MediaPipe storage. Photos stay in memory as unmirrored JPEG blobs and are revoked on delete and on leaving the page.
7. **No upload yet, labeled "Simulated"** until the processing pipeline is connected (architecture.md rule 6).

## Options considered
### Option A: MediaPipe Face Landmarker in the browser (chosen)
| Dimension | Assessment |
| --- | --- |
| Complexity | Medium: we write the checks ourselves |
| Cost | Free, Apache-2.0, model about 3.6 MB |
| Scalability | Runs on the creator's device, zero server cost for guidance |
| Team familiarity | Named in the prototype spec |

**Pros:** commercial-safe license, works on phones, video stays on the device. **Cons:** no glasses or occlusion output.

### Option B: Human (vladmandic)
**Pros:** mesh, rotation, tiny liveness and anti-spoof models in one package. **Cons:** the README has a separate usage-restrictions section to clear before commercial use, and the liveness models are described as a quick check only.

### Option C: Commercial capture SDK
**Pros:** complete, including liveness. **Cons:** cost, vendor lock-in, and face data handled by a third party before our consent and verification design is settled.

### Glasses: a trained classifier instead of the heuristic
`glasses-detector` (Python, MIT code) is more accurate but runs on a server. Its weights' training-data license must be checked for commercial use. It fits the processing pipeline better than the browser.

## Trade-off analysis
Option A costs nothing, keeps video on the device and covers pose, framing, light, sharpness and expression. The glasses heuristic is weaker than a trained model, so it only pauses capture and can be dismissed.

## Consequences
- Easier: creators get live, specific cues ("Turn your head a little more to your left", "Move a little closer", "Take off your glasses"), and only failed views are retaken.
- Harder: thresholds are guesses until calibrated on real captures. The processing pipeline may apply its own checks, and the two must not disagree in ways the creator can see.
- Revisit when: the processing pipeline is connected, or a browser glasses or occlusion model with commercial-safe weights appears.

## Action items
1. [ ] Add an "upload three photos" path that runs the same checks on still images. The Hackstage demo uses a fictional character whose photos are generated, not captured.
2. [ ] Connect "Use these photos" to the processing pipeline through an authenticated server route. Remove the "Simulated" label then.
3. [ ] Calibrate the thresholds on a real phone and a laptop webcam with consenting team members, after the organizer rule check in soul.md.
