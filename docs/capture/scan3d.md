# Full-head 3D scan with the phone (self-test)

Phone captures, laptop reconstructs, nothing leaves your network (ADR capture-0008).

## One-time setup

```powershell
pwsh -File scripts\fetch-scan3d-tools.ps1
```

Downloads COLMAP (121 MB) and OpenMVS (21 MB) from their GitHub releases into `services/capture/tools`, and the MediaPipe models.

## Scan

1. Start the stack with phone pairing: `pwsh -File scripts\self-test.ps1 -Phone`.
2. On the laptop, open http://localhost:8100/dev/, accept, start the session, then click **Scanează cu telefonul** and scan the QR code. Phone and laptop must be on the same Wi-Fi. The phone warns once about the certificate: compare the fingerprint with the one on the laptop.
3. On the phone: start the camera, then **Scanare 3D (30 s)**.
   - Best: **Mă filmează altcineva**. You sit still, looking ahead. The helper walks slowly around your head with the rear camera, from one ear past the front to the other ear, then once more slightly higher.
   - Alone: **Mă filmez singur**. Phone still at eye level; turn very slowly to full profile on each side (ear toward the phone), then tilt the chin up and down.
4. The phone and laptop show the stages. **Nor dens de puncte** is the longest. When done, the laptop shows the head in a 3D viewer (drag to rotate) with a GLB download.

## Getting a good model

- Even, soft light from the front. No window behind you, no hard shadows.
- Slow movement: every frame should be sharp. 30 s for half a circle is about right.
- Plain background helps the masks. Tie back hair that hides the ears if you want them crisp.
- Keep the head steady (helper mode) or the body still (alone mode): only the head should move relative to the camera.

## If it fails

| Message | What to change |
| --- | --- |
| Too few usable frames | Head out of view or too small: move closer, keep the whole head in frame |
| Only a few frames lined up / could not be lined up | Move slower, brighter and more even light, plainer background |
| COLMAP or OpenMVS not found | Run `scripts\fetch-scan3d-tools.ps1` |
