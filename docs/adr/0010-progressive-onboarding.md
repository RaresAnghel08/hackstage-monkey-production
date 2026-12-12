# ADR-0010: Progressive onboarding with milestone gates, plus private profile pages

**Status:** Accepted
**Date:** 2026-12-12
**Deciders:** interface, marketplace and licensing (accounts owner to be confirmed)

## Context
The first onboarding (ADR-0008) was a strict line: creators and brands could not reach their home until every step, identity verification included, was done. soul.md's hard test is that 7 of 10 creators finish without help, and a wall of steps before any value works against that. The invariants still apply: adults only and ownership consent before any likeness is captured (I-8, soul.md "Two onboarding flows"), verification before anything is published or used commercially (I-1).

## Decision
1. **Sign-up is the only wall.** Email and password, then the email confirmation Supabase already requires (ADR-0008). After that, home is always reachable.
2. **Steps form a checklist with prerequisites**, computed by pure functions in `apps/web/src/server/accounts/onboarding.ts`. Each step has a status (`done`, `todo`, `blocked`, `later`), a plain reason we ask, and the milestone it counts toward. Optional extras never count toward progress.
3. **Milestones gate actions, not pages:**
   - Creator `capture` = 18+ confirmed and the current consent version given. `/become-a-model` redirects to the missing step and returns afterwards.
   - Creator `publish` = capture, confirmed email and passed identity verification.
   - Brand `search` = always. `request` = confirmed email and company details. `commercial` = request, a verified representative and an assigned reviewer.
   The service functions keep their own server-side prerequisite checks; the milestones are the shape `policy` will consume later (architecture.md section 8).
4. **Private profile pages** at `/creator/profile` and `/business/profile`, editable, with status chips kept separate. No public page: a creator's public face is a published listing, which needs the publish opt-in (I-1).
5. **Optional profile fields** are additive, nullable columns (`supabase/migrations/20261212160000_profile_fields.sql`) with values from fixed lists (`profile-options.ts`). A creator's social handle is context only and never a search input (soul.md).

## Amendment (2026-12-12, demo)
- **Two steps to start for creators:** a confirmed email, then one "Confirm it's you" step that takes the 18+ confirmation and likeness consent together. That alone unlocks capture. Name, city and identity verification move to a `publish` stage: still required to publish (I-1), never needed to create a model. Progress counts only start-stage steps.
- **Simulated model generation:** `/creator/model` takes three photos (camera scan or upload). With `GENERATION_PROVIDER=mock` (architecture.md section 11), "Generate my model" records only `model_status = ready` and a timestamp (`20261212170000_creator_model_status.sql`). The photos stay in the browser tab (sessionStorage) and never reach the server. Every surface labels it "Simulated". The capture service owns this status once real generation is connected.

## Options considered
### Option A: keep the linear wall
**Pros:** simplest to reason about. **Cons:** maximum friction; verification before seeing anything.

### Option B: no gates at all, check only at publish time
**Pros:** least friction. **Cons:** a likeness could be captured before the adult and ownership confirmations, which breaks I-8.

### Option C: milestone gates (chosen)
**Pros:** each requirement appears when it matters, with a reason. **Cons:** more states to test.

## Trade-off analysis
Option C keeps every invariant at the action that needs it and removes everything else from the path. The cost is a dependency model instead of an index, which stays small and pure.

## Consequences
- Easier: people see the product before finishing setup; progress and reasons are visible on home.
- Harder: every new gated action must check the right milestone, not just "onboarding complete".
- Revisit when: `policy` lands, so milestone checks move there and pages call `policy`.

## Action items
1. [ ] Move milestone checks into `packages/policy` when it exists.
2. [ ] Add a real payout step when payouts ship (shown as "Coming later" now).
