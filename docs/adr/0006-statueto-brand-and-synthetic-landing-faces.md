# ADR-0006: Product name is Statueto; the landing page uses labeled fictional portraits

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** interface, demo and evidence

## Context
The product was documented as "Artificial Faces" and is now called **Statueto**. The public landing page (`apps/web`) needs many realistic face portraits. architecture.md rule 5 and I-11 forbid real people's faces in the repo and scraped faces, and I-9 requires AI output to be labeled.

## Decision
1. The product name is **Statueto** in README, soul.md, architecture.md and the web app. The repo folder name, the `$id` URL in `contracts/identity-package.v1.schema.json` and git history are unchanged (a schema change needs every owner's review and no behavior depends on the name).
2. The landing page shows only fictional, AI-generated portraits from the HelixCipher Synthetic Faces Dataset (https://huggingface.co/datasets/HelixCipher/Synthetic-Faces-Dataset), licensed CC BY 4.0. 35 images were chosen (frontal, verified, studio background, neutral or smiling), resized to 400 px and stored in `apps/web/public/faces/`. Each entry in `apps/web/src/content/faces.ts` records its source image id.
3. The page states that portraits are AI-generated and fictional, and credits the dataset and license in the footer.

## Options considered
- **Real stock portraits:** breaks rule 5 and I-11, and needs a rules change plus legal review.
- **Placeholders:** compliant but does not show the product.
- **Synthetic dataset (chosen):** compliant, realistic, license allows reuse with attribution.

## Consequences
- Easier: a realistic landing page with no real person's likeness in the repo.
- Harder: attribution must stay in the footer; faces must never be presented as real creators.
- Revisit when: real creators are onboarded and consent to marketing use, or the dataset license changes.

## Action items
1. [ ] Replace the `$id` host in the contract schema when its owners next review it.
