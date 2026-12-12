# ADR-0012 · Editable private face descriptions

**Status** Proposed
**Date** 2026-12-12
**Deciders** Web and capture owners

## Context

The private review in ADR-0011 needs an editable account of visible features. Raw photos must remain in the browser, and private text must stay separate from marketplace descriptors.

## Decision

Use the existing front-view landmarks for approximate proportions and MediaPipe Selfie Multiclass v1 for hair and cheek samples before cropping. Label the generated text, record the models and edit status and store it alongside references inside the encrypted scan. Older records lack the optional description. Deleting or replacing the scan removes its description. This text never changes a published asset or grants permission.

## Options and trade-offs

A remote vision model could write richer free-form prose but would disclose images. Local measurement keeps the current privacy boundary and works without provider credentials. It adds a roughly 16 MB model download. If segmentation fails, keep geometry and allow manual additions.

## Consequences

Lighting, pose, crop, segmentation and camera processing affect these estimates. Report visible image properties only. Avoid inferring health, identity or sensitive traits. Revisit richer local captioning after testing fidelity and device support on fictional portraits.
