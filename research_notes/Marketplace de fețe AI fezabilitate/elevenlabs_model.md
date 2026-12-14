# ElevenLabs Voice Library / Iconic Marketplace business model and analogous likeness-licensing marketplaces

Research date: 12 Dec 2026. Method note: in this session WebFetch could not reach elevenlabs.io, help.elevenlabs.io or most third-party sites, so I could not open full pages. Every finding below comes from search-result snippets and summaries of the cited URLs. Figures are company-reported unless marked otherwise. Before relying on exact rates, check the live ElevenLabs Voice Library Addendum (https://elevenlabs.io/vlaeu) and the payout help pages.

## 1. How the ElevenLabs Voice Library works (listing, verification, payouts, notice periods, owner controls, moderation)

### Takeaway
The Voice Library is an opt-in marketplace inside the ElevenLabs subscription product. Only verified **Professional Voice Clones (PVC)** can be listed. The owner earns a per-character cash reward when paying users generate speech with the voice. The owner also commits to a **notice period** (30 days to 2 years) that protects buyers if the voice is later withdrawn. ElevenLabs sets a low default rate (about $0.03 per 1,000 characters). Higher rates go to high-quality or rare voices, and payouts run through Stripe Connect.

### Cited Findings
**Who can list and verification**
- Only Professional Voice Clones can be shared. Instant Voice Clones and Voice Design voices are excluded. The docs describe the Voice Library as a marketplace where the community shares PVCs and earns rewards when others use them. — [ElevenLabs docs: Voice Library](https://elevenlabs.io/docs/eleven-creative/voices/voice-library.mdx); [ElevenLabs docs (product guide)](https://elevenlabs.io/docs/product-guides/voices/voice-library)
- Verification is a "voice captcha". The user reads a prompt aloud within about 10 seconds. After a failed match they have 4 more attempts, and once all fail they must contact the help center for manual verification. — [ElevenLabs docs: Voice Library](https://elevenlabs.io/docs/eleven-creative/voices/voice-library.mdx)
- Sharing is opt-in. Cloned voices stay private to the creator's account by default, and the owner publishes from My Voices via "Publish to Library". — [ElevenLabs docs: Voice Library](https://elevenlabs.io/docs/eleven-creative/voices/voice-library.mdx)
- Voices reportedly go through a short review by the ElevenLabs team before they become discoverable (secondary source). — [artificial-intelligence-wiki.com guide](https://artificial-intelligence-wiki.com/ai-for-content-creators/ai-audio-and-voice-synthesis/elevenlabs-voice-library/)
- The Voice Library terms reportedly exclude Illinois residents (third-party guide; plausibly tied to Illinois BIPA biometric law, see section 5). — [moneypantry.com](https://moneypantry.com/make-money-with-elevenlabs/)

**Payout model and rates**
- The default reward is about $0.03 per 1,000 characters generated. Voices with "HQ" status or rare qualities can request higher rates, up to about $0.20 per 1,000 characters. These figures are attributed to the ElevenLabs blog and repeated by secondary sites. — [ElevenLabs blog: monetize your voice](https://elevenlabs.io/blog/monetize-your-voice-with-elevenlabs-voice-library-and-create-passive-income); [sidehustlemastery.com](https://sidehustlemastery.com/how-to-make-money-with-elevenlabs-voice-library/)
- Conflicting older figure: one Substack post cites a default of about 1.1 cents per 1,000 characters, rising to about 3 cents. This probably reflects an earlier rate card. — [singlecatholicwriter Substack](https://singlecatholicwriter.substack.com/p/thinking-of-selling-your-voice-read)
- Generation by free-tier users reportedly does not count toward earnings (citing ElevenLabs payout docs via secondary source). — [jordanhongtai.com guide](https://www.jordanhongtai.com/guides/elevenlabs-voice-library-income)
- Secondary sources say the default rate depends on the length of notice period the owner commits to, with longer commitments earning better terms. I found no official table confirming this. — [jordanhongtai.com guide](https://www.jordanhongtai.com/guides/elevenlabs-voice-library-income); [artificial-intelligence-wiki.com](https://artificial-intelligence-wiki.com/ai-for-content-creators/ai-audio-and-voice-synthesis/elevenlabs-voice-library/)
- Payouts run on Stripe Connect. ElevenLabs used it to build a marketplace where actors "clone their voices for commercial projects, set terms, and receive payouts any time an ElevenLabs user selects their voice." — [Stripe customer story: ElevenLabs](https://stripe.com/customers/elevenlabs)
- Payouts are reportedly weekly, with a $10 minimum balance (third-party guides; may be dated). — [moneypantry.com](https://moneypantry.com/make-money-with-elevenlabs/); [artificial-intelligence-wiki.com](https://artificial-intelligence-wiki.com/ai-for-content-creators/ai-audio-and-voice-synthesis/elevenlabs-voice-library/)
- Cash payouts were added in February 2024. Before that, sharing was rewarded differently, likely with credits; I did not verify how. — [ElevenLabs on X, Oct 2024](https://x.com/ElevenLabs/status/1850957347004518427?lang=en); [Blockchain.News](https://blockchain.news/news/elevenlabs-1-million-voice-library-payouts)

**Notice periods and owner controls**
- Notice periods run from a 30-day minimum to a 2-year maximum. When an owner stops sharing, the voice leaves the library immediately but stays available for the notice period to users who had already saved or used it. — [ElevenLabs help: What is a notice period?](https://help.elevenlabs.io/hc/en-us/articles/33533163659921-What-is-a-notice-period)
- If a voice has no notice period and its owner stops sharing, users lose access immediately. The notice period in force when a user saved or used the voice is recorded on that account. Re-sharing a voice resets the notice period. — [ElevenLabs docs: Voice Library](https://elevenlabs.io/docs/eleven-creative/voices/voice-library)
- Owners can extend a notice period after sharing but cannot shorten it. — [Stanford AI Learning Hub: ElevenLabs voices & consent](https://ailearninghub.law.stanford.edu/elevenlabs-voice-and-audio/voices-and-consent/)
- "Live moderation" appears as a per-voice filter attribute in the voice picker, which suggests owners or ElevenLabs can apply content moderation to a specific voice's generations. I found no detailed explanation. — [Stanford AI Learning Hub](https://ailearninghub.law.stanford.edu/elevenlabs-voice-and-audio/voices-and-consent/)
- The legal terms for sharers sit in a separate "Voice Library Addendum" (EU version at /vlaeu). — [ElevenLabs Voice Library Addendum (EU)](https://elevenlabs.io/vlaeu)

**Platform-level moderation and safety**
- ElevenLabs says its "No-Go Voice" system blocks cloning of hundreds of public figures, alongside customer screening and voice CAPTCHA. — [digitalbydefault.ai review 2026](https://digitalbydefault.ai/blog/elevenlabs-voice-ai-review-2026-business-guide); [biometricupdate.com, Mar 2025](https://www.biometricupdate.com/202503/hi-mom-its-me-voice-cloning-services-demand-stronger-voice-deepfake-detection)

### Inferences
- The design keeps buyer trust (notice periods guarantee continuity) and owner trust (verification, opt-in, removal, possible moderation) inside one subscription. Buyers pay nothing extra per voice; ElevenLabs pays the owner out of subscription revenue. For a faces marketplace, this means the "license fee" can be a hidden cost of goods inside a subscription rather than a per-transaction price the buyer negotiates.
- The voice captcha (live read of a random prompt) is the key anti-impersonation step. The face equivalent would be a liveness check that matches the person in the training footage to the account holder.
- The notice-period mechanism translates directly to faces: brands that build campaigns or avatar agents on a face need assurance it won't disappear overnight.

### Gaps
- No official, current rate card was accessible (help-center pages blocked). Also unconfirmed: the exact link between notice-period length and rate, how "HQ" status is granted, and whether owners can set custom prices.
- No detail on what "live moderation" checks, or whether owners can block specific use categories (e.g. political or adult content) beyond the platform terms.

## 2. Published numbers: total paid out, voices, top earners, growth (2023–2026)

### Takeaway
Payouts rose from $0 to over $22M in about 27 months, roughly doubling every 6–7 months: $1M (Oct 2024), $4M+ (Stripe case study, ~early 2025), $5M (May 2025), $11M (Nov 2025), $22M+ (May 2026). More than 10,400 creators earn, across 32 languages. Earnings are highly concentrated: some top earners make over $10k a month, while most earn small amounts.

### Cited Findings
- Feb 2024: cash payouts introduced. — [ElevenLabs on X](https://x.com/ElevenLabs/status/1850957347004518427?lang=en)
- 28 Oct 2024: "Voice Actors have collectively earned over $1M on ElevenLabs since we added payouts in February." — [ElevenLabs on X](https://x.com/ElevenLabs/status/1850957347004518427?lang=en); [ElevenLabs blog: 1m payouts](https://www.elevenlabs.io/blog/1m-payouts); [Blockchain.News](https://blockchain.news/news/elevenlabs-1-million-voice-library-payouts)
- Stripe case study (written when ElevenLabs was valued at about $3B, i.e. ~early 2025): more than $4M paid out in total, with some top earners making more than $10,000 a month. — [Stripe customer story](https://stripe.com/customers/elevenlabs)
- ~May 2025: "We just passed $5M+ in total payouts to Voice Actors," marked by a redesigned Voice Library. — [ElevenLabs on X](https://x.com/ElevenLabs/status/1927417100601041207); also "In less than two years, voice actors have earned a combined $5 million" — [ElevenLabs blog: monetize your voice](https://elevenlabs.io/blog/monetize-your-voice-with-elevenlabs-voice-library-and-create-passive-income)
- Nov 2025: $11M+ in creator rewards and 10,000+ voices in the library, announced at the ElevenLabs Summit. — [BusinessWire, 11 Nov 2025](https://www.businesswire.com/news/home/20251111704426/en/ElevenLabs-Announces-Partnerships-with-Iconic-Hollywood-Actors)
- May 2026: "Voice creators on ElevenLabs have now earned over $22 million. We announced $11 million in earnings in November. Six months later, that number has doubled." More than 10,400 voice actors, podcasters, audiobook narrators and creators earn, with voices in 32 languages. — [ElevenLabs on X](https://x.com/ElevenLabs/status/2057840637504885216); [ElevenLabs blog: 22 million earned](https://elevenlabs.io/blog/22-million-earned-by-voice-creators-on-elevenlabs)
- Distribution is skewed. A third-party guide says headliners earn thousands while most earn under $100 a month. ElevenLabs itself says results "vary based on quality, discoverability, and demand." — [jordanhongtai.com guide](https://www.jordanhongtai.com/guides/elevenlabs-voice-library-income); [ElevenLabs blog](https://elevenlabs.io/blog/monetize-your-voice-with-elevenlabs-voice-library-and-create-passive-income)
- Some aggregator sites quote $2M or $10M totals. These conflict with ElevenLabs' own figures and look stale. — [money-forge.org](https://www.money-forge.org/blog/voice-acting-income-guide-2026)

### Inferences
- Average lifetime earnings per earning creator at May 2026 ≈ $22M / 10,400 ≈ $2,100. Given the stated skew, the median is likely far lower.
- At ~$0.03 per 1,000 characters, $22M implies roughly 700+ billion characters of paid generation on community voices. That is a rough order of magnitude only, since rates vary up to $0.20.
- Against ARR of $600M+ (section 4), cumulative creator payouts are small. Annualised (~$22M per 6 months ≈ $40–45M/yr run-rate by mid-2026), this is perhaps ~6–8% of revenue. The marketplace is a supply and differentiation engine (thousands of voices and languages) rather than a major cost line. This is an inference, not a reported figure.

### Gaps
- No official figure on total voices listed in 2026 (only "10,000+" in Nov 2025), the share of generations using community voices, named top earners, or a 2023 baseline. No figure found after May 2026, though one guide claims an update in Sept 2026 that I could not verify.

## 3. Iconic Marketplace / celebrity voices (Caine, McConaughey, 2025–2026)

### Takeaway
Launched 11 Nov 2025, the Iconic Marketplace is a separate, curated, request-and-approve channel. Brands browse a catalog and submit a project request. ElevenLabs routes it to the rights holder (talent, estate, or agency such as CMG Worldwide), and no audio is generated until the rights holder approves and terms are signed. It opened with about 25–28 voices: Michael Caine; Liza Minnelli; and archival or estate voices such as Maya Angelou, Alan Turing, Mark Twain and Thomas Edison. Matthew McConaughey is an investor and customer, not a marketplace voice. Financial terms and revenue shares have not been disclosed.

### Cited Findings
- Announced 11 Nov 2025 at the ElevenLabs Summit: partnerships with Michael Caine and Matthew McConaughey, plus the Iconic Marketplace launch. — [BusinessWire](https://www.businesswire.com/news/home/20251111704426/en/ElevenLabs-Announces-Partnerships-with-Iconic-Hollywood-Actors); [Variety AU](https://au.variety.com/2025/digital/news/matthew-mcconaughey-michael-caine-ai-voice-elevenlabs-29920/)
- Caine's licensed voice sits on the Iconic Marketplace, where companies can request approval to use it, and it also narrates on the ElevenReader app. Creative teams must get approval before each use. Caine joined more than 25 other iconic figures, including Maya Angelou, Alan Turing and Liza Minnelli. — [ElevenLabs blog: Sir Michael Caine](https://elevenlabs.io/blog/announcing-partnership-with-sir-michael-caine-to-newly-launched-iconic-marketplace); [Gizmodo](https://gizmodo.com/elevenlabs-makes-ai-voice-deals-with-matthew-mcconaughey-and-michael-caine-2000684043)
- ElevenLabs describes the marketplace as "a curated, two-sided platform" connecting companies with the relevant brand or IP rights holder. — [BusinessWire](https://www.businesswire.com/news/home/20251111704426/en/ElevenLabs-Announces-Partnerships-with-Iconic-Hollywood-Actors)
- McConaughey invested in ElevenLabs and is a customer. He uses it for a Spanish-language version of his newsletter, and his voice was not listed on the marketplace at launch. — [Gizmodo](https://gizmodo.com/elevenlabs-makes-ai-voice-deals-with-matthew-mcconaughey-and-michael-caine-2000684043); [Variety AU](https://au.variety.com/2025/digital/news/matthew-mcconaughey-michael-caine-ai-voice-elevenlabs-29920/)
- Launch catalog: 28 voices, including historical figures (Mark Twain, Thomas Edison, Alan Turing) rebuilt from archival recordings. Approved uses include film and documentary narration, advertising, games, audiobooks, podcasts and education. — [The Decoder](https://the-decoder.com/elevenlabs-opens-a-marketplace-for-iconic-ai-voices/); [PYMNTS 2026](https://www.pymnts.com/news/artificial-intelligence/2026/elevenlabs-lets-brands-rent-historys-most-famous-voices/)
- Flow: the brand submits a project request, ElevenLabs forwards it to the rights holder, and no audio is generated until that party approves and signs terms. — [PYMNTS 2026](https://www.pymnts.com/news/artificial-intelligence/2026/elevenlabs-lets-brands-rent-historys-most-famous-voices/); [xoomar.com](https://xoomar.com/technology/elevenlabs-iconic-voices-marketplace-ai)
- Supply comes partly through agencies. ElevenLabs partnered with CMG Worldwide, which manages rights for many living and deceased celebrities, to bring in estates under a "consent-driven, transparent licensing model." — [Radio World](https://www.radioworld.com/columns-and-views/guest-commentaries/elevenlabs-launches-ai-voice-licensing-marketplace); [PYMNTS](https://www.pymnts.com/news/artificial-intelligence/2026/elevenlabs-lets-brands-rent-historys-most-famous-voices/)
- The catalog later grew to include licensed franchise characters such as Hasbro properties (2026, per search summary of PYMNTS/related coverage; not independently confirmed). — [PYMNTS 2026](https://www.pymnts.com/news/artificial-intelligence/2026/elevenlabs-lets-brands-rent-historys-most-famous-voices/)
- Revenue model: a secondary company profile describes per-use royalties to rights holders with ElevenLabs taking a marketplace cut. No percentage is given and this is not official. — [akta.pro profile](https://akta.pro/company-profiles/000000n/elevenlabs)
- Caine's licensed AI voice narrated the opening of *The Odyssey* (audiobook sample, ~June 2026). — [Voice Over Herald](https://www.voiceoverherald.com/michael-caine-dies-93-ai-voice-odyssey/)
- [Dated: Dec 2026] Caine's death at 93 was reported around 1 Dec 2026. Coverage calls the deal a "forever deal" and says brands can still rent the voice. Voice Over Herald found no statement from ElevenLabs or the family, and says approvals and payment now fall to his estate. — [Moneywise](https://moneywise.com/news/top-stories/michael-caine-ai-voice-cloning-elevenlabs-matthew-mcconaughey); [Yahoo Finance](https://finance.yahoo.com/technology/ai/articles/michael-caine-licensed-iconic-voice-133000376.html); [Voice Over Herald](https://www.voiceoverherald.com/michael-caine-dies-93-ai-voice-odyssey/)
- Critique: PYMNTS argues that even consent-based licensing leaves working voice actors competing against licensed synthetic celebrity voices. — [PYMNTS](https://www.pymnts.com/news/artificial-intelligence/2026/elevenlabs-lets-brands-rent-historys-most-famous-voices/)

### Inferences
- ElevenLabs runs two tiers: (1) a self-serve, long-tail, fixed-rate, automated library, and (2) a premium, agency-brokered, per-project approval channel with negotiated fees. A faces marketplace should probably copy this split. Self-serve faces of ordinary people would be paid per second or minute rendered, while celebrity and estate faces would go through request, approval and contract.
- Estates (CMG-style agencies) are a fast supply source because they control many likenesses and want to monetise "dormant" assets. The Caine case shows that contracts must address post-mortem control explicitly: who approves, who is paid, and whether the license is perpetual.
- The McConaughey deal works mainly as marketing and validation (equity plus customer use) rather than a revenue line.

### Gaps
- No public fee levels, revenue-share percentages, minimum guarantees or exclusivity terms for any Iconic deal. No disclosed number of approved projects or revenue. Catalog size in late 2026 is unknown.

## 4. ElevenLabs company context (ARR, valuation, funding, 2026) and the marketplace's importance

### Takeaway
As of late 2026, ElevenLabs reports about $600M ARR (Sept 2026, CEO statement), with one unverified report of ~$700M. It raised a $500M Series D at an $11B valuation (Feb 2026), held a secondary/tender at a $22B valuation (Sept–Oct 2026), and is reportedly targeting $33B in a Q1 2027 round. The Voice Library is a small cost line but a strategic supply and moat asset.

### Cited Findings
- Feb 2026: $500M Series D at an $11B valuation (sources differ on lead; one names Sequoia). — [AI Magazine](https://aimagazine.com/news/elevenlabs-voice-agents-us-600m-arr-and-us-11bn-valuation); [Wikipedia: ElevenLabs](https://en.wikipedia.org/wiki/ElevenLabs)
- Sept 2026: the CEO said "We are now $600 million in ARR." — [AI Magazine](https://aimagazine.com/news/elevenlabs-voice-agents-us-600m-arr-and-us-11bn-valuation); [okara.ai](https://okara.ai/blog/how-elevenlabs-grew)
- Sept/Oct 2026: an employee/investor tender at a $22B valuation. Reported size conflicts: $300M ([PYMNTS](https://www.pymnts.com/news/artificial-intelligence/2026/elevenlabs-joins-ranks-of-worlds-most-valuable-ai-firms/)) vs. $100M (per a search summary of [valueaddvc.com](https://valueaddvc.com/blog/elevenlabs-ipo-status-2026-no-s1-22b-valuation)).
- A ~$700M ARR figure comes from a single aggregator and is unverified. — [getlatka.com](https://getlatka.com/companies/elevenlabs.io)
- Reported (Bloomberg-sourced, unnamed sources): preliminary talks to raise at a $33B valuation, with the process planned for Q1 2027. — [PYMNTS](https://www.pymnts.com/news/investment-tracker/2026/elevenlabs-targets-33-billion-valuation-in-early-2027-funding-round/); [briefs.co](https://www.briefs.co/news/elevenlabs-targets-33-billion-valuation-as-it-lines-up-next/)
- Earlier context: the Stripe case study described ElevenLabs as a "$3 billion AI audio leader" (Jan 2025 Series C era). — [Stripe customer story](https://stripe.com/customers/elevenlabs)
- Earlier funding: the Voice Library for VO artists was released alongside an $80M round (Jan 2024). — [Synthedia](https://synthedia.substack.com/p/elevenlabs-closes-80m-in-new-funding)

### Inferences
- Creator payouts at a ~$40–45M/yr run-rate against $600M ARR suggest the marketplace is about 7% of revenue paid back to suppliers. Its value lies in catalog breadth (10k+ voices, 32 languages), lock-in and the "ethical AI" narrative used with enterprises and regulators. Growth is now driven more by enterprise voice agents than by the library itself. This is an inference; ElevenLabs does not break this out.
- The voice library launched in early 2024, when ElevenLabs was at its ~$1B valuation. The marketplace was built early, once core TTS quality was solved, not as the founding product.

### Gaps
- No official breakdown of revenue from Voice Library voices versus default voices, no Iconic Marketplace revenue, and no audited financials.

## 5. Lessons and problems: abuse, actor complaints, low payouts, misuse, ElevenLabs' responses

### Takeaway
ElevenLabs' trust-and-safety history is a cautionary roadmap. In Jan 2023 there was 4chan abuse, which led ElevenLabs to restrict cloning to paid accounts. The Jan 2024 Biden robocall was attributed to ElevenLabs tools, and the account was banned. 404 Media and NPR showed the "no-go voices" list could be bypassed (2024), and Consumer Reports criticised weak consent barriers (2025). Voice actors sued over unauthorised clones (Vacker v. ElevenLabs, settled confidentially in 2025), and a 2026 Illinois BIPA complaint alleges biometric misuse. On the marketplace itself, the main complaint is low, skewed earnings.

### Cited Findings
- Jan 2023: ElevenLabs acknowledged "an increasing number of voice cloning misuse cases." It promised safeguards: limiting cloning to paid accounts, banning repeat violators, and an AI-speech detection tool. — [TechCrunch](https://techcrunch.com/?p=2558300); [TechCrunch](https://techcrunch.com/?p=2586202)
- 29 Jan 2023: 4chan /pol/ threads walked users through cloning Biden, Trump, Emma Watson, Joe Rogan and others. ElevenLabs responded the next day by blocking free users from custom voices. This comes from a single secondhand meme-history source. — [meme.com](https://meme.com/memes/ai-joe-biden-voice-clips)
- Jan 2024: Pindrop and UC Berkeley's Hany Farid attributed the New Hampshire Biden robocall to ElevenLabs tools, with Pindrop putting the likelihood above 99%. ElevenLabs reportedly banned the responsible account. A political consultant faced criminal charges and FCC fines. — [Berkeley iSchool](https://www.ischool.berkeley.edu/news/2024/wired-hany-farid-says-biden-robocall-likely-be-made-elevenlabs); [Engadget](https://www.engadget.com/elevenlabs-reportedly-banned-the-account-that-deepfaked-bidens-voice-with-its-ai-tools-083355975.html)
- 2024: 404 Media found a bypass to ElevenLabs' block on cloning Biden's voice. — [404 Media](https://www.404media.co/elevenlabs-block-on-cloning-bidens-voice-easily-bypassed/)
- May 2024: in an NPR-reported test, ElevenLabs blocked clones of US and UK politicians but generated voices of continental European politicians. — [NPR](https://www.npr.org/2024/05/30/nx-s1-4986088/deepfake-audio-elections-politics-ai)
- Mar 2025: Consumer Reports said several voice-cloning services, ElevenLabs among them, "erected no meaningful barriers to cloning someone's voice without their consent." — [Consumer Reports AI Voice Cloning Report](https://innovation.consumerreports.org/AI-Voice-Cloning-Report-.pdf); [biometricupdate.com](https://www.biometricupdate.com/202503/hi-mom-its-me-voice-cloning-services-demand-stronger-voice-deepfake-detection)
- Aug 2024: voice actors Karissa Vacker and Mark Boyett sued in Delaware federal court, alleging ElevenLabs used their audiobook narrations to build stock voices that mimic them. — [Bloomberg Law](https://news.bloomberglaw.com/ip-law/actors-say-ai-voice-over-generator-elevenlabs-cloned-likenesses); [Law360](https://law360.com/cases/66d09d62e010cd09bb6de75a); [Complaint (CourtListener)](https://storage.courtlistener.com/recap/gov.uscourts.ded.86708/gov.uscourts.ded.86708.1.0.pdf)
- Aug 2025: settlement announced, described as among the first settlements in AI copyright litigation, on confidential terms. A joint stipulation of dismissal followed in Nov 2025. — [ChatGPT Is Eating the World (Aug 2025)](https://chatgptiseatingtheworld.com/2025/08/23/parties-in-vacker-v-eleven-labs-tell-judge-theyve-reached-a-settlement-1st-in-the-ai-copyright-litigation/embed/); [ChatGPT Is Eating the World (Nov 2025)](https://chatgptiseatingtheworld.com/2025/11/08/vacker-v-elevens-labs-is-officially-settled-and-closed/)
- 2026: an Illinois BIPA class complaint (Loevy & Loevy) alleges ElevenLabs took voices of journalists, narrators and voice workers and transmitted voice models and their "encoded biometric characteristics" to affiliates, vendors and Enterprise sub-accounts. Status unknown. — [Loevy BIPA complaint PDF](https://www.loevy.com/wp-content/uploads/2026/05/Eleven-Labs-BIPA-Complaint.pdf); [texttolab.com](https://texttolab.com/blog/elevenlabs-news)
- Low and skewed payouts: most creators reportedly earn under $100 a month, while a few earn $10k+ a month. — [jordanhongtai.com](https://www.jordanhongtai.com/guides/elevenlabs-voice-library-income); [Stripe](https://stripe.com/customers/elevenlabs)
- Journalist critique: TechCrunch argued the company had not addressed the existential threat its technology poses to voice actors. — [TechCrunch](https://techcrunch.com/?p=2558300)

### Inferences
- The controls ElevenLabs added after incidents (paid-only cloning, voice captcha, no-go list of public figures, account bans, AI-speech classifier) are what a faces marketplace needs from day one. Its 2023–2024 incidents happened because they were missing at launch.
- Lawsuits came from (a) default or stock voices allegedly derived from real people without consent, and (b) biometric-privacy statutes. A faces marketplace faces stronger biometric risk, since face geometry is explicitly covered by BIPA, plus right-of-publicity law and laws such as Tennessee's ELVIS Act ([themusic.tech](https://themusic.tech/news/ai-singing-voices-law-consent-2026)). Geo-exclusions like Illinois and explicit biometric consent flows are likely necessary.
- Low median earnings are a reputational risk. Publishing aggregate payout milestones ("$22M paid") is how ElevenLabs countered it, and the faces marketplace could use the same tactic.

### Gaps
- I could not access Reddit or voice-actor forum threads directly. Search surfaced no first-hand complaints about Voice Library payouts, so community sentiment remains unverified. Terms of the Vacker settlement and the BIPA case number and status are unknown.

## 6. Other likeness/voice marketplaces worth learning from

### Takeaway
The music-voice market converged on roughly **50/50 revenue splits plus artist approval rights** for commercial releases. Grimes/Elf.Tech takes 50% of master royalties, Voice-Swap pays artists 50% of revenue from their model, and Kits.ai lets each artist set their own split. All of them pair usage fees (credits or conversions) with downstream royalties and termination rights for objectionable content. This contrasts with ElevenLabs' fixed low per-character rate for the long tail.

### Cited Findings
**Grimes / Elf.Tech (May 2023 onward)**
- Grimes launched Elf.Tech, letting anyone generate her voice. In exchange for 50% of master-recording royalties, creators can list "GrimesAI" as main or featured artist. — [Consequence](https://consequence.net/2023/05/grimes-ai-generated-song-voice/); [Engadget](https://www.engadget.com/grimes-invites-ai-artists-to-use-her-voice-promising-50-percent-royalty-split-165659578.html); [Hypebeast](https://hypebeast.com/2023/5/grimes-ai-software-elf-tech-voice-music)
- Distribution runs through TuneCore. Tracks go to streaming services at a 50/50 split once Grimes approves the collaboration, and Elf.Tech collects and pays royalties. — [Forbes, Jun 2023](https://www.forbes.com/sites/antoniopequenoiv/2023/06/12/grimes-helps-artists-distribute-songs-using-her-ai-voice--if-they-pay-royalties-heres-how-it-works/); [MusicTech](https://musictech.com/news/music/grimes-tunecore-partnership-ai-song-distribution/)
- The catch: Grimes reserves the right to take down "toxic" uses (approval and termination). — [BUST](https://bust.com/grimes-elf-tech/)

**Voice-Swap (UK)**
- Artists reportedly receive 50% of revenue generated by their voice model. Royalties are paid per use (conversion/inference), and a fixed-fee licensing option also exists. Models are contract-backed with defined usage controls. — [DJ Mag](https://djmag.com/news/free-voice-swap-vst-plugin-will-pay-artists-use-of-ai-vocal-modelling); [MusicRadar](https://www.musicradar.com/news/voice-swap-ai-platform-vocal-clone); [Website Planet interview](https://websiteplanet.com/blog/voice-swap-interview)
- The company paid its first royalty cycle for voice inference, separate from any streaming royalties on released works (single Substack source). — [formsandshapes Substack](https://formsandshapes.substack.com/p/legacy-and-the-ai-proposition)
- Commercial release requires contacting the artist's representatives via the platform. Planned watermarking traces vocal usage. — [Voice-Swap blog](https://www.voice-swap.ai/blog/culture-driven-technology-applied)
- [Dated: Sept 2026] Voice-Swap joined DDEX to contribute to consent and authorisation metadata standards. — [Digital Music News, 24 Sep 2026](https://www.digitalmusicnews.com/2026/09/24/ddex-voice-swap/)

**Kits.ai**
- Artist voice models are licensed directly from artists. For commercial release the artist must approve, and the user is bound by the royalty split listed on that artist's voice page, so each artist sets their own split. — [Kits.ai artist voice FAQ](https://kits.ai/blog/voice-artist-library-faq); [Kits artist model license PDF](https://app.kits.ai/static/legal/artist-model-license.pdf)
- After beta, artist voices require platform credits, so artists are paid for model usage as well as for derivative works. — [Kits.ai beta blog](https://www.kits.ai/blog/kits-ai-beta-now-live)
- The license includes a hate-speech termination clause letting the artist terminate licenses for objectionable derivatives. — [Kits artist model license PDF](https://app.kits.ai/static/legal/artist-model-license.pdf); [Kits.ai ethics](https://kits.ai/ethics)
- Kits pairs a licensed-artist library with a separate "royalty-free" library of voices. Investors include Steve Aoki and Wyclef Jean, and it hit 1M voice transformations early on. — [Music Business Worldwide](https://www.musicbusinessworldwide.com/ai-voice-platform-kits-ai-backed-by-steve-aoki-lionel-richie-and-wyclef-jean-hits-1m-voice-transformations/)

**Other**
- Vocalist AI launched a vocal-cloning platform that pays royalties to voice models (listed for completeness; not researched further). — [Music Business Worldwide](https://musicbusinessworldwide.com/vocalist-ai-unveils-vocal-cloning-platform-that-pays-royalties-to-voice-models)

### Inferences
- There are two pricing archetypes. (1) **Platform-set micro-rate** (ElevenLabs Voice Library: ~$0.03–$0.20 per 1k characters, no per-use approval) scales to thousands of suppliers but yields low median income. (2) **Creator-set share plus approval** (Grimes, Voice-Swap, Kits, ElevenLabs Iconic: ~50% or a negotiated split, per-project approval) suits fewer, more valuable likenesses. A faces marketplace likely needs both, mirroring ElevenLabs' Voice Library and Iconic split.
- Common protective terms to copy: owner approval for commercial or public release, termination for hate or toxic content, watermarking or provenance metadata (DDEX-style consent metadata), and notice periods that protect buyers.

### Gaps
- I found no audited payout totals for Elf.Tech, Voice-Swap or Kits.ai, and no evidence on how much Grimes has actually earned. Current (2026) terms for Kits.ai and Voice-Swap could not be verified on their live sites.
