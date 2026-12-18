# 118 · English localisation

Issue #118 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Every player-facing string exists in English (en-GB) — client UI, skin packs, server-generated texts (OG previews, push, emails, rejects) — with no fallback to Ukrainian in an English session, numbers and plurals by locale, and a language switch that persists per device and per account.

## Context
- Spec §12 «Мови» (Р4-К5: Ukrainian and English in MVP; company names translated by meaning, cities transliterated; i18n keys from day one), D129 (language from the system; anything but Ukrainian → English), D172 (no declension of nicks; ICU plurals; numbers by locale «1,450», «1.49×» in EN; short cell name ≤14 per locale; banners ≤40, hints ≤60, nick ≤16), D216 (EN = en-GB; «utilities» → «infrastructure»).
- docs/product/texts-v1.md (EN columns for every section: glossary, ledger, onboarding, roles, quick phrases, toasts, tempos, rejects, skin data §5, placeholders §6, a11y template §7, titles §8, analytics names §10), neutral-skin.md (EN of the second skin), missing-screens D20 (EN variants of screens with the longest strings).
- Code: `packages/client/src/i18n/` (`uk.ts` 320 lines, `en.ts` 172 lines — EN partly missing; a missing EN string falls back to UK today; `texts-v1.test.ts` compares shared keys with the doc; `detectLocale`), skin packs (#84 `ua`, #117 `island`), server texts in #99 (OG), #109 (OTP email), #120 (push).

## Decisions
1. **Completeness gate** (прийнято за дорученням Pasha): a test fails when any `MessageKey` lacks an EN string (`en` becomes `Record<MessageKey, string>`, no `Partial`), and the runtime UK fallback stays only as a safety net that logs to Sentry (#74) in production. Skin packs already require every listed locale (#77, `draft: false`).
2. **Source of EN text**: texts-v1.md EN columns and neutral-skin.md are the source; the existing `texts-v1.test.ts` doc-sync extends to every section that has key rows. A string with no EN in the docs gets EN written into texts-v1.md first (en-GB spelling) and named in the PR — never invented only in code.
3. **Skin names** (Р4-К5): the `ua` pack's EN company names by meaning and regions/cities transliterated (KMU 2010 system) come from texts-v1 §5 EN columns; a test checks transliteration of the city/region names against a small transliteration function on the UK names (catches typos), with an allowlist for established exonyms (Kyiv, Odesa, Kharkiv…).
4. **Formatting**: `Intl` with `en-GB` for EN (numbers «1,450», decimal «1.49×»), `uk` for UK; ICU plurals for every count string; dates by locale (`{date}` in `onb.age.blocked` and elsewhere); no string concatenation for sentences (lint/test grep for `t(...) + ` patterns in `src/screens` and `src/match`).
5. **Language setting**: Settings → Мова «Українська / English» (exists from #93); stored on the device (`rl.lang`) and on the account `users.locale` (migration, set at sign-in from the client, updated on change) so server-side texts (push #120, OTP email #109, OG preview #99 uses the inviter's locale for the title and the browser's `Accept-Language` for the page) pick it. `<html lang>` follows the locale; nicks carry no `lang` (UX v2 §7.2).
6. **Length checks** (D172, D20): a test asserts limits for both locales — banner keys ≤40 characters, hint keys ≤60, short cell names ≤14 — and Playwright EN screenshots at 360×640 (scale 1.0 and 2.0) for the screens with the longest EN strings (onboarding, «Грати» sheet, buy, auction, trade, debt, results, Settings, Profile) check no clipping or horizontal scroll (#107 helpers).
7. **Default skin by language** is #117 decision 5.

## Acceptance criteria
- [ ] `en` has every `MessageKey`; typecheck enforces it; no `Partial` catalogue.
- [ ] Doc-sync tests: every keyed row of texts-v1 matches `uk.ts`/`en.ts`; both skin packs' EN fields match their docs.
- [ ] Length tests for banners, hints, short cell names in UK and EN.
- [ ] Number, plural and date formatting tests for UK and EN (examples of UX v2 §2 «Текст»).
- [ ] Language switch persists on reload and across devices for an account; `<html lang>` updates; server texts use `users.locale` (unit tests on the OTP email and push payload builders).
- [ ] EN e2e: a full solo match in English with no UK text visible (Playwright scans the DOM for Cyrillic outside nicks and skin names of the `ua` pack's UK fields).
- [ ] EN screenshots at 360×640 and 200% without clipping.

## Must not change
- Engine; UK copy (only additions to texts-v1 EN columns); i18n key names used by stage A–C code.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/skins test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- EN strings are often longer: the 200% EN pass may need layout fixes in #103–#107 components; fix there, referencing this issue.
- en-GB vs en-US spelling slips: a small spelling test for common pairs (colour/color, favourite/favorite) on EN strings.

## Depends on
#93; texts-v1 EN columns. Server-side parts follow #99, #109, #120 as they land.

## Implementation notes (server, прийнято за дорученням Pasha)
- `users.locale` (migration 0024): `'uk' | 'en' | null`; null = the client never set it, server texts use Ukrainian (D129 default for this audience). Better Auth field, server-written only.
- `GET /api/profile/locale` → `{ locale }`; `PUT { locale: 'uk' | 'en' }` sets it. The client calls PUT at sign-in and on Settings → Мова.
- Guest merge: the account keeps its language; an unset one takes the guest's.
- Push payloads stay text-free (`{ kind, nick, url }`, #120): the service worker renders the text in the app language on the device. Email texts arrive with the real sender (#209); `localeOf(user)` in `profile.ts` is the reader for both.
