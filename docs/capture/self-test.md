# Self-test: your own face through the full pipeline

Run the whole chain locally (consent → guided capture → retakes → package → private preview → generation → erase) before asking a juror. Everything stays on this computer except, in Higgsfield mode, the single front reference and the prompt sent to Higgsfield.

## One-time setup

```powershell
cd services\capture
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]"
.venv\Scripts\python -m capture.cli fetch-model
cd ..\..\packages\generation
pnpm install
```

## Run

Mock generation first (no credentials; the "generated" image is your labeled front reference):

```powershell
pwsh -File scripts\self-test.ps1
```

Then open http://localhost:8100/dev/ in Chrome or Edge on this computer (the webcam needs `localhost`).

Real generation through Higgsfield Soul 2:

```powershell
$env:HF_KEY = "<KEY_ID:KEY_SECRET>"; pwsh -File scripts\self-test.ps1 -Provider higgsfield-soul2
```

## In the page

1. **Acord:** read the statement, keep or change the pseudonym, tick, start. Consent expires in 24 h.
2. **Filmare:** start the camera, record 16 s and follow the cues (straight, slowly to your left until profile, back, slowly to your right until profile, back). Or upload a phone clip / five photos. Retake until all five angles are green; accepted angles are kept.
3. **Pachet:** builds the package and shows the turntable and five references.
4. **Generare:** prompt, format, resolution. Images come back with a visible AI label and are stored only under `packages/generation/.drafts/`.
5. **Șterge tot:** withdraws consent and erases frames, references, package and local drafts. The page also asks generation to delete the drafts directly; independently, generation's event consumer deletes them within `GENERATION_EVENT_POLL_MS` (5 s) of capture's `identity.asset.erased`, which also covers consent expiry.

Stopping the script (Ctrl+C) also deletes all local data, because the self-test runs without `CAPTURE_DATABASE_URL`, so sessions and packages live in memory. Keep it that way for a self-test: nothing about your face should outlive the run.

## What to watch while testing

- Which angles fail and why, especially profiles (turn further) and `too_blurry` (turn slower).
- Lighting: a window or lamp in front of you, nothing bright behind.
- Generation time and whether the likeness holds across a few prompts; note what works for the demo prompt.
- Higgsfield: what the account says about retention of uploaded inputs and outputs. The SDK uploads the reference to Higgsfield's CDN, and the API documents no way to delete it.
