# 77 · Skins: manifest JSON + Zod schema, CI validation, size budget, publish to R2

Issue #77 (stage B). Spec status: agent-ready, 17.12.2026; the publish step needs Pasha's Cloudflare account (#72). **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
A skin is a versioned pack (JSON manifest + assets) in `packages/skins`, validated in CI against the core ruleset and a size budget, and published to R2/CDN under an immutable versioned path. Stage B needs it for the art slice (#78, #79); the full Ukrainian skin data is #84 (stage C), the neutral skin #117 (stage D).

## Context
- engine-draft §8 (normative manifest shape: `SkinManifest` with cells, stageNames, locales, terms, groups, corners, cards, roles, currency?, integrity, legal; «CI має перевіряти: усі 32 клітинки й 20 карток мають тексти; ключі cards збігаються з deck ядра; немає зайвих ключів»).
- Spec §15 (D26 skin = texts and assets by id; D95 manifest fields: short name ≤14 (D161), locales, group icon, a11y text, name check status; D198 titles/stageNames; D203 UI strings use `{term.*}` keys; D204 third-stage star; version fixed at match start), D92 (manifest SHA-256 and signature), D247 (`terms` map, card options and badge), texts-v1 «Ключі» (skin owns `term.*`, `cell.*`, `group.*`, `card.*`, `role.*`, `stage.*`).
- Architecture: `skins` imports nothing; `server` and `client` import `skins` (docs/architecture.md).
- Today `packages/skins` exports only `PACKAGE_NAME`. Core deck ids and cell layout come from `@rollisle/engine` `createRulesetConfig`.
- Art: 44 vector building SVGs of design v1 (`/mnt/project-files/design-v1/art/buildings/`) can serve as placeholders; the final slice art is #78 (Pasha + AI; art-tools recommendation: compare a Blender render and an image generator on one group in stage B).

## Decisions
1. **Layout** (прийнято за дорученням Pasha): `packages/skins/packs/<skinId>/<version>/manifest.json` + `assets/`. Zod schema `SkinManifest` in `packages/skins/src/manifest.ts`, mirroring engine-draft §8 one to one, plus `firstFrame: string[]` (asset ids needed for the first frame) and `draft: boolean`.
2. **Cross-check with the core** (прийнято за дорученням Pasha): `skins` cannot import `engine`, so the core cross-check (32 cells, 6 groups, 4 infrastructures, 4 corners, the 20 card ids, roles, `coreRuleset` major = `ENGINE_VERSION` major from #62) lives in a test in `packages/server/src/skins-compat.test.ts` (server may import both); the schema and asset checks live in `packages/skins`.
3. **Draft packs**: `draft: true` (stage B slice) may use a text equal to its own key (e.g. `"cell.7"`) and placeholder assets; a pack with `draft: false` must have every text in every listed locale. The client refuses a draft pack in production builds.
4. **Assets** (прийнято за дорученням Pasha): raster art as WebP with alpha (lossy q≈85) at 2× of its largest on-screen size (DPR cap 2, #79), UI icons as SVG; buildings and states packed into texture atlases (PixiJS spritesheet JSON) by a build script with `sharp`; the build writes `dist/<skinId>/<version>/` with hashed file names. Source art (PSD, Blender files, prompts) stays out of the repo; the pack holds exported files only, and `legal.sources` records origin per asset (human edit log for AI art, art-tools note).
5. **Budget**: the sum of compressed transfer sizes of `firstFrame` assets (after the build) ≤ 5 MB, together with the client's own JS/CSS/fonts measured by #79; CI fails above it. A per-asset soft limit of 512 KB warns.
6. **Integrity** (D92): the build computes SHA-256 of every output file into the manifest and of the manifest itself, then signs the manifest hash with Ed25519 (`SKIN_SIGNING_KEY` GitHub secret, public key in `packages/skins/src/public-key.ts`). The client and server verify before use. PR CI signs with a throwaway key.
7. **Publish**: `.github/workflows/skins-publish.yml` after merge (same trigger pattern as #72) uploads `dist/<skinId>/<version>/` to R2 bucket `rollisle-skins` with `Cache-Control: public, max-age=31536000, immutable`; it refuses to overwrite a path that already exists (a change needs a new version). The CDN base URL is config, not code.

## Acceptance criteria
- [ ] `SkinManifest` Zod schema with tests: valid pack passes; missing cell, extra key (strict objects), short name of 15 chars, unknown locale key, bad colour, missing asset id each fail with a readable path.
- [ ] `skins-compat.test.ts`: the pack's cells, groups, corners, roles and card ids match the core exactly; `coreRuleset` major matches.
- [ ] Asset check: every asset id referenced exists in `assets/`; no unreferenced file; WebP/SVG only.
- [ ] Build script `pnpm --filter @rollisle/skins build` makes atlases and `dist/`, writes hashes and the signature; a test verifies the signature with the public key and that changing one byte breaks it.
- [ ] Budget check fails a fixture pack whose first frame is 5 MB + 1 byte.
- [ ] A stage B pack `packs/ua/0.1.0/` (`draft: true`): names from spec §15 (groups A–F companies, corners, taxes, infrastructure), placeholder assets from the design v1 SVG buildings; the slice group's final art replaces its placeholders when #78 delivers.
- [ ] `skins-publish.yml` with a `DRY_RUN` used in the PR's CI.

## Must not change
- Engine rules and balance (a skin carries no numbers, engine-draft §8 «балансу немає»).
- Client UI copy (UX strings stay in texts-v1/i18n; the skin gives only `term.*`, `cell.*`, `group.*`, `card.*`, `role.*`, `stage.*`).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/skins test && pnpm --filter @rollisle/skins build
pnpm --filter @rollisle/server test -- skins-compat
DRY_RUN=1 bash scripts/publish-skins.sh
```

## Risks
- New dependency `sharp` (native binary) for the build only (devDependency); extra care.
- Name checks (D95 `nameCheck`): stage B values may be `{ source: 'pending', … }` in a draft pack; a release pack needs them filled (lawyer before release, §15).

## Depends on
#72 for the live publish; #62 for `ENGINE_VERSION`.
