# 84 · Ukrainian skin data: 32 cells, groups, stages, deck texts, characters

Issue #84 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
The «Україна» skin pack carries every text of the skin in UK and EN (cells, groups, corners, taxes, infrastructure, stages, deck, roles and characters, terms, titles) with `draft: false` for texts, so the client and the Plan layer show final names everywhere and no skin string lives in the client catalogue any more.

## Context
- Spec §15 «Скін» and «Перший скін: Україна» (D26, D95, D161, D198, D203, D204, D216, D247), §12 «Мови» (Р4-К5: companies translated by meaning, places transliterated).
- texts-v1 §2 (glossary `term.*`), §5.1–5.6 (money without currency name, 32 cells with full and short names, groups and cities, stages, characters, deck «Чутки»), §6.3, §7 (a11y template), §8 (titles), §9.1 (who owns which key).
- docs/product/event-deck.md v7.1: the UK card text is the «Текст» column verbatim (D246); texts-v1 §5.6 gives title, EN, options and badge.
- engine-draft §8 (manifest shape), docs/specs/77-skin-manifest.md (schema, layout `packages/skins/packs/ua/<version>/`, `draft` flag, cross-check test in server, signing, budget).
- Code today: skin terms (`term.*`, `card.N.*`) still sit in `packages/client/src/i18n/uk.ts`/`en.ts` (client-dev notes: «Скін-терміни поки в каталозі, EN для term.pass немає»).

## Decisions
1. **Version** (прийнято за дорученням Pasha): new pack `packs/ua/1.0.0/`. Texts are complete (`draft: false` for every text field); assets may still be placeholders until the art issues #85–#87 deliver, so the manifest gets a separate flag `artDraft: boolean` (schema change in `packages/skins`; `draft` keeps its #77 meaning for texts). Production builds refuse `draft: true`; `artDraft: true` is allowed until Gate C (#102).
2. **One source per string**: the pack is generated, not hand-typed. A script `packages/skins/scripts/import-texts.ts` reads texts-v1.md §2, §5, §8 and event-deck.md (UK card text) and writes `manifest.json` text fields; a test fails when the manifest and the docs differ. Docs stay the source; a rename (D95 name check) is a docs edit plus re-import.
3. **Client catalogue**: every skin-owned key (texts-v1 §9.1: `term.*`, `cell.*`, `group.*`, `card.*`, `role.*` character lines, `stage.*`, skin titles) moves out of `i18n/uk.ts`/`en.ts`; the client resolves `{term.*}` placeholders from the loaded pack (the i18n `format` gets a skin lookup). UX keys (`ui.*`, `onb.*`, `hint.*`, `qp.*`) stay in the client catalogue.
4. **Name checks** (D95): every company name gets `nameCheck: { source: 'pending', date: null, result: null }`. Filling them is the IP check before release (spec §15, lawyer at step 8); it does not block this issue. A release build (#128) will refuse `pending`.
5. **Currency** (texts-v1 §5.1, D198): `currency: 'none'`; amounts render as a locale number plus the neutral coin icon from the UI kit.

## Acceptance criteria
- [ ] `packs/ua/1.0.0/manifest.json` passes the #77 schema and the server cross-check (32 cells, 6 groups, 4 infrastructures, 4 corners, 20 card ids, 6 roles).
- [ ] Every text field present in `uk` and `en`; every short name ≤14 characters in both locales (D161); a11y texts follow the texts-v1 §7 template.
- [ ] Import test: manifest text = texts-v1 / event-deck for every key (one failing example: change one cell name in the doc → test fails with the key).
- [ ] Card texts: UK text equals event-deck «Текст» verbatim; options, badges and «Not now» for #7 as texts-v1 §5.6.
- [ ] Characters for 6 roles with line UK/EN; `role.traveler.hint` given by the skin (texts-v1 §3 L14 note).
- [ ] Client: no `term.*`, `cell.*`, `group.*`, `card.*` keys left in `i18n/uk.ts`/`en.ts`; `texts-v1.test` updated to look for them in the pack; the Plan layer and toasts show pack names (Playwright: cell 9 reads «Під брамою» in UK, «Gateway Café» in EN).
- [ ] Mixed-language room: each client renders its own locale from the same pack version (D129).

## Must not change
- Engine rules and numbers (the pack has no balance; numbers stay `{rules.*}` placeholders).
- UX copy (`ui.*`) and texts-v1 wording; renames only through the docs.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/skins test && pnpm --filter @rollisle/skins build
pnpm --filter @rollisle/server test -- skins-compat
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- The 18 company names may change after the УКРНОІВІ/ЄДР check (D95): the import script keeps that a docs-only change.
- Markdown tables as a data source are brittle: the importer parses only the listed sections and fails loudly on a shape change.

## Depends on
#77 (manifest, schema, build). Art: #85–#87 replace placeholders later without a text change.
