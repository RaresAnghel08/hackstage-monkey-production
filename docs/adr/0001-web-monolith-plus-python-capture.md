# ADR-0001: Next.js web monolith plus a Python capture service

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** all module owners

## Context
Creator, brand and public QR pages share auth, data and a small team with a 15-hour Hackstage build, then a weeks-long alpha. Capture and 3D need the computer-vision ecosystem (OpenCV, MediaPipe, reconstruction tools), which is Python, and run long jobs.

## Decision
One Next.js (TypeScript) app for all user-facing surfaces and server modules (marketplace, licensing). One Python service, `services/capture`, for capture analysis, reconstruction and identity package builds. They communicate through `contracts/` schemas, outbox events and the capture service's internal HTTP API.

## Options considered
- **All TypeScript:** one language, but weak CV and 3D libraries; reconstruction would shell out to Python anyway.
- **All Python (Django/FastAPI + templates):** strong for capture, slower to build the mobile approval and brand UIs.
- **Microservices per module:** clean boundaries, too much operational cost for the team size.

## Consequences
- Easier: each side uses its natural ecosystem; heavy jobs never block web requests.
- Harder: two toolchains, two CI jobs; the identity package schema must be validated on both sides.
- Revisit when: a module needs independent scaling or a separate team.
