# ADR capture-0004: Demo consent mode for scanning a consenting Hackstage juror

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture (Rares); team confirmed organizer and juror agreement

## Context
For the Hackstage demo the team wants a juror to scan their own face on stage. Hackstage Article 9.2 restricts real-person AI likeness generation (soul.md), so this needs the organizers' confirmed exception and the juror's explicit agreement. The default `FICTIONAL_ONLY=true` blocks any real face, and no production identity verifier exists yet.

## Decision
Add `DEMO_CONSENT_MODE` (default off). When on, a `real_creator` session can be created only with a **consent record** built from what the person accepted on the device:

- the exact statement `hackstage-demo-consent/v1` (text in `capture/consent.py`, served by `GET /consent-statement`), stored by version and SHA-256;
- all four scopes: `capture`, `private_preview`, `demo_generation`, `stage_display`;
- `organizer_exception_ref`, a pointer to the organizers' written confirmation of the Article 9.2 exception;
- a pseudonymous `subject_label` (for example "Jurat 1"), not a legal name;
- an expiry of 24 h by default and at most 72 h.

Consent is checked when the session is created, before every analysis and before the package build. **Withdrawal** (`POST /identity-assets/{id}/withdraw-consent`) and **expiry** (`purge`) erase raw frames, references, previews, package versions and bindings, and emit `identity.asset.erased` so the generation module deletes provider-side copies.

No biometric match runs in this mode: the person scans themselves live in front of the team, which is the demo's stand-in for liveness. The production verifier stays a requirement before any real creator outside this demo.

## Generation constraints (Higgsfield Soul 2)
- Soul 2 takes a single reference as a **publicly reachable `image_url`**. The adapter uploads only the front reference through the official SDK's upload (Higgsfield CDN, unguessable URL) for that request. The API documents no way to delete it, so say so to the juror and check the account's retention terms.
- **Do not create a Soul ID (custom reference) for a real person.** No delete endpoint is documented, so we could not honour withdrawal.
- Higgsfield's retention terms for inputs and outputs are not documented on the API page. Check them in the account before the demo, and say on stage what is sent to the provider.

## Options considered
- **Juror's photos from the internet:** rejected. No consent, contradicts the product and I-11 (no scraped faces), and risks disqualification.
- **Fictional only:** safe, but loses the strongest proof of the product: consent, a private preview and approval by the face owner.
- **Consent mode (chosen):** shows the real thesis, with consent recorded, scoped, time-boxed and erasable.

## Consequences
- Easier: a live, credible demo of the consent-first flow.
- Harder: the demo laptop holds biometric data for a few hours; run purge after the presentation and confirm deletion.
- Revisit when: the production verifier lands; this mode should then be removed or limited to staging.
