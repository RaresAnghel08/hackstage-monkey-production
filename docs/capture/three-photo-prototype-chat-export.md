# Statueto · Three-photo prototype

Chat summary · 12 December 2026

## What we want to prove

A creator supplies three photos. Statueto cleans them into a reusable reference set, fits an estimated 3D head, and previews both in the app. A brand uses the approved references to create a private ad draft. The creator approves the finished creative before it can be exported with a license record.

For Hackstage, use one fictional character and run the entire flow once. Use live Higgsfield generation if the developer workspace has usable promotional credit. The capture, preview, approval and export flow can still run live with a labeled prerecorded creative.

## Three photos in, four files out

| Input | Capture instruction |
| --- | --- |
| Front | Look straight at the camera. Keep the whole head in frame and use a neutral expression. |
| Left | Turn about 45–60°. Keep the same lens, distance and lighting. |
| Right | Repeat the same turn on the opposite side. |

Use soft, even light. If a shot is blurry, shadowed, clipped or outside the intended angle, ask for a retake of that view. Three-quarter views give the fitter more overlap with the front photo than full profiles while still showing the nose and jaw from the side.

| Output | How to make it |
| --- | --- |
| `front.png`, `left.png`, `right.png` | Check pose with MediaPipe, remove the background with BiRefNet or a comparable segmentation model, then align crop and scale. Adjust exposure conservatively. Inspect the mask at the hairline, ears and jaw and preserve the original facial details. Make a neutral-gray copy when an integration requires an opaque image. |
| `head.glb` | Fit one shared parametric head shape to visible landmarks and face contours across the three photos, with a separate camera pose for each. Project the photo colors onto the mesh, favor the clearest view of each surface and blend overlap. Export a textured GLB and show a private turntable. |

Treat the GLB as an **estimated 3D preview**. The shots cannot establish the back of the head, hair volume or geometry hidden in all three views. Ask the creator to review the likeness. A failed mesh should leave the cleaned photo flow usable.

Candidate stack. [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) · [BiRefNet](https://github.com/ZhengPeng7/BiRefNet) · [FLAME 2023 Open terms](https://flame.is.tuebingen.mpg.de/modellicense.html) · [Blender glTF export](https://github.com/KhronosGroup/glTF-Blender-IO)

## Higgsfield handoff

1. Save the approved portraits and optional GLB in Statueto’s versioned identity package. Keep original uploads private.
2. With the fictional demo identity, create one reusable Soul ID from the approved portraits. Use Soul 2 to generate a still, then send the still to Kling as the first frame for a short clip. The Soul ID belongs to the provider account. The PNGs are the portable references.
3. Keep the generated draft private until approval. Export the exact approved PNG or MP4 with its signed license manifest and verification link.
4. Compare three input sets on the same brief when testing quality. Use cleaned photos, GLB renders, and a hybrid. Score likeness, motion drift, retries and cost per usable output. Consider direct reference inputs from Seedance, Google Veo or Runway for a second integration.

[Soul 2 API reference](https://open.higgsfield.ai/models/higgsfield-ai/soul/v2/standard/api-reference) · [Kling image-to-video API](https://open.higgsfield.ai/models/kling-video/v3.0/std/image-to-video/api-reference) · [Seedance reference-to-video API](https://open.higgsfield.ai/models/bytedance/seedance-2.0/reference-to-video/api-reference) · [Google Veo reference inputs](https://cloud.google.com/vertex-ai/generative-ai/docs/video/use-reference-images-to-guide-video-generation) · [Runway API](https://docs.dev.runwayml.com/api/)

## Prototype cost

The five-face example assumes 15 photos, five GLBs, five Soul IDs, 20 stills and ten five-second clips. All figures are USD. These are planning estimates from the conversation, with no live charges measured.

| Item | Estimate |
| --- | ---: |
| Local portrait cleanup and GLB fitting on existing hardware | $0 in service fees |
| Optional rented GPU for 2–10 hours of prototyping | $2–$9 |
| Five Soul IDs at $2.50 per request | $12.50 |
| Twenty stills and ten five-second Kling clips | About $4–$6 |
| Estimated usage across local and rented-compute scenarios | About $16–$28 |
| Budget including room for retries | $30–$50 |

A one-face live demo with one Soul ID, a few stills and three five-second clips uses about **$4–$5 of API balance** at the cited rates. Reuse the Soul ID during rehearsals. The rough engineering estimate was **5–10 engineer-days** for the three-photo and GLB prototype in the existing app. Mesh fitting, texture blending and likeness review account for most of the uncertainty.

[Runpod GPU pricing](https://www.runpod.io/pricing) · [Higgsfield Soul 2 and Soul ID pricing](https://open.higgsfield.ai/models/higgsfield-ai/soul/v2/standard/playground) · [Higgsfield video pricing](https://open.higgsfield.ai/pricing?tab=videos)

## How to demo for $0

| Credit or access available | Demo setup |
| --- | --- |
| Promotional developer API credit | Use it for one fictional face. Check that the balance is available, covers Soul ID and Kling, and the card step triggers no charge before proceeding. |
| Website promo credit or free generations | Prepare a fictional clip in the Higgsfield website and load it as a labeled prerecorded result. Run capture, preview, approval and export live in Statueto. |
| No usable credit | Run the three-photo and GLB flow on existing hardware. Use a labeled local render or prerecorded fixture for the creative. If your workspace provides a test API key, use it for request validation and cost estimates without generating media. |

Higgsfield’s public launch page advertised **$15 in API balance** with business-email verification and a card step. Workspace eligibility, card charges, and applicability to particular endpoints were unverified. Website credits and API balance are separate. Check the developer workspace offer before budgeting around a promotion.

[Higgsfield API launch offer](https://higgsfield.ai/higgsfield-api) · [Higgsfield API terms and test keys](https://open.higgsfield.ai/terms-of-service) · [Website credit rules](https://higgsfield.ai/creator-hub/help-center/credits/how-credits-work)

## Demo passes when

- Three uploads produce three clean previews, with a specific retake message for a failed angle.
- The textured GLB opens in a viewer, and the turntable is labeled as an estimated 3D preview.
- The team can show an ad draft, approve it and export the exact approved file with a verification link.
- The demo identifies which generation steps ran live and which used prepared media.

Before using real-creator images with a provider, confirm account access for the exact route, the scope of documented consent, and retention and deletion behavior. The full technical comparison lives in the repository at `docs/capture/exportable-face-assets-research.md`.
