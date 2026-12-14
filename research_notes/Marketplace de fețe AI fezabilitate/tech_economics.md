# Faces Marketplace (licensed AI likeness): technical and economic feasibility

Research date: 12 December 2026. Method note: the session's network allowlist blocked direct page fetches for most vendor sites (heygen.com, fal.ai, dev.to, invideo.io all failed to resolve), so most figures below come from web-search result summaries of the cited pages, not full-page reads. Prices move every few months, and several sources disagree. Where they do, both figures are given. Check live pricing pages before quoting numbers to judges or investors.

## 1. Generation tech in 2026: options, quality, cost, input requirements

### Takeaway
Talking-head video of a specific person now costs about $0.01–0.12 per second through APIs ($0.60–$7.20 per minute), and identity-locked still images cost cents. Cost is not the constraint. The real constraints are consent, misuse and render latency (minutes per clip). The biggest 2026 market change: OpenAI shut down Sora, including the "cameos" likeness feature. The app closed on 26 Apr 2026 and the API on 24 Sep 2026. That leaves the consumer "license your face" slot open.

### Cited Findings
**Talking-avatar / digital-twin APIs (per second of output)**
- HeyGen API, newer rate card: Digital Twin $7.20/min on Avatar V, $4.83/min on Avatar IV, $0.60/min on Avatar III. Photo Avatar on Avatar IV is $2.31/min. An older HeyGen help article shows Avatar IV at $3.00 (photo) / $4.00 (twin) and Avatar III at $1.00/min. Billing is per second generated. There have been no free API credits since Feb 2026. The API plan allows 10 concurrent videos. Cinematic Avatar is $7.00 per video — [HeyGen Help: API pricing](https://help.heygen.com/en/articles/10060327-heygen-api-pricing-explained); [HeyGen developer pricing (not fetchable from session)](https://developers.heygen.com/docs/pricing.md); [Activepieces 2026 summary](https://www.activepieces.com/blog/heygen-api-pricing-features-and-how-to-use-it-2026.md)
- Tavus (real-time conversational video): overage $0.37/min (Starter) and $0.32/min (Growth), billed in 6-second increments. Custom replicas beyond quota cost a one-time $65 / $40. Starter includes 3 replica trainings per month, Growth 7. High-volume enterprise estimates run about $0.26–0.31/min. Idle time is billed in real-time sessions — [Tavus pricing](https://www.tavus.io/pricing); [Activepieces Tavus guide](https://www.activepieces.com/blog/tavus-pricing-plans-per-minute-rates-2026-guide)
- Hedra Character-3 API: 540p 2.5¢/s, 720p 5¢/s, 1080p 6.25¢/s, prepaid wallet. Elsewhere Hedra advertises video "from 1.13¢/s" — [Hedra Character-3 model page](https://www.hedra.com/models/video/hedra/character-3); [Activepieces Hedra guide](https://www.activepieces.com/blog/hedra-pricing-2026-plans-credits-and-cost-per-video)
- D-ID API: the Lite plan works out to about $0.59 per finished minute (~1¢/s). This is a secondary source only — [Activepieces D-ID guide](https://www.activepieces.com/blog/d-id-pricing-2026-every-plan-cost-and-limit.md)
- Kling AI Avatar v2 on fal: Standard $0.0562/s, Pro $0.115/s ($6.90/min). Other hosts charge $0.035–0.073/s — [fal Kling Avatar v2 Standard](https://fal.ai/models/fal-ai/kling-video/ai-avatar/v2/standard); [fal Kling Avatar v2 Pro](https://fal.ai/models/fal-ai/kling-video/ai-avatar/v2/pro); [Segmind](https://www.segmind.com/models/kling-v2-standard-avatar/pricing)
- ByteDance OmniHuman on fal: $0.14/s on the model page, $0.16/s in fal's OmniHuman 1.5 guide (conflict) — [fal OmniHuman](https://fal.ai/models/fal-ai/bytedance/omnihuman); [fal OmniHuman 1.5 guide](https://fal.ai/learn/devs/omnihuman-15-user-guide)
- Kling LipSync (re-lipsyncing an existing video to new audio): $0.014 per input second, rounded up to 5 s increments — [fal Kling lipsync](https://fal.ai/models/fal-ai/kling-video/lipsync/audio-to-video)
- Creatify launched Boreal-H3, an ad-specific video model post-trained on MiniMax H3, on 2 Oct 2026. A secondary aggregator puts it at $0.04/s — [search summary of PR Newswire via Sacra/aggregators](https://sacra.com/c/creatify) (secondary; unverified)

**General text/image-to-video models (for b-roll or scenes with the face as a reference)**
- Google Veo 3.1 on the Gemini API: Standard $0.40/s (720p/1080p), $0.60/s (4K). Fast $0.10 / $0.12 / $0.30 per second. Lite $0.05 (720p) / $0.08 (1080p), no 4K. Audio included. An 8 s 1080p clip costs $0.64 on Lite, $0.96 on Fast, $3.20 on Standard. Fast prices were cut on 7 Apr 2026 (720p from $0.15 to $0.10). Reference images ("ingredients", up to 3) are reported on Fast. Lite support is disputed, and Standard is described as frame-only — [Google Developers Blog: Veo 3.1](https://developers.googleblog.com/en/introducing-veo-3-1-and-new-creative-controls-in-the-gemini-api); [Google blog: Veo 3.1 Lite](https://blog.google/innovation-and-ai/technology/ai/veo-3-1-lite/); [The Decoder](https://the-decoder.com/googles-veo-3-1-lite-cuts-video-generation-costs-by-more-than-half/); [Layer3 Labs Veo pricing, Sep 2026](https://www.layer3labs.io/guides/veo-3-pricing)
- Veo 3.1 on fal: Fast $0.10/s without audio, $0.15/s with audio (720p/1080p), $0.30/$0.35 at 4K. Standard is about $0.20/$0.40. fal has a dedicated reference-to-video endpoint — [fal Veo 3.1 Fast](https://fal.ai/models/fal-ai/veo3.1/fast); [fal Veo 3.1 reference-to-video](https://fal.ai/models/fal-ai/veo3.1/reference-to-video)
- Kling 3.0 Pro on fal: about $0.224/s with audio off and $0.336/s (or $0.28, conflicting) with audio on. Kling 2.5 Turbo Pro is $0.07/s — [fal pricing](https://fal.ai/pricing) (via search summary; figures conflict)
- Sora 2: the API and Videos API shut down on 24 Sep 2026, with "no one-to-one replacement". The app and sora.com closed on 26 Apr 2026. The last prices were $0.10/s (720p) and Sora 2 Pro at $0.30–0.70/s — [OpenAI Sora 2 model page](https://developers.openai.com/api/docs/models/sora-2); [eesel](https://eesel.ai/blog/sora-2-in-the-api-pricing)
- Sora cameos, for context: the feature was opt-in. Jake Paul called himself "the first celebrity NIL cameo user". Altman had floated paying rightsholders, but I found no evidence that a paid cameo marketplace ever launched before the shutdown — [Scientific American](https://www.scientificamerican.com/article/jake-pauls-deepfake-gambit-sparks-debate-over-sora-cameos-and-digital/); [TechCrunch](https://techcrunch.com/2025/10/04/sam-altman-says-sora-will-add-granular-opt-in-copyright-controls); [The Decoder](https://the-decoder.com/openai-moves-sora-to-paid-model-discovers-concept-of-paying-for-content/)

**Identity-consistent images**
- FLUX LoRA training: about $2 per run at 1,000 steps on fal, scaling linearly with steps. fal's portrait trainer charges $0.0024/step with a 1,000-step minimum (about $2.40). A face LoRA on FLUX.1 [dev] costs about $6 for 2,500 steps. Replicate's fast FLUX trainer costs under $2 and takes under 2 minutes — [fal fine-tune guide](https://fal.ai/learn/devs/how-to-fine-tune-flux-with-the-api); [fal portrait trainer](https://fal.ai/models/fal-ai/flux-lora-portrait-trainer); [Replicate changelog](https://replicate.com/changelog/2025-05-23-faster-flux-trainer)
- Reference photos needed: LoRA needs 10–20 varied photos at 1024×1024 or larger. Tuning-free PuLID (FLUX) works from one reference image, with 3+ recommended (vendor claim) — [Sozee guide (vendor)](https://www.sozee.ai/resources/best-tools-realistic-ai-flux/); [Replicate flux-pulid](https://replicate.com/bytedance/flux-pulid)
- Image inference with a LoRA, for example FLUX 3 Klein LoRA endpoints, is quoted at $0.012–0.035 per megapixel — [fal fine-tune guide](https://fal.ai/learn/devs/how-to-fine-tune-flux-with-the-api)

**Open-source self-hosting**
- HunyuanVideo-Avatar: single-GPU inference with FP8, CPU offload and a low-VRAM flag. Vendors recommend 40 GB+ VRAM (L40S/H100) — [Hugging Face: tencent/HunyuanVideo-Avatar](https://huggingface.co/tencent/HunyuanVideo-Avatar); [Spheron](https://www.spheron.network/blog/image-to-video-gpu-cloud-ltx-wan-hunyuan/)
- Wan 2.2 S2V-14B (speech-to-video): single-GPU with offload. A 48 GB card is recommended. Under 16 GB it bottlenecks on system RAM — [AMD ROCm blog](https://rocm.blogs.amd.com/artificial-intelligence/audio-driven-videogen/README.html); [Runpod](https://www.runpod.io/articles/guides/best-gpu-for-ai-video)
- InfiniteTalk (MeiGen): has a low-VRAM streaming mode with a 480p option and supports 8-GPU runs. No official VRAM minimum was found — [GitHub MeiGen-AI/InfiniteTalk](https://github.com/MeiGen-AI/InfiniteTalk)
- Input requirements in practice: OhChat builds a twin from 30 images plus a 30-minute voice conversation. H&M built twins from "numerous photos from different angles and lighting" — [Black Enterprise](https://www.blackenterprise.com/ai-clones-influencer-economy/); [ABC7/CNN](https://abc7news.com/post/fashion-giant-hm-plans-use-ai-clones-human-models-not-everyone-is-happy/16115370/)
- Latency reference: Arcads reports about 2.5 minutes per generated actor video — [Arcads reviews](https://www.datastudios.org/post/arcads-ai-ugc-video-ad-generation-credit-costs-and-actor-realism-explained) (secondary)

### Inferences
- **Cost per 30 s talking-head clip, single attempt**: Avatar III ~$0.30; D-ID ~$0.30; Hedra 720p $1.50 / 1080p $1.88; Kling Avatar Std $1.69 / Pro $3.45; HeyGen Avatar IV twin $2.42; Avatar V $3.60; OmniHuman $4.20–4.80. If 2–3 takes are needed per accepted video, budget **$3–10 COGS per accepted 30 s clip** at premium quality, or under $1 at budget tiers.
- **Recommended stack for the hackathon**: fal.ai as a single API key with many models (Kling Avatar v2, OmniHuman, Veo 3.1 reference-to-video, FLUX/PuLID). That reduces vendor wiring. HeyGen or Hedra make good secondary "premium" options. In production, a likeness marketplace should not rely on one closed vendor: Sora's shutdown shows a vendor can disappear in months, and HeyGen/Synthesia-style twin products also compete with you for the same talent.
- Self-hosting open models such as Wan S2V or HunyuanVideo-Avatar on 40–80 GB GPUs only makes sense later, at volume, or for data-control reasons. It is not realistic in 24 h.
- A photo-only avatar (one image) is enough for a demo. Production-grade "digital twin" quality typically uses a short training video (the HeyGen/Tavus pattern) or 10–30 photos (the LoRA/OhChat pattern).

### Gaps
- Synthesia API, Runway (Act-Two / Gen-4 References) and Google's own avatar products: no 2026 per-second prices were retrieved.
- HeyGen's official developer pricing page could not be fetched. The two conflicting HeyGen rate cards could not be reconciled.
- No independent quality benchmark (lip-sync accuracy, identity similarity) comparing these avatar APIs was found.
- No quantified render latency per API, except the Arcads figure of about 2.5 min.

## 2. Voice pairing (full digital twin)

### Takeaway
Voice adds negligible marginal cost: roughly cents per 30 s script for TTS on a cloned voice. Voice cloning requires an ElevenLabs paid tier (Instant from Starter, Professional from Creator). As with faces, voice consent is the hard part.

### Cited Findings
- ElevenLabs tiers: Free $0, Starter $6, Creator $22, Pro $99, Scale $299, Business $990 per month. Instant Voice Cloning starts on Starter, Professional Voice Cloning on Creator — [DEV/techsifted summary](https://dev.to/techsifted/elevenlabs-pricing-2026-plans-credits-and-api-costs-explained-1549); [ElevenLabs API pricing](https://elevenlabs.io/pricing/api)
- A third-party table lists ElevenLabs v4 Turbo TTS at about $0.04 per 1K characters — [search summary; Puter guide, Jun 2026](https://developer.puter.com/tutorials/elevenlabs-api-pricing/) (secondary)
- Since 2 Nov 2026, Professional Voice Clones can be fine-tuned on Eleven v4 in every workspace — [bigvu](https://bigvu.tv/blog/elevenlabs-pricing-2026-plans-credits-commercial-rights-api-costs/) (secondary, citing changelog)
- HeyGen offers voice cloning bundled into its avatar products — [HeyGen Help](https://help.heygen.com/en/articles/10060327-heygen-api-pricing-explained)

### Inferences
- A 30 s ad script is about 75 words, or about 450 characters, so TTS costs about $0.02 at $0.04/1K. Voice is under 1% of COGS.
- The pipeline is script → ElevenLabs TTS (cloned voice) → audio-driven avatar (Kling Avatar / OmniHuman / Hedra / HeyGen). It produces a full twin from one selfie video, which can supply both face frames and a voice sample.
- For HACKSTAGE, voice matters a lot for music artists. Licensing a singer's voice is legally and emotionally more sensitive than the face, so default to speaking voice only and opt-in for singing.

### Gaps
- No official per-character API rate was retrieved from elevenlabs.io directly.
- Romanian-language TTS quality on cloned voices was not checked.

## 3. Unit economics: buyer price vs. generation cost vs. revenue share

### Takeaway
Human UGC creators charge about $150–500 per video, plus €250 to €1,000+ for paid-ads usage rights. AI generation costs $1–10 per accepted clip. So a marketplace can price a licensed AI video at roughly $29–99, pay the face owner 30–50%, and still keep 35–55% platform gross margin. The economics work. The risk sits in demand concentration (a few famous faces) and in trust-and-safety cost.

### Cited Findings
- Human UGC rates for 2026 mostly fall between $150 and $500 per video. Influee's median is about $175. Fueler's US average is about $212 for 30–60 s. Collabstr reports a $180 average ask and $154 average actual payout. Experienced tiers cost $400–800 (mid) and $1,000–3,000+ (established) — [Influee](https://influee.co/blog/ugc-price); [Fueler](https://fueler.io/blog/ugc-creator-rates-in-the-us-pricing-guide); [hoo.be](https://hoo.be/blog/ugc-creator-rates-2026)
- Usage rights are priced separately: about €250 per video for paid-ads use, and €1,000+ per deliverable for unlimited paid usage. Bundles are discounted about 19% at 5+ videos — [Xolo](https://blog.xolo.io/top-ugc-creator-pricing-guide-with-rate-examples); [Influee](https://influee.co/blog/ugc-price)
- AI UGC SaaS pricing: Arcads Starter is $110/month for 8,000 credits — [Arcads review 2026](https://creatify.ai/review/arcads-ai?via=adtestbench) (competitor-authored review; treat with caution)
- Existing likeness-platform splits: OhChat creators keep 80% of revenue their AI avatar earns. Twinity runs a B2B subscription with automatic revenue sharing. Metaphysic Pro charges $8,000–10,000 per year for digital twin management — [Black Enterprise](https://www.blackenterprise.com/ai-clones-influencer-economy/); [EWOR: Twinity](https://www.ewor.com/startups/twinity); [VentureBeat: Metaphysic Pro](https://venturebeat.com/business/metaphysic-pro-wants-performers-to-copyright-manage-and-monetize-their-digital-twins)
- H&M pays its digital-twin models "based on the rates set by their agents". The models own their twins and can license them to other brands, including competitors — [ABC7/CNN](https://abc7news.com/post/fashion-giant-hm-plans-use-ai-clones-human-models-not-everyone-is-happy/16115370/)
- Creator-side advice: walk away from broad, permanent rights for a flat fee — [Toptal](https://www.toptal.com/creator/post/should-you-license-your-likeness-to-ai)
- Identity verification costs: AWS Rekognition Face Liveness is about $0.015 per check (first 500K/month). CompareFaces is $0.001 per image. Stored face vectors cost $0.00001 each per month — [AWS Rekognition pricing](https://aws.amazon.com/rekognition/pricing/); [Stork summary](https://stork.ai/en/amazon-rekognition) (liveness rate is third-party)

### Inferences
Worked example, one 30 s licensed AI ad with a 30-day paid-social license. My model, illustrative:

| Line | Budget face (micro-creator) | Mid face (influencer) |
|---|---|---|
| Buyer price | $29 | $99 |
| Face owner share | 40% = $11.60 | 50% = $49.50 |
| Generation COGS (2–3 takes, incl. voice) | ~$3 (Hedra/Kling Std) | ~$8 (HeyGen Avatar IV/V or OmniHuman) |
| Moderation + verification amortized | ~$0.10–0.50 (LLM prompt check, face match; liveness is one-off at onboarding ≈ $0.02) | ~$0.50 |
| Payment processing (assumed ~3% + $0.30; not sourced) | ~$1.20 | ~$3.30 |
| **Platform contribution** | **~$12.7 (44%)** | **~$37.7 (38%)** |

- At $29–99 the buyer still pays 5–15x less than a human UGC video with paid-usage rights ($150–500 + €250+). The face owner earns $12–50 per video with no shoot time. That compares with Collabstr's $154 average real payout for a full human shoot, so the pitch is volume and passive income.
- A 30–50% owner share is defensible next to OhChat's 80% (fan-chat, where the creator brings the audience) and against SaaS tools like Arcads, which pay stock actors a one-off fee. Suggested positioning: **70/30 in the owner's favour for fan-facing products, where the creator drives traffic, and 40–50% for brand/B2B buys, where the platform drives demand**.
- Celebrity tier: price per license, with a minimum fee plus per-use royalty, not per video. A famous artist's face for a brand campaign is a negotiated deal (H&M uses agency rates), so the platform's role there is workflow, consent ledger and enforcement.
- Sensitivities: retries and failed generations are the biggest COGS swing, from 1x to 5x. Free trial generations can destroy margin, so always generate watermarked low-res previews first (Hedra 540p at 2.5¢/s gives a 30 s preview for $0.75).

### Gaps
- No verified data on what brands actually pay per AI-avatar video when the face belongs to a real, named person rather than a stock actor.
- Stock video and model licensing fees (Getty/Shutterstock model-released footage) were not retrieved.
- No data on take/retry ratios in production for these APIs.

## 4. Demand-side evidence

### Takeaway
Demand for AI-generated ad video is proven. Arcads and Creatify each reached about $9–15M ARR within about 2 years with tiny teams. Brands (H&M) and talent agencies (WME/CAA via Loti and Vermillio) are actively building likeness programs. But "license your real face to strangers" marketplaces are still early-stage, with no breakout winner, and Sora's paid cameo economy never materialised before the shutdown.

### Cited Findings
- Arcads reported $10M ARR and 6,000+ customers with a team of 8, bootstrapped in about 20 months (founder interview, about Nov–Dec 2025). Latka claims $15M revenue by April 2026 (unverified, internally inconsistent). There are reports of a $16M seed in Jan 2026, which conflicts with the bootstrapped narrative. Arcads offers 300+ to 1,000+ AI actors — [Founderpath interview](https://founderpath.com/resources/romain-torres-arcads-10m-arr-ai-video-ads-sales/watch); [Latka](https://getlatka.com/companies/arcads.ai)
- Creatify crossed $9M ARR and raised a $15.5M Series A (co-led by WndrCo/Katzenberg and Kindred) in May 2025, about 18 months after launch. An unverified aggregator later claims $10M+ ARR and 10,000 teams. Creatify launched its Boreal-H3 ad video model on 2 Oct 2026 — [BusinessWire](https://www.businesswire.com/news/home/20250528506486/en/Creatify-Crosses-$9M-ARR-Raises-$15.5M-Series-A-to-Launch-the-First-End-to-End-AI-Ad-Agent-for-Video); [Sacra](https://sacra.com/c/creatify)
- Market size: Grand View puts the AI avatar market at $808M (2025), $1.08B (2026) and $7.9B (2033), a 32.9% CAGR. GMI estimates $6.3B (2025), $8.4B (2026) and $93.4B (2035). A secondary stats site projects $9.1B global AI video ad spend in 2026, about 12% of digital video ads. Credence sizes the UGC ad-creator marketplace at $500M (2025), rising to $1.89B (2035) — [Grand View Research](https://www.grandviewresearch.com/industry-analysis/artificial-intelligence-ai-avatar-market-report); [GMI](https://gminsights.com/industry-analysis/ai-avatars-market); [Morphed (secondary)](https://morphed.app/stats/ai-video-ads-statistics); [Credence](https://www.credenceresearch.com/report/ugc-ad-creator-marketplace-market)
- Brand adoption: H&M creates digital twins of 30 models. The models own them, can license them to competitors and are paid agency rates. The first images ran in July 2025. Unions (Equity) raised concerns — [FashionUnited](https://fashionunited.com/news/fashion/h-m-turns-to-ai-digital-twins-in-new-campaign-as-fashion-grapples-with-blurred-realities/2025070466982); [ABC7/CNN](https://abc7news.com/post/fashion-giant-hm-plans-use-ai-clones-human-models-not-everyone-is-happy/16115370/)
- Likeness-licensing startups: OhChat (80/20), Casters (license/sell/rent likeness), MyLikenessAI, Twinity, BridgeBrain, 2wai (entertainers/athletes), Metaphysic Pro — [Black Enterprise](https://www.blackenterprise.com/ai-clones-influencer-economy/); [Product Hunt: Casters](https://www.producthunt.com/products/casters/launches); [Product Hunt: MyLikenessAI](https://www.producthunt.com/posts/mylikenessai); [Axios: 2wai](https://www.axios.com/2025/06/25/calum-worthy-russell-geyser-2wai-digital-twin); [Stanford CodeX techindex: FameFlow](https://techindex.law.stanford.edu/companies/fameflow)
- Talent-side protection demand: Loti AI raised a $16.2M Series A in April 2025 (Khosla; $23M total) and partners with WME, CAA and CMG. It claims 95% takedown success within 17 hours, and The Ankler reports tens of thousands of takedown requests per day. Loti's "next phase is licensing and royalties". It partnered with Underscore Talent for digital creators in January 2026. Vermillio (Sony-backed, raised $16M) works with WME — [BusinessWire](https://www.businesswire.com/news/home/20250415846205/en); [The Ankler](https://theankler.com/p/identity-is-the-new-piracy-will-you); [GeekWire](https://www.geekwire.com/2025/seattle-startup-loti-lands-16m-to-help-celebs-politicians-and-ceos-detect-deepfakes/)
- Risk on the creator side: AI clones may cannibalise creators' engagement and revenue — [Digiday](https://digiday.com/media/the-rundown-ai-clones-split-the-creator-economy/)

### Inferences
- The demand evidence is strong for **AI UGC ads with stock or synthetic actors** and for **likeness protection**. The marketplace thesis sits between them, and Loti explicitly says it is moving toward "licensing and royalties". That is both validation and a signal that well-funded incumbents with agency access will compete.
- The Sora shutdown removed the best-known consumer "let others use my face" mechanic. That leaves room for a consented, revenue-sharing alternative aimed at fans and brands.
- The most defensible wedge is probably **artist/influencer-to-fan and artist-to-brand** with label or management buy-in, which is exactly HACKSTAGE's organizer profile. An open "anyone uploads a face" marketplace is weaker: a supply glut of non-famous faces competes with free synthetic actors.

### Gaps
- No primary 2026 ARR figures for Arcads, MakeUGC or Creatify. The MakeUGC traction search was not completed.
- No data on how much revenue likeness-licensing startups actually pay out to talent.
- No Romania- or CEE-specific market data.

## 5. Hard technical problems: verification, misuse prevention, watermarking, moderation, legal

### Takeaway
Each piece has an off-the-shelf solution, and the per-unit cost is cents: AWS liveness at ~$0.015/check, face compare at $0.001/image, LLM prompt classifiers, watermark/C2PA libraries, and Loti/Vermillio-style detection. The hard part is integrating them into one consent-to-output provenance chain. Since 2 Aug 2026 that chain is also a legal requirement in the EU, which makes a compliant marketplace more valuable.

### Cited Findings
- Liveness and face match: AWS Rekognition Face Liveness is priced per check (~$0.015, dropping to $0.010 at volume). CompareFaces costs $0.001 per image — [AWS Face Liveness](https://aws.amazon.com/rekognition/face-liveness); [AWS Rekognition pricing](https://aws.amazon.com/rekognition/pricing/); [Stork summary](https://stork.ai/en/amazon-rekognition)
- EU AI Act Article 50 transparency obligations (machine-readable, detectable marking of AI output, plus deepfake labelling by deployers) have applied since **2 Aug 2026**. The Code of Practice on transparency of AI-generated content was published 10 Jun 2026 and assessed as adequate on 9 Jul 2026. About 190 organisations had signed by end of July. It allows "post-hoc" or "model" watermarking. Commission guidelines followed on 20 Jul 2026, along with optional EU labelling icons — [European Commission: Code of Practice](https://digital-strategy.ec.europa.eu/en/policies/code-practice-ai-generated-content); [Orrick, Aug 2026](https://www.orrick.com/en/Insights/2026/08/EU-AI-Act-Transparency-OBLIGATIONS-for-AI-Generated-Content-Article-50); [Bundesnetzagentur](https://bundesnetzagentur.de/EN/Areas/Digitalisation/AI/04_Transparency/code_of_practice/start.html)
- US NO FAKES Act (digital replica right with DMCA-style notice/counter-notice): reintroduced as S.4591 on 20 May 2026. The Senate Judiciary Committee passed it unanimously on 18 Jun 2026. It was reported "dead for now" after Sen. Cruz objected to unanimous consent (7 Oct 2026). The bill would preempt future state laws but not Tennessee's ELVIS Act — [Sen. Blackburn press release](https://www.blackburn.senate.gov/2026/6/blackburn-coons-bipartisan-bill-to-protect-individuals-and-creators-from-deepfakes-passes-senate-judiciary-committee); [Manatt](https://www.manatt.com/insights/newsletters/client-alert/congress-reintroduces-the-no-fakes-act-what-s-new-in-the-2026-bill); [Daily Journal](https://www.dailyjournal.com/article/395055-no-fakes-act-dead-for-now-as-cruz-objects-to-unanimous-consent-request)
- Sora's experience: after Bryan Cranston deepfakes, OpenAI strengthened guardrails on voice and likeness without consent. Cameo (the company) sued OpenAI over the "cameo" trademark — [MacRumors](https://www.macrumors.com/2025/10/20/openai-sora-deepfake-restrictions/); [Scientific American](https://www.scientificamerican.com/article/jake-pauls-deepfake-gambit-sparks-debate-over-sora-cameos-and-digital/)
- Re-upload and misuse detection as a service: Loti (auto-takedown, 95% within 17 h) and Vermillio (detects generative content using a client's likeness or voice) — [BusinessWire](https://www.businesswire.com/news/home/20250415846205/en); [The Ankler](https://theankler.com/p/identity-is-the-new-piracy-will-you)
- Legal questions remain open around likeness rights, data provenance and diversity erosion with digital twins — [ABC7/CNN on H&M](https://abc7news.com/post/fashion-giant-hm-plans-use-ai-clones-human-models-not-everyone-is-happy/16115370/); [Loyola IP Bytes](https://blogs.luc.edu/ipbytes/?p=5217)

### Inferences
Reference trust-and-safety pipeline (all components exist; costs are per event):
1. **Onboarding:** active liveness with a selfie video (AWS Face Liveness, ~$0.015) → spoken consent statement recorded and hashed → face embedding stored as the "owner template" → optional ID document check for payouts (KYC vendor; cost not researched).
2. **Anti-impersonation:** every uploaded reference photo or video must match the liveness-verified template (CompareFaces, $0.001/img). Also run a 1:N search against a "protected faces" index of public figures who have not opted in, to block uploading a celebrity's photo as yourself. This is what Sora-style systems implicitly needed.
3. **Request policy:** owner-defined licence (allowed categories, banned categories such as politics, adult, alcohol, gambling and religion; max duration; territories; price) + LLM classifier on the script/prompt + keyword blocklist → auto-approve, owner review, or reject.
4. **Output:** visible "AI-generated" label (EU icon) + invisible watermark + C2PA manifest carrying licence ID, owner ID and buyer ID → covers Art. 50 marking and deepfake labelling.
5. **Post-publication:** perceptual-hash registry of outputs to detect re-uploads and licence expiry. Partner with or emulate Loti/Vermillio for web scanning and takedowns.
- Moderation cost is small next to generation (cents per request using a small LLM). The real cost is human review for edge cases and celebrity disputes.
- Fail-safe defaults: kill switch (the owner can revoke, which blocks future generations; past licences honoured until expiry), no adult or political content at launch, minors excluded (18+ verification).

### Gaps
- C2PA tooling (c2patool, c2pa-js) and its acceptance under the EU Code of Practice: no source retrieved on whether C2PA is named in the Code.
- Watermark robustness against re-encoding and cropping: not researched.
- Romanian and EU personality-rights law (GDPR biometric data under Art. 9 needs explicit consent): no source retrieved. Denmark's proposed likeness-copyright law was not checked.
- KYC/ID verification vendor pricing (Persona, Onfido, Veriff) not retrieved.

## 6. Hackathon MVP (24 h) and 3-month plan; fit with HACKSTAGE

### Takeaway
HACKSTAGE (Bucharest, HALO Events, 12–13 Dec 2026, 24 h, 1,100 participants, about 350 teams, €15K prizes) is run by music, festival and influencer companies. That makes an "artist likeness licensing" product an unusually direct fit for the "tools for artists/talent", "brand partnerships" and "fan communities" challenges. A credible 24 h demo is: selfie-video onboarding with consent → catalog with licence terms → brand or fan request → policy auto-approval → AI video generated by API → watermark + provenance → payout ledger. Pre-render the hero videos as a fallback because of multi-minute render times.

### Cited Findings
- HACKSTAGE: 24-hour AI hackathon for the entertainment industry (music, film, festivals) on 12–13 Dec 2026 at HALO Events, Bucharest. It expects 1,100 participants and 350 teams, offers €15,000 in prizes and is free to enter. Organisers are Nibiru, Beach, Please! (festival), Selly Media Network and Global Records Group (record label/management). Partners include Honua Music Group, Vidra Productions, The Drop and WBT. It bills itself as Romania's first "vibe coding" hackathon dedicated to entertainment. Organisers may offer collaborations or jobs — [Romania Insider](https://www.romania-insider.com/hackstage-ai-hackathon-bring-1100-participants-bucharest-weekend); [StartupCafe](https://startupcafe.ro/selly-global-records-organizare-hackathon-1100-participanti-premii-valoare-totala-15000-euro-111502); [Revista Biz](https://www.revistabiz.ro/hackstage-cel-mai-mare-hackathon-din-romania-aduce-la-bucuresti-1-100-de-participanti-si-350-de-echipe/)
- Concurrency and latency limits that shape a live demo: HeyGen API allows 10 concurrent videos. AI actor videos take about 2.5 min — [Activepieces HeyGen](https://www.activepieces.com/blog/heygen-api-pricing-features-and-how-to-use-it-2026.md); [datastudios on Arcads](https://www.datastudios.org/post/arcads-ai-ugc-video-ad-generation-credit-costs-and-actor-realism-explained)
- HeyGen has offered no free API credits since Feb 2026, so teams need a funded wallet. Veo 3.1 has no free tier on the Gemini API — [Activepieces HeyGen](https://www.activepieces.com/blog/heygen-api-pricing-features-and-how-to-use-it-2026.md); [Layer3 Labs](https://www.layer3labs.io/guides/veo-3-pricing)

### Inferences
**24 h MVP: build for real vs. fake**

| Component | Build for real | Fake / mock |
|---|---|---|
| Onboarding | Webcam selfie video + spoken consent script, stored with hash and timestamp. Face embedding from the first frame (AWS CompareFaces or a local face-embedding lib) | Full KYC/ID check; certified liveness (show the AWS Face Liveness UI if time allows, otherwise a scripted "turn head / blink" prompt) |
| Licence terms | Form with JSON policy: price per video, allowed and banned categories, auto-approve toggle, max length, expiry, revoke switch | Territory and legal contract generation |
| Catalog | Grid of 3–5 consenting "faces" (team members, or an artist/influencer recruited on site) with sample clips | Search, ranking, reviews |
| Buyer request | Brand or fan types a brief → LLM writes the 20–30 s script → LLM policy check against the owner's rules → auto-approve or "sent to owner" | Negotiation/chat |
| Generation | ElevenLabs cloned voice → fal Kling Avatar v2 Std ($0.056/s) or Hedra (5¢/s) or HeyGen photo avatar. FLUX PuLID for stills | Long-form, multi-scene video. Pre-rendered "hero" videos ready in case the live render exceeds the demo slot |
| Safety | Upload-face-mismatch block (try uploading a celebrity photo: rejected). Visible "AI-generated" watermark | C2PA manifest (stretch goal), web re-upload scanning (show a mock dashboard "Loti-style") |
| Payments | Ledger table: each generation logs price, owner share (e.g., 50%), platform fee, COGS. Owner earnings dashboard | Real Stripe Connect payouts (test mode at most) |

- Suggested stack for speed: Next.js/Vercel + Supabase (auth, Postgres, storage) + fal.ai + ElevenLabs + an LLM API. Expected demo spend is under $50–100 in API credits, given $1–4 per 30 s clip and about 20–30 test generations.
- **HACKSTAGE positioning:** pitch it as a likeness-licensing tool for the artists on the organisers' rosters (Global Records artists, Selly influencers, Beach, Please! line-up), not as a generic faces marketplace. Three demo stories:
  1. **Brand partnerships:** a drinks or telco brand gets 10 localized short ads with the artist's twin in an hour, auto-approved within the artist's rules, with revenue share logged.
  2. **Fan communities:** a fan buys a personalized birthday or festival-hype video from the artist's twin, a Cameo-style mechanic with strict templates.
  3. **Live events:** a festival generates multilingual line-up announcements with each artist's consented twin.
  Each story maps to an official challenge, and the consent ledger and EU AI Act labelling answer the obvious "deepfake" objection from judges.
- Main pitch risks: judges from labels may worry about cannibalising artists. Answer with owner control (per-use approval, revoke, category bans) and with revenue they don't get today.

**3-month plan (Jan–Mar 2027), if pursued**
- Month 1: trust-and-safety core (production liveness + KYC, protected-faces index, policy engine, C2PA + watermark, audit log). Legal templates under GDPR Art. 9 biometric consent and EU AI Act Art. 50. Choose a primary and backup generation vendor (avoid single-vendor risk; compare Kling/OmniHuman/Hedra/HeyGen on identity fidelity with 5 test faces).
- Month 2: supply pilot with 10–20 Romanian artists and influencers via a label or MCN partner (Selly / Global Records-type). Demand pilot with 3–5 brands. Price tests at $29 / $49 / $99 per clip and licence bundles. Measure retries per accepted video and approval latency.
- Month 3: Stripe Connect payouts, owner dashboards, re-upload monitoring (build perceptual-hash registry or partner with a detection vendor), fan product (personalized clips). Target metrics: accepted videos per week, GMV, owner payout per face, gross margin over 35%, zero unconsented-face incidents.
- Rough 3-month budget driver: generation COGS scales with usage at $1–10 per clip. Fixed costs are mainly engineering and legal; no figures were researched.

### Gaps
- No official HACKSTAGE challenge brief or judging criteria page was found. The challenge list (fan communities, tools for artists/talent, brand partnerships, live events, content production) comes from the assignment, not from a retrieved source.
- Whether HACKSTAGE organisers provide API credits (fal/ElevenLabs/HeyGen) is unknown.
- Real-world live-demo render times per API (Kling Avatar, Hedra) were not measured. Test before the demo slot.
