# Capture · Resolution-aware sharpness

**Status** Proposed
**Date** 2026-12-12
**Deciders** Capture and web owners

## Context

The one-pixel Laplacian in web-capture/v1 could flag a focused photo as blurry as face height increased. On a resized crop of the fictional left-view fixture the score fell from 122 at 260 px to 8 at 780 px.

## Decision

In web-capture/v2, measure the four neighbors at a distance of one pixel per 192 pixels of face height, interpolating fractional offsets. Apply the same function during camera checks and final reconstruction. Keep the existing cutoff of 100. A 561 px crop after the camera and JPEG round trip scored 56 at two pixels and 164 at three, so the 192 px reference samples about three pixels apart at that size.

## Alternatives and consequences

Lowering the cutoff globally would weaken checks on small captures. Resizing the entire crop would add filtering and allocations. The scaled offset keeps the original samples and preserves other quality checks. It is still sensitive to noise and contrast. Revisit with additional fictional captures across devices.
