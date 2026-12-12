# Hackstage demo: consenting juror scan

Checklist for the live scan of a juror (ADR capture-0004). Everything here assumes the organizers confirmed the Article 9.2 exception in writing and the juror agreed beforehand.

## Before the presentation
1. Save the organizers' confirmation; its reference (for example the email date and sender role) goes into `organizer_exception_ref`.
2. Show the juror the exact statement from `GET /consent-statement` and agree on a pseudonym ("Jurat 1").
3. Check in the Higgsfield account what happens to uploaded inputs and generated outputs (retention, deletion). Do not create a Soul ID for the juror.
4. Start the capture service with `DEMO_CONSENT_MODE=true` and a strong `CAPTURE_INTERNAL_TOKEN`.
5. Rehearse the full flow with a fictional profile; keep the prerecorded fallback ready.

## On stage
1. The juror reads the statement on the phone and accepts it. The web app sends `consent` with `POST /capture-sessions` (`identity_kind: real_creator`).
2. Slow head turn → per-angle report → retake failed angles only → private preview.
3. Package build → one reference-driven still through Higgsfield → juror approves or declines on the phone → QR certificate.
4. Say plainly what is live, what is simulated, that the images are AI-generated and labeled, and what was sent to Higgsfield.

## After the presentation
1. Offer the juror an immediate withdrawal: `POST /identity-assets/{asset_id}/withdraw-consent` erases everything locally.
2. Otherwise data expires automatically (default 24 h); run `purge` or restart the service with a purge so it really happens.
3. Delete the generated images and the temporary reference URL on the provider side, and confirm deletion to the juror.
