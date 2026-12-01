# LeafLink

**Every leaf has a story. Now it has a record.**

![LeafLink brand and farmer-first traceability](public/brand/readme-hero.png)

LeafLink is a farmer-first tea traceability and recordkeeping MVP for North Bengal. Growers can keep plot-level spray records and share a public Leaf Passport for a tea lot. Buyers can browse available demo lots and send enquiries.

Project lead and maintainer: **Rounak Chakraborty**.

The original transparent logo is preserved at `assets/brand/leaflink-logo-source.png` and served from `public/brand/`. Brand colors: ink `#0B2530`, leaf green `#23735B`, warm amber `#E9A957`, and off-white `#F4F7F3`.

## What is included

- Bengali-first mobile grower experience with an English toggle.
- Marketplace, tea lots, plot-linked spray history, buyer enquiries, and QR Leaf Passports.
- Camera and gallery label capture with an optional experimental PaddleOCR.js browser path.
- Server-side `/api/scan-label` route with Gemini then Groq fallback when credentials are configured.
- Deterministic label extraction, identity matching, and farmer review helpers.
- Mocked endpoint, extraction, matching, and UI tests.

## Architecture

- TanStack Start, React, TypeScript, and Vite.
- Nitro Cloudflare Worker build target using the existing Lovable Vite configuration.
- Existing Lovable Cloud / Supabase client, database types, and migrations.
- Product identity matching is separate from regulatory assessment. The current legacy catalogue lacks the source and review metadata required for verified exact identity, so scanner results remain **CHECK NEEDED**.
- Phase 4 catalogue SQL is review-only documentation under `docs/pesticide-data`; it has not been applied. Database changes must go through Lovable's managed migration workflow.

## Local development

Use Node.js and pnpm. The checked-in pnpm lockfile is the reproducible dependency source; `bun.lock` is retained for compatibility and is not the selected install path.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The app uses the existing Supabase project configuration. Copy `.env.example` to a local `.env` only for local development and supply the public Supabase URL and publishable key through your trusted project configuration. Never commit `.env`, `.dev.vars`, or provider credentials.

For server-side scanner use, configure `GEMINI_API_KEY` and/or `GROQ_API_KEY` as Worker secrets. Model variables are optional. See [scanner secret configuration](docs/scanner-secrets.md).

## Checks

```sh
pnpm exec tsc --noEmit
pnpm run lint
pnpm run test
pnpm run build
```

The production build targets Cloudflare Workers. This repository does not deploy automatically as part of these commands.

## Safety and limitations

- OCR and AI output is transcription assistance, not a pesticide approval or safety finding.
- Product identity matches do not establish registration, tea-crop permission, MRL compliance, pre-harvest interval, or safety.
- Unknown, incomplete, conflicting, candidate, or unavailable reference information stays **CHECK NEEDED**.
- No waiting period is inferred from an MRL. Candidate CSV rows are not verified catalogue records.
- Leaf Passports show grower-recorded history; they are not agricultural safety certification, residue testing, or a pesticide-free guarantee.
- Browser PaddleOCR is experimental and has shown unreliable ingredient/strength recognition on genuine labels. Keep provider/manual recovery available; never fabricate a scan result.
- Live Gemini/Groq connectivity depends on trusted server-side credentials and has not been asserted by this README.

## Maintainer

Rounak Chakraborty
