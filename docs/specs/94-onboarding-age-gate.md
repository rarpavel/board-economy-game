# 94 · Onboarding: first launch, language, age gate 13+

Issue #94 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. Auth and user data: run /security-review.

## Goal
A first launch goes language → month and year of birth → nick → hub (or the room of an invite link). Under 13 the player sees «Гра для 13+» and nothing about them is stored except a «retry after» date on the device. Messenger in-app browsers get «Відкрити в браузері» with a session transfer code. Returning players see «Нагадаємо» after ≥14 days.

## Context
- Spec §12 «Вік» (Р5-К5, D148), §13 (D129 order, D131 in-app browser, D66/D67), §16а (13+ only, no child branch; D191 defaults for 13–17 are #121 in stage D).
- UX v2 §6.1 table (every state, two lists for month and year, not a wheel); missing screens C1–C3, C20, C21; mockups M14 (age), M14b («Гра для 13+»).
- texts-v1 §4.1 (`onb.*` keys), §4.5 «Нагадаємо», §4.8 «Що нового» (empty in MVP), §10 (no analytics before the age step; that part is #100).
- #69 guest identity (Better Auth anonymous + bearer, generated nick `{noun} {4 digits}`, `TokenStore`), #70 rate limits, #93 hub.

## Decisions
1. **No server contact before the age step passes** (D244, прийнято за дорученням Pasha): language and age run fully on the client; the anonymous sign-in of #69 happens only after a 13+ answer. Under 13: no sign-in, no token, no analytics (the anonymous counter is #100). **З1030 (29.12):** signing in to an existing account needs no age answer; it creates nobody (sign-up is off).
2. **Age rule** (D148): allowed when today ≥ the first day of the month after the birth month, 13 years later. Month and year are two native `<select>` lists (years: current year back 100). The answer is not stored; the client keeps only `rl.ageRetryAfter` = now + 24 h when blocked (Р5-К5 «повтор через 24 год»), shown as `{date}` in `onb.age.blocked` in the locale's date format. While the mark is in the future the app opens straight to «Гра для 13+»; no action buttons.
3. **Minor flag for later defaults** (прийнято за дорученням Pasha): for 13–17 the sign-in request carries `minorUntil` = the first day of the month after the 18th birthday month (a month, never the birth date); adults send nothing. Stored on the user as `minor_until date null` (migration, extra care). Stage D #121 reads it for the D191 defaults; until then it is only stored.
4. **Language**: `navigator.languages` → `uk` for `uk*`, `en` otherwise; switch «Українська / English»; stored on the device (`rl.lang`) and later on the account (#109).
5. **Nick** (D31, D173): the nick from the #69 sign-in is pre-filled; «Інший» asks the server for a new generated nick (`POST /api/profile/nick { reroll: true }`); a typed nick (`{ nick }`) is validated on the server: 1–16 characters after trim, letters, digits, space, hyphen, apostrophe; denylist of #69. Rate limit 20 per hour per user (#70 storage). «Вже маєш акаунт? Увійти» is hidden until accounts land (#109).
6. **In-app browser (D131, C3)**: detect messenger webviews by user agent (Instagram, FBAN/FBAV, Telegram, Viber, TikTok, Line; list in one module with tests). Before the language step show «Відкрити в браузері» (opens the same URL with `intent://` on Android, copy-link fallback on iOS) and «Продовжити тут». If the player already has a session here and wants it elsewhere: «Перенести сесію» shows a 6-character code (`ROOM_CODE_ALPHABET`), valid 10 min, single use (`POST /api/session/transfer` → code; `POST /api/session/claim { code }` → bearer token for the same user; old device token revoked). 5 claim attempts per IP per 10 min. Client placement (прийнято за дорученням Pasha, part 2): the code is requested in Settings (only when the device has a guest); the new browser enters it via «Маю код переносу» on the age step, in place of the age answer, so the claim is the one request allowed before an age answer on that device (exception to decision 1: the code exists only for a session that passed the age step, and nothing but the code is sent). A device whose session moved away clears its token and onboarding mark and starts over, age included.
7. **Invite links** (D129): `?room=CODE` or `/r/CODE` runs language → age → nick → the room, without the «3 відмінності» fork (fork and first-game offer are #95). The invitee flow details and OG preview are #99.
8. **«Нагадаємо» (D67, C20)**: on app open, if the last finished match is ≥14 days ago (`rl.lastMatchAt` on the device, written by the results screen), show the 3 cards of texts-v1 §4.5 before the hub with «Далі» / «Пропустити». **«Що нового» (C21)**: one hub card driven by a list in the client (`whatsNew: { version, items }[]`), shown once per version; the MVP list is empty, so it never shows (texts-v1 §4.8).
9. **Under-13 in a room (D148)**: if an invitee is blocked, the client sends nothing; the host simply never sees them join. The «Гравець не може приєднатися» notice of UX v2 §6.2 therefore cannot be triggered without a signal; it ships with #99, where an invite id exists (anonymous `POST /api/invites/{id}/blocked`, no body, no device id).

## Acceptance criteria
- [ ] Unit: age rule table (born this month 13 years ago → blocked; previous month → allowed; Feb/leap years; December→January boundary).
- [ ] Under 13: no request to the server from the moment of app open (Playwright route interception counts 0 API calls), no token in storage, only `rl.ageRetryAfter`; reload within 24 h opens «Гра для 13+»; after 24 h the flow starts again.
- [ ] 13+: sign-in happens after the age step; 13–17 stores `minor_until` (DB test), 18+ stores null.
- [ ] Nick: reroll and custom nick endpoints with validation and rate limit tests; ≤16 characters; denylist.
- [ ] Session transfer: code single use, 10 min TTL, 5 attempts per 10 min, old token revoked (server tests); webview detection tests for the listed agents.
- [ ] Keyboard and screen reader: both lists and buttons reachable and labelled (UX v2 §6.1 note on lists).
- [ ] «Нагадаємо» shows after 14 days (fake clock), not before; skip works; «Що нового» hidden with an empty list.
- [ ] Copy only `onb.*` and texts-v1 §4.5; new keys (transfer code, webview buttons) added to texts-v1.md first and named in the PR.

## Must not change
- Engine, room rules. Guest identity contract of #69 except the added `minor_until` and nick endpoints.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/server test && pnpm --filter @rollisle/client test
pnpm --filter @rollisle/client e2e
```

## Risks
- Legal: the EU digital consent age (13–16 by country) is an open lawyer question (D148, step 8). The gate stays at 13 until the lawyer answers; changing it later is a constant.
- Webview detection by user agent is best effort; «Продовжити тут» always works.

## Depends on
#69, #70, #93.
