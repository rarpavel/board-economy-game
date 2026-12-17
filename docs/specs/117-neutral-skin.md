# 117 · Neutral skin «Острів Rollisle»: data, art, 5 visual differences

Issue #117 (stage D). Spec status: agent-ready for data and code; final art is Pasha + AI (see «Needs Pasha»), 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes: numbers and effects live in the engine (D26); the skin gives names and texts only.

## Goal
A second complete skin pack «Острів Rollisle» (UK + EN texts, a11y, characters, currency «мушлі», titles, stage names) that validates in CI and is visibly different from the Ukrainian skin in five places (shore, water, ground, centre, ornament), selectable as the host's board.

## Context
- docs/product/neutral-skin.md (world, 32 cells, groups A–F, corners/taxes/events, deck «Записки» 14 + 6 by card id, currency and characters, checks §7) and its «Зміни v1.1» (stages «Оновлення / Розквіт / Перлина острова» with a star; term keys {term.fair} «Лісопилка», {term.toloka} «Сусіди з молотками», {term.market} «Торги на молу», {term.jail} «Штиль»; numbers in card texts as engine placeholders; Glassblowers; Harbour Pilot; shell icon not a scallop and not yellow-red; cards #1, #14, #13 rewritten; EN = en-GB).
- texts-v1 §6.3 (neutral skin rows that replace UK-skin rows), §7 (one a11y cell template; skin gives `cell.N` and optional `cell.N.a11y`), §8.1 (collection titles C01–C06 do not depend on the skin, D182), §9.1 (string ownership).
- Spec §15 (skins, words never used), §14 (no «Monopoly» in marketing), D95 (name check), D170 (owner = colour + flag shape + pattern), D172 (accent contrast 3:1), D182, D198 (manifest fields titles, stageNames, currency, toastLine), D203, D204, D216.
- Design: B02 «Поле нейтрального скіна» (volcano centre, own group colours), design audit Z19 (five differences: shore, water, ground, centre, ornament), A01–A04 art bible, missing-screens D19 (game states on the neutral skin).
- Specs: #77 (manifest schema, build, atlases, signing, budget, publish), #84 (pack generated from docs by `import-texts.ts`, `artDraft`, `nameCheck`, client resolves skin keys from the pack), #79 (diorama render slice), #68 (room setting «Скін поля»).

## Decisions
1. **Pack** (прийнято за дорученням Pasha): `packages/skins/packs/island/1.0.0/`, skin id `island`, display name from the pack («Острів Rollisle» / "Rollisle Island"). Texts are generated: `import-texts.ts` gains a source adapter for neutral-skin.md (§2–§6) + texts-v1 §6.3; a test fails when the manifest and the docs differ (same rule as #84). `draft: false`, `artDraft: true` until the art issue delivers; every name gets `nameCheck: pending` (lawyer list, #123).
2. **Content fixes before import**: the D216 rewrites (cards #1, #13, #14 texts, Harbour Pilot, Glassblowers) must already be in neutral-skin.md; if any is missing the PR writes it there first (UK + EN), keeping effects unchanged, and names it.
3. **Forbidden words test** (neutral-skin §7, spec §15): a test scans every UK/EN string of both packs for the §7 list (Monopoly, -opoly, Go, Jail, Just Visiting, Free Parking, Chance, Community Chest, Income Tax, Luxury Tax, Railroad, Electric Company, Water Works, Boardwalk, Park Place, house/hotel and their literal Ukrainian translations, as a word list in the test) and fails on a hit.
4. **Visual identity** (Z19) as manifest data: `palette` (group accents A–F from B02, passing 3:1 against the board ground and not in the classic colour sequence — checked by the #108 colour script), `environment` asset ids for shore, water, ground, centre (volcano) and ornament; the renderer (#79) already takes these per skin. Placeholder art = the vector art pipeline of design v1 (`/mnt/project-files/design-v1/`, board.py, art.py) recoloured to B02 so the five differences are visible before final art.
5. **Default skin by language** (прийнято за дорученням Pasha): a new player's room skin defaults to `ua` for the Ukrainian locale and `island` for English (#118); the host can pick either (both free); Скіни → Поле shows both (#116).
6. **Visual difference check**: a Playwright test renders the same board state with both skins at 360×640 and 1440×900 and asserts pixel difference in the five regions (masks from B02 geometry) above a threshold; screenshots are attached to the PR as D19 evidence.

## Acceptance criteria
- [ ] `packages/skins` validation passes for `island/1.0.0` (schema, 32 cells, 6 groups, 4 infrastructures, 4 corners, 20 card ids, 6 roles, core compatibility test in server).
- [ ] Docs ↔ manifest import test passes in UK and EN; every text field non-empty; `{term.*}` and engine placeholders resolve (no literal 25%, ×2 etc. in card texts).
- [ ] Forbidden words test passes for both skins.
- [ ] a11y: texts-v1 §7 examples for the neutral skin («14. Склодувня, група Ремісничий квартал, вільно», "14. Glassblowers, Craft Quarter set, unowned", cells 2, 16) produced by `cellA11yLabel` with this pack.
- [ ] Palette passes the colour script (3:1, CVD) and owner flags stay distinguishable.
- [ ] First-frame budget of #77 holds for `island` (≤5 MB with the client).
- [ ] Visual difference test passes for the five regions; host can choose the skin in the waiting room; a match plays end to end on it (e2e).

## Must not change
- Engine and its numbers; the `ua` pack; manifest schema except optional fields already planned (#77/#84).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/skins test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Needs Pasha (type:human, new issue «Art: neutral skin «Острів Rollisle»»)
Final raster art for the neutral skin — buildings of 6 groups × 3 stages, 4 infrastructures, corners, «Записки» card art, 6 characters, the five environment pieces (shore, water, ground, volcano centre, ornament) — with Pasha + AI by the art-tools.md pipeline and the A04 art bible. When it lands, `artDraft` turns false. Names go to the lawyer with the UA skin (#123).

## Risks
- Two packs double the art budget per release, not per first frame (only the room's skin loads).

## Depends on
#84, #77, #79.
