# 121 · 13–17 defaults until the lawyer answers (D191)

Issue #121 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No game rule changes. Legal-adjacent: the defaults are conservative placeholders until #123; nothing here is legal advice.

## Goal
Players aged 13–17 get the D191 conservative defaults everywhere — push and analytics only by explicit consent, no purchase offer on results, online status off, no nudge texts, a break reminder after 90 minutes of continuous play — from one policy helper, so the lawyer's answer later changes one place.

## Context
- Spec §16а «Дефолти для 13–17 до відповіді юриста» (D191), §12 «Вік» (Р5-К5, D148), «Друзі» (13–17: status off), «Аналітика» (EU and 13–17 analytics only by consent), D183, D244 (consent everywhere before the lawyer), Р7-П3.
- meta-game.md «Зміни v1.1» (13–17 block), UX v2 §5 «Правила» (⚪ parental consent for purchases outside stores — question for the lawyer), missing-screens D13.
- Specs: #94 (`users.minor_until` = first day of the month after the 18th birthday month, never the birth date), #100 (consent screen and buffer), #110 (`show_online`), #119 (showcase offer), #120 (push ask card), #109 (account; minor flag survives merge as the stricter value).

## Decisions
1. **One helper** (прийнято за дорученням Pasha): `packages/server/src/policy/minor.ts` `isMinor(user, now) = user.minor_until !== null && now < user.minor_until` and `minorPolicy(user, now): { pushAutoAsk: false, analyticsDefault: 'off', purchaseOfferInResults: false, onlineStatus: 'off-locked', nudges: false, breakReminderMin: 90 }` (adults get the normal values). The client receives the policy in `GET /api/me` (no age, no date — only the flags) and never computes age itself.
2. **Push**: no automatic ask card (#120); push can be enabled from Settings by the player (explicit consent).
3. **Analytics**: already consent-only for everyone (#100, D244); for minors the consent screen is shown with «Не зараз» as the first-focused button and the same equal weight; nothing else changes. *Changed 27.12 (D765, §25 З505):* 13–17 are never asked: no consent screen, no Settings row, the server refuses the consent and drops their events.
4. **Purchase offer**: results never show the host-skin offer (#119); the Скіни screen still shows items (no offer pushed at them). Purchases themselves are off by the flag anyway (#119); parental consent stays a lawyer question (#123).
5. **Online status** (D183/D191 conservative reading): off and the switch hidden («Недоступно до 18 років» text is **not** shown — it would reveal age; the row is simply absent) while minor; friends see no status.
6. **Nudge texts** — defined list, all suppressed for minors: the hub guest banner «Ти гість · Прив'язати вхід» (the profile banner stays), the results showcase offer, the weekly league summary push and card wording that compares with friends beyond place (the card still shows own result), any future re-engagement copy (texts-v1 key prefix `nudge.*` — a lint/test rule makes every `nudge.*` key go through the policy). Educational cards («Нагадаємо», hints) are not nudges and stay.
7. **Break reminder** (D191): the client counts continuous play time (match screens; a gap ≥15 min resets it; hub time does not count). At 90 min: a non-blocking toast in the match and, at the next results screen, a card «Ти граєш уже 1,5 години. Час на перерву?» with «Зрозуміло». Once per 90-min block. New copy goes to texts-v1.md (UK + EN) first; the lawyer reviews it in #123.
8. **When the flag ends** (`now ≥ minor_until`): the policy switches to adult values; settings the player chose stay as chosen; the push ask card can appear after the next match with a friend.

## Acceptance criteria
- [ ] Unit tests of `isMinor` at the month boundary (`minor_until` = 2029-04-01: 2029-03-31T23:59 Europe/Kyiv is minor, 2029-04-01 is not — boundary in UTC documented) and of `minorPolicy` values.
- [ ] `/api/me` exposes only policy flags (test asserts no `minor_until`, age or birth fields in the payload).
- [ ] Minor e2e: no push ask card after a match with a friend; no showcase offer on results; online status row absent and friends see no status; no hub guest banner; break toast at 90 min of simulated play and the results card after it.
- [ ] Every `nudge.*` key is gated (test fails on an ungated use).
- [ ] Adult e2e unchanged.
- [ ] Merge (#109) keeps the stricter `minor_until`.

## Must not change
- Engine; age gate of #94; consent flow of #100 for adults.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- The lawyer may require more (parental consent, different consent age per EU country, D148): the single helper keeps that change local. Questions are listed in #123.

## Depends on
#120, #119.

## Implementation notes (server, прийнято за дорученням Pasha)
- The helper lives in `packages/server/src/accounts/minor.ts` (where the `isMinor` stub already was and its callers import it), not in a new `policy/` folder. `MinorPolicy` also carries `purchaseAllowed` (spec 129 decision 8).
- `GET /api/me` (bearer session) → `{ policy }`, flags only. The client fetches it after sign-in and after a session transfer.
- Server checks now read the policy: purchase 403 `not_allowed` (`purchaseAllowed`), the results showcase offer (`purchaseOfferInResults`), the «Показувати онлайн» switch 409 (`onlineStatus`). Nick hiding (#110 decision 9, #99 OG) and the friend status query stay on `isMinor`: they are not policy flags of decision 1.
- `minor_until` is a date column compared at midnight UTC: 2029-04-01 means minor until 2029-03-31 24:00 UTC (03:00 on 1 April 2029 in Kyiv, summer time).
- Client parts (decisions 2–7: no automatic push card, consent focus, no guest banner, `nudge.*` gate, break reminder) belong to the client thread.
