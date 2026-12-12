# ADR capture-0008: Full-head 3D scan by local photogrammetry (COLMAP + OpenMVS, CPU)

**Status:** Accepted for the self-test and demo · **Date:** 2026-12-12 · **Deciders:** capture (Rares) · **Refines:** ADR capture-0002

## Context
The web app's model is a mask: MediaPipe's 468 landmarks cover the face only, so ears, hair and the back of the head never appear and the edges stretch. The owner wants a phone scan "like Persona" with ears, as detailed as possible, for free and locally. The machine is a laptop with an Intel i7-1255U, Iris Xe graphics and 16 GB RAM: no NVIDIA GPU, so neural reconstruction (TRELLIS, Gaussian splatting) is out. Hunyuan3D's licence excludes the EU, and hosted image-to-3D APIs cost money and send the face to a third party.

## Decision
Classical multi-view photogrammetry, entirely on the CPU, run by the capture service on the owner's computer:

1. **Capture:** a 30 s clip from the phone, paired by QR over the LAN (ADR capture-0007). Two ways: a helper walks the rear camera around the still head (best), or the person turns slowly to full profile on both sides and tilts up and down in front of a still phone.
2. **Frames:** the clip is cut into 72 equal time slices and the sharpest frame of each is kept (long side 1600 px).
3. **Masks:** MediaPipe's selfie multiclass segmenter keeps hair, face skin and accessories, the largest region only, slightly dilated. Background and shoulders are blacked out, because they do not turn with the head and would pull the camera solve toward the room.
4. **Reconstruction:** COLMAP 4.2.1 without CUDA (SIFT, exhaustive matching, incremental mapping), then OpenMVS v2.4.0 (`DensifyPointCloud`, `ReconstructMesh`, `TextureMesh --export-type glb`). OpenMVS writes the texture next to the GLB; it is embedded so the GLB stands alone.
5. **Texture check:** seam leveling evens out light between views, but on some meshes OpenMVS's solver blacks out the inside of most atlas patches (seen on the synthetic test: 44 % of used texels black). After texturing, the share of near-black used texels is measured; above 5 % the texture is redone without seam leveling (about 30 s), which gave 0 % on the same mesh.
6. **Retention:** the clip, frames, masks and intermediate scenes live in a private temp folder and are deleted when the job ends, success or not. The GLB is stored under the asset's C2 prefix, so withdrawal erases it. Consent is checked before the job and again before the GLB is kept.
7. **Scope:** self-test and demo only (`CAPTURE_DEV_UI`). The GLB is shown in the dev UI with a three.js viewer and is not yet attached to the identity package: that still goes through `review_reconstruction` (ADR capture-0002) once renders can be checked.

## Options considered
| Option | Ears and hair | Cost | Runs here | Notes |
| --- | --- | --- | --- | --- |
| **COLMAP + OpenMVS on CPU (chosen)** | Real geometry from the profile frames | Free | Yes, minutes | Hair is softer; needs a slow, even capture |
| Hosted multi-view image-to-3D (Tripo via fal.ai) | AI-completed | ~0.30 $ per model | Yes | Face leaves the machine; geometry partly invented |
| TRELLIS / Gaussian splatting | Very good | Free | No (needs CUDA) | Revisit with an NVIDIA GPU |
| Hunyuan3D 2.x | Good | Free | No (GPU) | Licence excludes the EU |
| Bigger MediaPipe mask only | No ears | Free | Yes, instant | Not what was asked |

## Consequences
- Easier: a real, full-head textured GLB with ears from a phone, no account, no third party.
- Harder: 5–20 minutes per scan on this laptop. A fast or uneven capture fails to align, and the job reports that plainly. Tools are fetched per machine (`scripts/fetch-scan3d-tools.ps1`).
- Licences: COLMAP is BSD. OpenMVS is AGPL-3.0, which is fine run locally as a separate program; offering it inside a hosted service needs a licence review.
- Revisit when: a GPU machine is available (try Gaussian splatting / TRELLIS), or the GLB should become part of the package (render check via `review_reconstruction`).
