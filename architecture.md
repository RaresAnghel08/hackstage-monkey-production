# Statueto: Architecture

This is the binding technical contract for everyone who changes this repository, human or AI agent. [soul.md](soul.md) says **what** we build and **why**. This file says **how** the system is shaped and which rules no change may break.

**Status:** v1, accepted · **Last updated:** 2026-12-12 · **Changed only through** a pull request that also adds or updates an ADR (section 13).

---

## 0. Rules for agents (read first)

Every agent working here MUST:

1. **Read this file and [soul.md](soul.md) before the first change in a session.** If a task conflicts with either, stop and ask the human. Do not work around it.
2. **Stay inside its module.** Each module in section 4 has an owner. Change another module only through its public contract (section 7), or ask its owner. Never import another module's internals.
3. **Keep the invariants in section 2.** They have no exceptions, including for demos, tests or "temporary" code.
4. **Treat `contracts/` as shared.** A change to a schema there is a breaking change for other teams unless it is additive. Bump the version for anything else (section 7.1).
5. **Use fictional data only.** No real person's face, name, ID document or voice goes into the repo, fixtures, prompts, logs or screenshots. Hackstage rules restrict real-person likeness generation (soul.md, "Hackstage work split"). The only runtime exception is a consenting person scanned in `DEMO_CONSENT_MODE` (ADR capture-0004), and that data still never enters the repo.
6. **Label simulation.** Anything simulated (verification, payment, a provider call) must be visibly marked in the UI and controlled by a flag (section 11).
7. **Never commit secrets**, provider keys, `.env` files, or raw captures.
8. **Work on a branch**, never directly on `main`. Branch names: `<owner>/<topic>` or the owner's personal branch (for example `rares1`). Open a PR to merge.
9. **Leave the build green.** Add or update tests with every behavior change (section 12).
10. **Record decisions.** If you choose between real alternatives (a library, a storage layout, a provider), write a short ADR in `docs/adr/`.

When this file is silent on something, follow soul.md, then the existing code, then ask.

---

## 1. System in one paragraph

Creators capture their own likeness, pass verification, review a private preview and explicitly opt in to publish a **licensed listing**. That capture becomes an **identity package**: a versioned, immutable record of approved references, provenance and permitted uses. Brands search listings, request a **scoped use**, draft privately through a supported **generation adapter**, and submit the exact draft. The creator approves or declines that specific file. An approval yields a **license**, a **signed export manifest** and a public **QR verification page**. Withdrawal stops all future use and propagates everywhere.

---

## 2. Invariants (never break these)

| # | Invariant | Where it is enforced |
| --- | --- | --- |
| I-1 | **Consent gates everything.** No listing is visible, no draft is generated and nothing is exported unless the creator explicitly opted in, verification passed, the listing is active and the use falls inside the license terms. | `policy` module (section 8). Every path calls it; no path duplicates it. |
| I-2 | **Identity data and marketplace data are separated.** Raw captures, verification documents, liveness results and biometric templates live in the `identity_private` store, which the marketplace cannot read. | Separate DB schema, separate buckets, separate service credentials (section 9). |
| I-3 | **The identity package never contains raw captures or verification documents.** It holds only approved references, preview, provenance and permitted uses. | Package builder in `capture`; JSON Schema validation in CI. |
| I-4 | **Asset versions are immutable.** Any change to reference material creates a new version. Nothing edits a published version's core in place; only the two bindings in §7.1 attach later. | Content hash + `version` monotonic per `asset_id`; DB constraint. |
| I-5 | **Approvals pin exact inputs.** An approval binds the creative's file fingerprint (SHA-256), the asset version, brand, campaign, placements, territory and term. A changed file needs a new approval. | `licensing` module. |
| I-6 | **No unapproved export.** Download links and exports exist only for approved creatives, are recipient-scoped and expire. | `policy.canExport()` + signed URLs. |
| I-7 | **Withdrawal propagates.** A pause or withdrawal hides the listing, blocks new requests and generation, cancels queued jobs where possible and expires pending links, within one processing cycle. | `creator.withdrawn` / `listing.paused` events (section 7.2). |
| I-8 | **Adults only; excluded uses are hard-blocked.** Sexual, political and deceptive endorsement uses cannot be selected, requested or approved. | `policy` + license terms enum. |
| I-9 | **AI output is labeled.** Every generated asset carries a visible AI label and provenance metadata. | `generation` adapters + export. |
| I-10 | **Real creator references never feed synthetic training or evolution** unless a future, explicit, separate consent says otherwise. | Data-class rules (section 9); synthetic pipeline has no read access to C2/C3. |
| I-11 | **No scraped faces.** Supply comes only from the person themselves via capture. | Capture is the only ingestion path for real identities. |
| I-12 | **Everything that changes rights is auditable.** Consent, publish, request, approval, export, withdrawal and payout events go to an append-only audit log. | `audit` table, insert-only role. |

---

## 3. Context diagram

```
                ┌──────────────────────────────── Statueto ────────────────────────────────┐
 Creator  ──►   │  web (creator app)                                                       │
 (mobile)       │     │                                                                    │
                │     ▼                 ┌───────────────┐       ┌──────────────────────┐   │
                │  capture  ──────────► │ identity      │ ────► │ identity package     │   │
                │  (Python worker)      │ private store │       │ store (C2, versioned)│   │
                │     │                 │ (C3)          │       └──────────┬───────────┘   │
                │     │                 └───────────────┘                  │ read refs     │
                │     ▼ events                                             ▼               │
                │  marketplace ◄──► policy ◄──► licensing ──► generation adapters ─────────┼──► Higgsfield
 Brand ──────►  │  (search, listings)              │            (provider-agnostic)        │    (first provider)
 (desktop)      │                                  ▼                                       │
                │                         export + certificates ──► public QR page ◄───────┼─── Anyone
                │                                  │                                       │
                │                              audit log, ledger                           │
                └──────────────────────────────────────────────────────────────────────────┘
 External: verification provider (liveness/KYC), payment provider, object storage.
```

---

## 4. Modules and ownership

Owners map to the Hackstage work split in soul.md. One module, one owner; a module may have helpers.

| Module | Path | Owns | Owner |
| --- | --- | --- | --- |
| **capture** | `services/capture/` | Guided capture ingest, frame quality checks, angle coverage, reference selection, 3D reconstruction prototype, GLB export, identity package build and versioning. | **Rares** (capture and generation) |
| **generation** | `packages/generation/` | Provider adapters (Higgsfield first), reference packaging per provider, AI labeling of outputs. | Capture and generation |
| **marketplace** | `apps/web/src/server/marketplace/` | Listings, search, controlled vocabulary, shortlists. | Marketplace and licensing |
| **licensing** | `apps/web/src/server/licensing/` | Requests, drafts, approvals, licenses, export manifests, certificates, withdrawal handling, ledger. | Marketplace and licensing |
| **policy** | `packages/policy/` | The single place that answers `canPublish`, `canRequest`, `canDraft`, `canExport`. Pure functions, no I/O. | Marketplace and licensing |
| **accounts** | `apps/web/src/server/accounts/` | Sign-up, sign-in, sessions, account types (creator, brand), onboarding state machines, consent and verification status, brand workspace and members. Owner to be confirmed. | **TBD** (Marketplace and licensing or Interface) |
| **web** | `apps/web/` | Creator and brand entry points, capture steps UI, brand search, mobile approval, QR verification page. | Interface |
| **contracts** | `contracts/` | JSON Schemas and event definitions shared across modules. | Shared; changes need review from every affected owner |
| **demo** | `demo/` | Seed data (fictional profiles), rehearsal scripts, fallback media, timings. | Demo and evidence |

---

## 5. Tech stack (defaults)

Use these unless an ADR replaces one.

| Concern | Choice | Why |
| --- | --- | --- |
| Web app (both entry points + QR page) | **Next.js (App Router) + TypeScript (strict)** | One deployable for creator, brand and public pages; server actions for the API surface. |
| Capture and 3D | **Python 3.12 service** (`services/capture`), FastAPI for the HTTP surface, NumPy / OpenCV / MediaPipe for vision | The computer-vision and reconstruction ecosystem is Python. Isolated from the web app so heavy jobs never block requests. |
| Database | **PostgreSQL**, schemas `accounts`, `marketplace`, `licensing`, `identity_private`, `audit` (Supabase Postgres; local dev uses the Supabase CLI in Docker, ADR-0008) | Relational rights data; schema-level grants enforce I-2 and I-12. |
| Object storage | **S3-compatible**, separate buckets per data class (section 9) | Signed, expiring, recipient-scoped URLs (I-6). Local disk adapter for dev. |
| Jobs and events | **Postgres outbox + job table** (no broker for v1) | Enough for demo and alpha volume; transactional with the state change. Revisit at the first sustained backlog. |
| Signing | **Ed25519** for export manifests and certificates | Small keys, fast verification on the QR page. |
| IDs | Prefixed ULIDs: `crt_`, `ast_`, `lst_`, `brd_`, `req_`, `drf_`, `apr_`, `lic_`, `exp_`, `cap_`, `cns_` | Sortable, readable in logs, type-safe at a glance. |
| Package managers | `pnpm` workspaces (TS), `uv` (Python) | Reproducible lockfiles. |

---

## 6. Repository layout

```
/
├─ soul.md                    product thesis (what, why)
├─ architecture.md            this file (how, rules)
├─ AGENTS.md / CLAUDE.md      pointers that send every agent here
├─ contracts/                 shared JSON Schemas + event catalog (versioned)
├─ docs/
│  ├─ adr/                    ADR-NNNN-title.md
│  └─ <module>/               design docs, test plans per module
├─ apps/web/                  Next.js app: creator, brand, QR page, server modules
├─ packages/policy/           pure permission checks (TS)
├─ packages/generation/       provider adapters (TS)
├─ services/capture/          Python capture + identity package service
└─ demo/                      fictional seed data, scripts, fallbacks
```

Create directories when the first file needs them; do not add empty scaffolding.

---

## 7. Contracts between modules

Modules talk only through: (a) schemas in `contracts/`, (b) events in the outbox, (c) the HTTP API of `services/capture`. No shared mutable tables across module boundaries except through those.

### 7.1 Identity package (`contracts/identity-package.v1.schema.json`)

The identity package is the hand-off from **capture** to everything else. Fields (abbreviated; the schema is authoritative):

```jsonc
{
  "schema": "identity-package/v1",
  "asset_id": "ast_01J...",          // stable across versions
  "version": 3,                      // monotonic per asset_id, immutable once published
  "identity_kind": "real_creator",   // real_creator | fictional | synthetic
  "content_hash": "sha256:...",      // over references + preview + provenance
  "references": [                    // approved standard angles, neutral expression, even light
    { "angle": "front",               "uri": "...", "sha256": "...", "width": 2048, "height": 2048 },
    { "angle": "three_quarter_left",  ... }, { "angle": "three_quarter_right", ... },
    { "angle": "profile_left",        ... }, { "angle": "profile_right", ... }
  ],
  "preview": { "turntable_uri": "...", "glb_uri": null },
  "provenance": {
    "capture_session_id": "cap_01J...",
    "source": "guided_video",        // guided_video | multi_angle_photos | generated (fictional/synthetic)
    "pipeline_version": "capture@0.1.0",
    "reconstruction": null,          // { backend, version, quality_score } when 3D passed review
    "created_at": "2026-12-12T10:00:00Z"
  },
  "permitted_uses_ref": "lst_01J...",  // terms live on the listing, referenced not copied
  "export_formats": ["reference_bundle_png", "glb"],
  "provider_handles": {}             // e.g. { "higgsfield_soul_id": "..." }: integration detail, never the source of truth
}
```

**Core and bindings.** Every field except `permitted_uses_ref` and `provider_handles` is the immutable **core**, and `content_hash` covers the core (without `version` and `created_at`). The two **bindings** are stored apart from the version record and merged when the package is served: the listing is bound per asset, provider handles per version. Binding never creates a version; withdrawal removes both. `provenance.pipeline_version` also names the capture threshold version that accepted the frames.

Rules: additive fields are a minor change; renames, removals and meaning changes need `identity-package/v2` and a migration note. Raw frames, verification results and biometric templates are never fields here (I-3).

### 7.2 Events

This table is the event catalog until it moves to `contracts/events/` as schemas. Events are past-tense facts, written to the outbox in the same transaction as the state change, delivered at least once. Consumers MUST be idempotent (dedupe on `event_id`).

| Event | Producer | Key consumers |
| --- | --- | --- |
| `capture.session.completed` | capture | web (show preview) |
| `identity.package.version_created` | capture | marketplace (new version pending opt-in) |
| `consent.recorded` / `consent.withdrawn` | capture | audit, web |
| `identity.asset.erased` | capture | generation (delete provider copies), marketplace, licensing |
| `listing.published` / `listing.paused` | marketplace | licensing, generation |
| `creator.withdrawn` | marketplace | licensing (expire links, cancel jobs), generation, capture (retention) |
| `request.created` / `draft.submitted` | licensing | web (creator notification) |
| `approval.granted` / `approval.declined` | licensing | export, ledger, web |
| `export.issued` / `license.expired` | licensing | audit, QR page |

### 7.3 Capture service API (`services/capture`)

Internal only (not exposed to browsers directly; the web app proxies with an authenticated session):

- `POST /capture-sessions` → `{ capture_session_id, upload_urls }`
- `POST /capture-sessions/{id}/frames` (or upload complete) → triggers quality analysis job
- `GET  /capture-sessions/{id}/report` → per-angle pass/fail with reasons, so the creator can redo only failed angles
- `POST /capture-sessions/{id}/package` → builds a new identity package version from accepted references
- `GET  /identity-packages/{asset_id}/versions/{version}`

---

## 8. Policy (single source of permission)

`packages/policy` exposes pure functions that take plain data and return `{ allowed: boolean, reasons: string[] }`:

- `canPublish(creator, verification, package, terms)`
- `canRequest(brand, listing, requestedUse)`
- `canDraft(brand, brief, provider, listing, license)`
- `canExport(creative, approval, recipient, now)`

Every UI action, API route, job and adapter that touches these decisions calls policy. Tests for policy cover every invariant in section 2. A denial reason is shown to the user in plain language.

---

## 9. Data classes and handling

| Class | Examples | Storage | Who can read | Retention |
| --- | --- | --- | --- | --- |
| **C0 public** | QR page metadata, license status, AI label | `licensing` | Anyone | While license record exists |
| **C1 marketplace** | Listings, briefs, terms, approvals, ledger | `marketplace`, `licensing` | Brand/creator parties, staff | Business records |
| **C2 identity references** | Approved references, preview, GLB, identity package | bucket `identity-packages` | capture, generation (via signed URL scoped to an allowed draft), creator | Until withdrawal + agreed wind-down |
| **C3 biometric / raw** | Raw capture video, rejected frames, liveness results, verification docs, face templates | schema `identity_private`, bucket `raw-captures` | capture service account only; never web, marketplace or generation | Minimal: raw frames deleted after package build or a short review window (default 7 days); templates deleted after the check |

Rules: encrypt at rest; log access to C2/C3; never put C2/C3 in URLs, logs, analytics or error trackers; delivered files are fingerprinted (SHA-256) and the fingerprint is stored with the approval.

---

## 10. Generation adapters

```ts
interface GenerationAdapter {
  id: string;                                   // "higgsfield-soul2"
  supports(output: "image" | "video"): boolean;
  prepareIdentity(pkg: IdentityPackageV1): Promise<ProviderIdentity>;   // may create a provider handle
  generate(job: DraftJob): Promise<DraftResult>; // must call policy.canDraft first
  deleteIdentity(handle: ProviderIdentity): Promise<void>;              // used on withdrawal
}
```

The approved references in the identity package are the portable source; provider handles are cached integration details. Add a provider only with a test for likeness, retention, cost and supported output (soul.md, "Export with scope").

---

## 11. Environments and demo mode

| Flag | Default (dev/demo) | Effect |
| --- | --- | --- |
| `SIMULATED_VERIFICATION` | `true` | Verification step passes with a visible "Simulated" badge. |
| `SIMULATED_PAYMENT` | `true` | Ledger entries are created; no money moves. |
| `FICTIONAL_ONLY` | `true` | Rejects any capture or package with `identity_kind = real_creator`. Required for Hackstage. |
| `DEMO_CONSENT_MODE` | `false` | Allows a `real_creator` capture only with a recorded, scoped, expiring consent and the organizers' Article 9.2 exception; withdrawal or expiry erases everything (ADR capture-0004). Only for the Hackstage juror scan. |
| `GENERATION_PROVIDER` | `mock` | `mock` returns fixture media; `higgsfield-soul2` calls the provider (capture self-test); in the web app `higgsfield-heygen` sends stills to Higgsfield Soul 2 and presenter clips to HeyGen (ADR-0015), `fal` uses fal.ai. |

Production refuses to start with any `SIMULATED_*` flag enabled.

---

## 12. Quality bar

- **TypeScript:** `strict`, ESLint, no `any` at module boundaries. **Python:** type hints, `ruff`, `mypy --strict` on `services/capture`.
- **Tests:** unit tests for logic; contract tests that validate every produced identity package against the schema; integration tests for each state machine; one E2E for the demo path (upload/seeded profile → search → brief → draft → approval → certificate → QR resolves). The E2E also asserts that an unapproved draft cannot be exported.
- **CI must pass** before merge. Reviews: one approval, plus every affected owner for `contracts/` changes.
- Money is integer minor units with an ISO currency. Times are UTC ISO-8601. Text shown to users is plain language.

---

## 13. Decisions (ADR index)

ADRs live in `docs/adr/` using the template there. Accepted decisions summarized here:

| ADR | Decision | Status |
| --- | --- | --- |
| 0001 | Next.js monolith for web + Python service for capture/3D, rather than one language everywhere | Accepted |
| 0002 | Identity package is a versioned, immutable, schema-validated record; references are the portable source, provider handles are cache | Accepted |
| 0003 | Postgres outbox instead of a message broker for v1 | Accepted |
| 0004 | Separate identity-private storage and credentials from marketplace (I-2) | Accepted |
| 0005 | One pure `policy` package for all permission checks | Accepted |
| 0006 | Product name is Statueto; the landing page uses labeled fictional synthetic portraits | Accepted |
| 0008 | Supabase Auth and Postgres for accounts and onboarding; two real DB roles enforce I-2 and I-12 (0007 is on the unmerged PR #3) | Accepted |
| 0009 | Three-photo face capture in the browser (front, left and right at 45–60°) on MediaPipe Face Landmarker, glasses as a dismissible hint | Accepted |
| 0010 | Progressive onboarding: sign-up is the only wall; milestones (capture, publish, request, commercial) gate actions; private profile pages | Accepted |
| 0014 | Neon on Vercel with app-managed sign-in instead of Supabase Auth (supersedes the auth part of 0008) | Accepted |
| 0015 | Social campaign drafts: platform presets, Higgsfield stills, HeyGen presenter clips deleted at the provider after download, guarded scripts | Accepted |

Capture-specific ADRs (reconstruction backend, capture modality, quality thresholds) are owned by the capture module and live in `docs/adr/` with the `capture-` prefix.

---

## 14. Open questions (revisit as the system grows)

- When does the outbox need a real broker? Trigger: sustained job backlog or a second consumer service.
- Which 3D reconstruction backend passes the identity-fidelity bar (soul.md, "Measure the bridge")? Decided by the capture spike, not up front.
- Which verification provider for production, and what reference do we store from it?
- Do pre-approved brief scopes replace per-creative approval for some uses (soul.md, hard tests)?
- Legal review of retention defaults in section 9 before any real face is processed.
