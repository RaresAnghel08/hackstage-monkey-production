# Artificial Faces

## What we are building

Artificial Faces is a marketplace for licensing a creator's likeness for AI-generated ads and for discovering original fictional characters. Creators contribute their own captured likeness, control how it can be used, and get paid for approved commercial use. Brands license a specific use and take the approved asset into generation tools they already know. The face remains the creator's. The transaction buys permission for a defined use.

**Build supply first.** Make creator onboarding, capture, private review and publishing work end to end. Build the first brand workspace for operators who already know image or video generation. Give them fast search, clear usage terms, an export they can actually use and a record of what was approved. Prove that workflow with a small seeded catalog before opening brand signups. The Hackstage demo uses a fictional character. Creator recruitment incentives, the first buyer segment and pricing can wait until the product works.

## Two onboarding flows

| Step | Creator | Brand |
| --- | --- | --- |
| 1. Set up | Create an account and confirm adulthood, ownership and permission to submit. Route production identity and liveness verification through a vetted provider. Store verification status and provider reference where possible. | Create a workspace, provide company and client details, verify an authorized representative before commercial use and assign a reviewer. |
| 2. Prepare | Capture a guided head-turn video or upload multi-angle photos. Check lighting, blur, occlusion and coverage, then show a private identity preview. Fix failed angles without restarting. | Search with a brief, inspect consistent previews, check price, permitted uses and supported formats, then shortlist faces. |
| 3. Publish or request | Publish only after explicit opt-in. Set a license price, allowed channels and territories, excluded categories and approval rules. Social account linking is optional. | Specify the end advertiser, product, claims, placements, term, territory and intended generator. Request permission before creating a private draft. |
| 4. Approve and deliver | Review the actual creative on mobile, approve or decline, and see issued licenses and earnings. Pause future use. | Generate through the supported workflow, submit the exact draft for approval, then export the approved media and license record. Resubmit material changes. |

Email, verification, listing and payout status are distinct. Social account control is an optional commercial signal. For licensing alone, audience size has no automatic effect on search rank. Creators may set their rates, and reach belongs in a separately priced distribution add-on when posting is part of the deal.

## Capture, 3D and portability

The **identity package** is our versioned record. It contains an asset ID and version, identity kind, approved references and preview, provenance, permitted uses and compatible export formats. Verification documents and raw captures stay outside the package. Changes to reference material create a new asset version. Existing approvals retain the version and creative they covered.

- **First integration.** Create standard front, three-quarter and profile references, with a neutral expression and even lighting. Start with one tested Higgsfield path. Soul 2 documents reference images and an optional account-scoped Soul ID. Store a provider handle as an integration detail and retain approved references as the portable source. Check the actual account's image and video routes, model access, private processing terms and deletion behavior before promising compatibility. [Higgsfield Soul 2 API reference](https://open.higgsfield.ai/models/higgsfield-ai/soul/v2/image-to-image/api-reference)
- **Scan to 3D.** Guide phone capture through slow head turns with steady lighting and a neutral expression. Select sharp overlapping frames, prototype a reconstruction and texture pipeline, and preview the result in a browser turntable. Export a textured GLB for authorized 3D workflows and render a repeatable set of reference angles from the mesh. Use the original photos when reconstruction fails quality review. A rig and expression controls can follow demand. [Khronos glTF specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)
- **Measure the bridge.** Generate identical briefs from original references and 3D-rendered references. Ask creators and a second reviewer to score likeness from multiple angles, assess reshoots, time and cost, and record which assets pass review. Ship 3D for the workflows where it meets quality and usability targets. The GLB is usable in compatible 3D tools. Image and video adapters use the references or provider-native identity handles their tested routes accept.
- **Export with scope.** Default to approved media and a signed manifest with creative ID, asset version, rights summary, expiration and a verification URL. Offer an approved reference bundle only under explicit export terms. Use recipient-scoped links for delivery and prefer managed integrations for real faces. Each added provider needs a test for likeness, retention, cost and supported output. Record exports and show plainly what recipients are allowed to do.

## A searchable library that improves

1. **Start with predictable search.** Use a small controlled vocabulary and plain-language briefs such as “warm expression, short curly hair, front-facing close-up, available for paid social.” Index creator-approved visible descriptors, performance style and production specs. Filter out unavailable or ineligible licenses before ranking the results. Show which criteria matched, and surface empty results the team can use to guide recruitment.
2. **Make each identity iterable.** Save specs, generation settings, reference versions and variant lineage. Keep approved real-person identity fixed. Variants change presentation such as wardrobe, lighting or expression within the license. Brands can compare candidates side by side and rerun a brief against an updated catalog.
3. **Expand with original synthetic characters.** Give them distinct labels and provenance. Start with gaps in real searches and briefs. Use separately sourced or generated material, review for lookalikes before publication, and keep real creator references out of synthetic training and evolution by default. Launch a parallel synthetic catalog once the creator flow is reliable.
4. **Test evolutionary selection when there is data.** Use a structured spec as the candidate, vary permitted synthetic appearance and presentation fields, and keep the lineage. Compare against fixed and randomized baselines using the same script, offer, placements and audience where feasible. Evaluate shortlist and approval rates, generation cost, diversity and campaign outcomes when available. Run humans through review of winners and remove variants with lookalike or safety issues. Keep ranking contextual to the brief. Exclude inferred sensitive traits and global scores of real people's desirability. Move beyond manual curation only when the experimental method produces repeatable gains on held-out briefs.

## Use, approval and withdrawal

Allow private drafting only after checking the brand, brief, provider, creator permission and use scope. Approval ties the specific finished file to the brand, campaign, placements, territory, term and asset version. Publish a QR verification page with license status and safe metadata. Store the delivered file's fingerprint and maintain incident, takedown and payout records.

On withdrawal, hide the listing, block new requests and generation, cancel queued work where possible, and expire pending links. For approved campaigns, apply the agreed license terms and provide a dispute and takedown path. A certificate documents authorization and status. Copies already downloaded or posted need contractual controls and an operational enforcement process. Start with adult creators and exclude sexual, political and deceptive endorsement uses. Design for minimal retention, separate access to identity and marketplace data, authenticated review and visible AI labeling. Before using real faces commercially, review privacy, likeness rights, provider retention and applicable disclosure requirements with counsel. For the EU, the review should cover GDPR treatment of biometric data used for unique identification and AI Act Article 50 where applicable. [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng) · [EU AI Act](https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng)

## What ElevenLabs teaches us

| Pattern | What to build for faces |
| --- | --- |
| Verified professional clones | Bind capture, identity and permission to publish. A social account alone cannot establish consent. |
| Search, previews, collections and “use this voice” | Give every listing comparable previews and an obvious route from shortlist to scoped use in the brand's existing workflow. Curate by advertising brief. |
| Usage earnings, rate settings, withdrawal options and moderation | Make pricing and creator earnings legible. Check permissions before private generation and clear the final ad before release. Give creators a direct way to pause new work. |
| Default voices, Voice Design and library-gap rewards | Pair curated marketplace supply with a clearly labeled fictional catalog. Use failed searches to choose what to recruit or generate next. |
| Product UI and programmatic access | Prove repeated use in the workflow, then expose a stable export and usage interface for teams that already have production infrastructure. |

[ElevenLabs Voice Library](https://elevenlabs.io/docs/eleven-creative/voices/voice-library) · [Payouts](https://elevenlabs.io/docs/eleven-creative/voices/payouts) · [Default voice partnerships](https://elevenlabs.io/payouts) · [Voice Design](https://elevenlabs.io/docs/eleven-creative/voices/voice-design) · [Library rewards](https://elevenlabs.io/voice-library-rewards-program)

## Hard tests

| What could break | Evidence that would change the plan |
| --- | --- |
| Uploads pile up and very few people finish capture or give commercial permission. | Measure capture completion, usable packages, approval to publish and time to listing across the first 10 adult creators. Watch people complete it. If fewer than 7 finish without help, fix the steps where they drop before widening recruitment. |
| Skilled brand operators can already build an actor themselves. | Compare the same brief in Artificial Faces, Arcads or the buyer's current workflow. Measure time to approved usable output, identity continuity and whether the buyer uses the permission record. If permission and portability offer little value, test the rights workflow before investing in catalog scale. Arcads offers custom actors, and HeyGen already verifies consent for video Digital Twins. [Arcads AI avatars](https://help.arcads.ai/en/articles/17595054-ai-avatars-for-ads) · [HeyGen consent workflow](https://help.heygen.com/en/articles/12092609-recording-your-consent-video) |
| The scan looks good in a turntable and falls apart in an ad. | Compare original photos and mesh renders on fixed briefs. Track identity drift, retries and acceptable output cost. Keep the 2D reference route usable while 3D is tested. |
| Creator approval makes the workflow too slow. | Time invitation, first draft, creator decision and revision. Test narrow pre-approved brief scopes alongside final creative approval. Unanswered requests expire. |
| Export makes abuse easy or removes the reason to return. | Test an expired link, a withdrawn listing, a changed creative and a downloaded file. Check what is enforceable in the product and whether teams return for additional licenses or renewals. |
| Synthetic faces commoditize the product or erode creator demand. | Track search-to-shortlist, approval, repeat use and cost by face type on comparable briefs. Keep synthetic investment tied to unmet demand and measurable workflow gains. |
| Generation, retries and human review cost more than the commission. | Calculate contribution margin per delivered license, including compute, retries, processing, support and refunds. Track repeat licenses before committing to a subscription. |

For market context, IAB reported that U.S. creator advertising reached $37 billion in 2025. That figure describes creator advertising overall. Size the actual opportunity later using the number of reachable teams, their repeat licensing volume and net revenue per license. [IAB 2025 Internet Advertising Revenue Report announcement](https://www.iab.com/news/digital-ad-revenue-climbs-to-nearly-300b-as-iab-celebrates-30-year-anniversary/)

## Roadmap and exit criteria

All thresholds below are initial targets, subject to revision based on actual use.

| When | Deliverable | Done when |
| --- | --- | --- |
| Hackstage, 15 hours | Separate creator and brand entry points, 5–6 prepared fictional profiles, search, one reference-driven image, mobile approval and QR certificate. Use simulated verification and payment where needed. Prepare a video and a recording as fallbacks. | Rehearse a four-minute run. Complete upload or seeded profile selection, search, brief, draft, approval and certificate. Confirm an unapproved draft cannot be exported through the app and that the QR resolves from a phone. Mark AI outputs and say which steps are live, prerecorded or simulated. |
| Weeks 1–2 | Creator-first alpha with guided capture, quality checks, private previews, role permissions, verified state, licensed listing and withdrawal. | Observe 10 onboardings and meet the 7-of-10 unassisted completion target. Unverified or paused assets cannot be requested for commercial use. Defer real-face generation until provider and rights gates are met. |
| Weeks 2–4 | Scan-to-3D prototype and Higgsfield still-to-video workflow. Compare 2D against 3D-derived references with review from the captured creators. | Produce a browser preview and GLB for at least 8 of 10 eligible scans and measure identity fidelity, time and costs against photo references. Deliver an approved still and short video through the supported path with a traceable license. |
| Weeks 4–8 | Invite a small set of AI-generation practitioners. Ship brief search, shortlists, scoped drafting, creator approval, verified export and a transaction ledger. | At least three external operators complete a real brief, with one repeat licensed use as the initial demand signal. Validate approval boundaries and record per-job economics before adding self-serve payments and a second provider. |
| After repeat use | Open paid licensing, build creator payouts and renewals, add a second generator and publish a curated fictional collection. | Show repeat licenses, positive contribution margin on the pilot workflow and end-to-end withdrawal verification. Start evolutionary experiments only after accumulating enough comparable creative outcomes to establish a useful baseline. |

### Hackstage work split

- **Capture and generation** owns fictional assets, reference packaging, a timed live still, and the prerecorded clip.
- **Marketplace and licensing** owns roles, requests, approval states, export checks and the certificate.
- **Interface** owns the two entry points, creator capture steps, brand search and mobile approval.
- **Demo and evidence** owns the organizer rule check, rehearsal, fallback, AI disclosure and measured workflow timings.

The supplied Hackstage notes report that Article 9.2 restricts real-person AI likeness generation to artists in the Global Records portfolio. Use fictional characters by default and confirm any artist exception with the organizers. The startup roadmap retains scan-to-3D and verified real-creator onboarding. Demo acceptance hinges on the licensing flow and a usable generator handoff.

## How we make money

Start with a per-campaign license and an explicit generation fee or allowance so retries have a visible cost. Test a commission on creator licenses. Add paid brand workspaces for recurring needs such as multi-client approval, shared shortlists, export integrations and reporting. Free browsing can help discovery once listings are ready. Keep payouts, refunds and pending balances visible to creators.

Illustrative transaction for testing unit economics. A €100 license at 20% commission pays €80 to the creator and leaves €20 of platform revenue. If generation, payment processing and variable review total €12, contribution is €8 before fixed costs, taxes and refunds. Measure these costs before setting live prices.
