# ADR capture-0007: Scan with a phone during the self-test through a paired HTTPS listener on the LAN

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture (Rares)

## Context
The self-test runs on the owner's computer, and the dev UI is localhost-only. A laptop webcam gives small, soft faces, and turning your head toward profile while watching a fixed screen is awkward. A phone camera held in the hand (or by someone else) is easier and sharper (soul.md, "Two onboarding flows": guided phone capture). The phone must reach the computer, which holds the session in memory. A browser opens the camera only in a secure context, so plain `http://192.168.x.y` cannot record live. A real face is C3 data (architecture.md §9): it must not cross the network in clear text or reach any third party.

## Decision
With `CAPTURE_DEV_PHONE=true` (and `CAPTURE_DEV_UI=true`), the capture process starts a **second listener** on `0.0.0.0:8443` that speaks **HTTPS with a self-signed certificate** made at start (ECDSA P-256, one day, SAN = LAN address, key in a temporary directory removed at stop). It serves only `/p/{token}` (the phone page), `/p/{token}/api/report` and `/p/{token}/api/frames`:

- The desktop dev UI creates a **pairing link per capture session** and shows it as a QR code. The token has 192 random bits and lasts 15 minutes. Only its SHA-256 is kept. A new link, a withdrawal or a server stop revokes it.
- The phone's report omits session and asset ids. API calls need `X-Phone-UI: 1`. Responses carry `no-store`, `no-referrer`, `nosniff` and `DENY` framing. The listener's access log is off, because the token is in the path.
- The phone page records live with `getUserMedia` + `MediaRecorder` when the page is a secure context. Otherwise it falls back to the phone's camera app (`<input capture>`), which works everywhere.
- The consent is still accepted on the desktop before the session exists (ADR capture-0004). The phone only adds frames to that session, through the same `analyze_uploads` path and checks.

## Options considered
| Option | For | Against |
| --- | --- | --- |
| **Paired HTTPS listener (chosen)** | No third party; live guidance; encrypted on the Wi-Fi | One certificate warning on the phone; Windows firewall prompt |
| Plain HTTP on the LAN + camera-app upload only | No warning | Face video in clear text on the network; no live cues |
| Tunnel (ngrok, Cloudflare Tunnel) with a trusted certificate | No warning, works across networks | Sends the face video through a third party; needs an account and install |
| Locally trusted CA (mkcert) installed on the phone | No warning | Installing a root CA on a phone is heavy for a self-test and easy to forget to remove |
| Transfer the clip to the computer by hand | Nothing new to build | The friction the owner asked to remove |

## Consequences
- Easier: phone capture with live cues, results visible on both screens, and the rear camera when someone helps.
- Harder: the phone shows a certificate warning (the fingerprint is shown on the desktop for comparison). The Wi-Fi must be a private network, and VPN or virtual adapters can make the detected address wrong (`CAPTURE_DEV_PHONE_HOST` overrides it).
- Limits: self-test only. Production capture goes through the web module behind authenticated sessions (architecture.md §7.3); this listener is not that path.
- Revisit when: the web module ships browser capture; then this stays a dev convenience or goes away.
