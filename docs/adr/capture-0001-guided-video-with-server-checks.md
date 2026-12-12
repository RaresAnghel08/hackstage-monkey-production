# ADR capture-0001: Guided video capture with client guidance and server-authoritative checks

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture (Rares), interface

## Context
soul.md asks for a guided head-turn video or multi-angle photos, checks for lighting, blur, occlusion and coverage, and retakes of failed angles without restarting. The hard test: at least 7 of 10 creators finish unassisted.

## Decision
Primary path: a guided head-turn video in the phone browser, with MediaPipe Face Landmarker running client-side for a live angle meter and simple hints. Fallback: upload of five photos, one per angle. The server re-runs every check and is the only authority for acceptance. Retakes target only failed angles.

## Options considered
| | Guided video (chosen) | Photos only | Native app with depth sensor |
| --- | --- | --- | --- |
| Completion UX | High: one motion, live feedback | Medium: five separate shots | High, but install friction |
| Coverage for 3D | Many overlapping frames | Too few for reconstruction | Best |
| Build cost | Medium | Low | High |

## Consequences
- Easier: one capture serves both 2D references and 3D reconstruction.
- Harder: pose logic exists in JS and Python; a parity test keeps them aligned.
- Revisit when: completion data shows where creators drop off.
