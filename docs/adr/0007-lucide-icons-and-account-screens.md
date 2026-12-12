# ADR-0007: lucide-react for icons; account screens use fixtures until the server modules exist

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** interface

## Context
design-rules.md section 5 names `lucide-react` as the one icon library and asks for an ADR when it is adopted. The creator and brand account screens (sign-up, creator home, brand library, face detail, discover, company profile, compliance) are needed for the Hackstage demo before the `marketplace`, `licensing` and `policy` modules exist.

## Decision
1. Add `lucide-react` to `apps/web`. Every icon goes through `src/app/_ui/icon.tsx`; components never import the library directly. `Bell` is added to the icon map in design-rules.md for alerts.
2. Account screens live under the `(accounts)` route group and read fictional seed data from `src/content/accounts.ts`. Display rules (license state, CUI check digit, onboarding validation, brand search) are pure functions in `src/lib/accounts/` with tests.
3. Design tokens from design-rules.md live in `src/app/_ui/tokens.css`, scoped to `.app` so the landing page keeps its own values.
4. Sign-in, platform connection, company lookup, identity verification, payments and approvals on these screens are simulated, labeled with the "Simulated" chip and, where a flag exists, controlled by `SIMULATED_VERIFICATION` / `SIMULATED_PAYMENT` (architecture.md section 11). Onboarding drafts are kept in the browser's localStorage only.

## Options considered
- **Inline SVG icons:** no dependency, but no consistent set and more markup per screen.
- **lucide-react (chosen):** thin rounded stroke matching the rules, tree-shaken per icon.
- **Wait for the server modules before building screens:** blocks the demo path.

## Consequences
- Easier: the interface can be reviewed and rehearsed now.
- Harder: when `marketplace`, `licensing` and `policy` land, the pages must switch from `src/content/accounts.ts` to their public contracts, and permission decisions must come from `policy`, not from the display helpers here.
- Revisit when: the first server module exposes listings or licenses.
