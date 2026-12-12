# ADR-0013 · Campaign agreements and shared reviews

Creators opt in to publishing a reduced fictional front portrait. The rest of the private scan stays local. The catalog separates owned listings from sample cards. A listing pins a portrait digest, fee in euro cents, placement and territory. Pausing permanently disables that version. Publishing again requires new requests.

A workspace owner requests one approved scene and media scope. Agreement v1 lasts 30 days from creator acceptance. Acceptance permits private drafting only. The assigned reviewer submits an immutable labeled file and the creator approves or rejects its SHA-256 digest. The JSON record is a snapshot for the parties, not an export license. Payment, commercial export, legal review and staff adjudication are outside this workflow.

The web role uses private PostgreSQL schemas through the server. Account membership is resolved from the verified session on each access. Row locks serialize decisions. Recheck permissions before saving a provider response. A report preserves the disputed file and blocks the brand for the entire campaign. Revocation cannot recall copies already viewed or stop a request already at the provider. The receipt and dispute reason remain accessible to both parties.

For the local demo, ffmpeg with drawtext and libx264 makes a visibly simulated still or zoom clip. GENERATION_PROVIDER=fal and a server-only FAL_KEY enable FLUX Kontext and Kling 2.1 using the approved public reference and constrained scene prompt. A missing key disables this provider. Existing agreements do not switch providers. Live requests incur provider charges and require provider retention review before production. No personal scans in the fictional demo.

This first implementation stores small labeled previews in the private database and runs generation within a server action. Move media to encrypted object storage and processing to durable jobs before high-volume deployment. Expired processing leases can be retried after six minutes.
