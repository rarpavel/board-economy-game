# 129 · Shop: web billing after the legal entity and MoR

Issues #237 (part A, agent-ready) and #129 (part B, type:human: money, contract, secrets). Spec status: 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. Payments: `/security-review` on every PR.

## Goal
Selling a cosmetic on web works end to end and is safe to switch on: the purchase flow of UX v2 §5, the 14-day waiver for EU and UK buyers, server-to-server confirmation, refunds that revoke, and the room start hold while someone pays. Part A builds all of it against a fake provider now; part B plugs in the merchant of record (MoR) Pasha picks with the lawyer and turns the flag on only when he says so.

## Context
- Spec §12 «Магазин» (D71 flag, D72 entitlements and server-to-server, D73 one catalogue, MoR on web, D76 showcase), §16а (D77 14-day waiver checkbox), D208 (waiver for EU and UK web buyers; a room match does not start while someone pays, up to 2 min, then without them; «Спробувати з ботами» 3/day; «не скасувати» wording vs 7-day account deletion), D210 (shop starts after the legal entity and MoR), D191 (13–17: no purchase offer in results), D131 (in-app browsers), Р4-К6 (no in-game currency).
- ADR 0005 (`BillingProvider` adapter per platform; no payment SDK before the provider is chosen; its «Consequences» got the D208 requirements from #119).
- UX v2 §5 (entry points, flow steps 1–6, states table, rules: no timers or countdowns, equal pay/cancel buttons, full price for the screen reader; ⚪ purchases for 13–17 is a lawyer question), texts-v1 §10 (`store_view`, `purchase`, `refund` with `sku`, `store`, `price_tier`).
- Specs: #119 (entitlements, `skin_wants`, `SHOP_ENABLED`, `POST /api/purchases` 403/404/503, catalogue `price.tier`), #109 (linked account, delete with 7 days, merge registry), #121 (`minorPolicy`), #100 (analytics with consent), #94 (in-app browser detection), #99 (Cloudflare Pages Functions), #68/#93 (waiting room, start).

## Decisions
### Part A (#237): flow against a fake provider
1. **Provider interface** (extends #119's): `createCheckout({ userId, itemId, priceTier, country, locale, returnUrl }) → { sessionId, redirectUrl }`, `getPrices(country, locale) → Map<priceTier, { amountMinor: integer, currency, taxIncluded: true }>`, `parseWebhook(rawBody, headers) → BillingEvent | null` (signature checked inside; invalid → null), `BillingEvent = { eventId, kind: 'paid' | 'failed' | 'refunded' | 'chargeback', sessionId, transactionId }`. Money stays integer minor units (AGENTS.md integer rule applies here too).
2. **`FakeBillingProvider`** (прийнято за дорученням Pasha): registered only when `BILLING_FAKE=1` and `NODE_ENV !== 'production'` (boot fails otherwise). Its redirect page (`/dev/fake-checkout/{sessionId}`) has «Pay», «Fail», «Cancel» and «Refund later» buttons that post signed webhooks (HMAC with a test secret) to the real webhook route, so the whole path is exercised in e2e.
3. **Tables** (DB, extra care): `checkouts(id uuid pk, user_id fk on delete cascade, item_id, provider, provider_session_id unique, status open | paid | failed | cancelled | expired, country char(2) null, waiver_shown bool, waiver_accepted_at timestamptz null, created_at, closed_at null)`; `billing_events(provider, event_id, received_at, kind, pk(provider, event_id))` for idempotency. A checkout `open` for 2 min without a webhook counts as closed for the room hold (decision 7) but may still turn `paid` later (UX «Оплата ще обробляється»).
4. **Routes**: `GET /api/shop/prices` (cached 1 h per country from `getPrices`); `POST /api/purchases { itemId, waiverAccepted }` (#119's endpoint, now real): guest 403 `needs_account`, flag off 404, no provider 503, already owned 409 `owned`, minor blocked (decision 8) 403 `not_allowed`, waiver required but false 422 `waiver_required`; else creates the checkout and returns `redirectUrl`. `POST /api/billing/{provider}/webhook`: raw body, signature via the adapter, unknown or duplicate `eventId` → 200 with no effect; `paid` → entitlement `source: 'purchase', platform: 'web', transaction_id` (unique per #119) and checkout `paid`; `refunded`/`chargeback` → entitlement `revoked` with reason, selected item falls back to the standard one (UX v2 «Повернення коштів»). `GET /api/purchases/{checkoutId}` for the waiting screen.
5. **Waiver for EU and UK** (D77, D208) (прийнято за дорученням Pasha): the buyer's country comes from a Cloudflare Pages Function `/geo` (`request.cf.country`, same deployment as #99); the server keeps a constant list of the 27 EU states + `GB`; unknown country → treat as EU/UK (show the checkbox). The confirmation card shows the UX v2 checkbox text; «Оплатити» is enabled only after it; the server stores `waiver_shown`, `waiver_accepted_at` and `country` on the checkout as evidence.
6. **Client flow** = UX v2 §5 steps 1–6 and every row of its states table, including: guest → sign-in sheet and back to the same card; in-app browser → «Відкрити в браузері» instead of paying (#94); spinner after 300 ms; > 30 s → «Оплата ще обробляється…», the item appears by itself (poll `GET /api/me` entitlements every 10 s for 5 min, then on next app open); «Уже твоє» across platforms; equal-size «Оплатити»/«Скасувати»; no timers or discount counters. Copy from UX v2 §5 goes into texts-v1.md (UK + EN) in this PR where texts-v1 has no key yet, marked 🔵 until the lawyer reads it (#123).
7. **Room start hold** (D208): when a lobby member has an `open` checkout younger than 2 min, the host's start waits; the lobby slot shows the member as «в оплаті» (new `LobbySlot.paying: boolean`, protocol change: extra care, bump `PROTOCOL_VERSION`). At 2 min from the checkout's creation, or when it closes, the start proceeds; if the member is still paying at 2 min, the match starts without them (their slot is released like leaving before the start). The room reads open checkouts through an in-process `CheckoutRegistry` updated by the purchase route (one machine, D189).
8. **13–17** (D191, UX v2 ⚪): `minorPolicy` (#121) gains `purchaseAllowed: false` for minors until the lawyer answers (#123); the shop shows the item without «Купити» for them. Turning it on is a one-line change after the answer.
9. **Analytics** (#100, consent only): `store_view`, `purchase { sku, store: 'web', price_tier }` on `paid`, `refund` on revoke — written by the server, never with the amount or the transaction id.
10. **Account deletion** (#109, D208): the deletion confirmation lists owned purchased items and says they are lost when the 7 days pass; the waiver text stays as UX v2 has it. Final wording of both from the lawyer (#123).

### Part B (#129, Pasha): the real MoR
11. **Choice of MoR and legal entity** is money and legal (D210, Р7-П3): Pasha with the lawyer. Requirements the provider must meet, as input for that choice: acts as merchant of record (collects and remits VAT/sales tax), contracts with Pasha's entity's country, hosted checkout or overlay that works on mobile web, signed webhooks for paid/refund/chargeback, test mode, prices in UAH and EUR at least, payouts to the entity, allows our own pre-checkout waiver checkbox (or provides one), data processing agreement for GDPR.
12. After the choice: an agent adds `packages/server/src/billing/{provider}.ts` implementing decision 1 (one new SDK or plain HTTPS, extra care), with contract tests against the provider's test mode; Pasha adds the API key and webhook secret as Fly secrets, sets prices per tier in the provider dashboard and in the catalogue, and switches `SHOP_ENABLED=true` in production himself. The flag stays off until then.

## Acceptance criteria
Part A (#237):
- [ ] Migration for `checkouts` and `billing_events`; DB tests: duplicate webhook event has no second effect; `paid` twice for one transaction grants once; `refunded` revokes and keeps the row.
- [ ] Webhook route rejects a bad signature (no state change, 400) and accepts the fake provider's signed events; body read raw before JSON parsing.
- [ ] `POST /api/purchases` returns every status of decision 4 in tests (flag on with the fake provider and off).
- [ ] Waiver: EU, UK and unknown country require it (422 without it); a non-EU country does not show it; evidence columns written.
- [ ] Playwright with `BILLING_FAKE=1`: guest → sign-in → back → waiver → pay → «Скін твій»; fail → «Оплата не пройшла. Гроші не списано»; cancel → back to the card with no error; slow confirmation → «Оплата ще обробляється» then the item appears; refund → item revoked and the standard skin selected.
- [ ] Room: start waits while a member pays; proceeds at 2 min without them; proceeds at once when the checkout closes; protocol schema test for `paying`; `PROTOCOL_VERSION` bumped.
- [ ] Minors: no «Купити», server 403 `not_allowed`.
- [ ] Fake provider refuses to load in production (boot test); no payment SDK added; `SHOP_ENABLED` default stays false.

Part B (#129):
- [ ] MoR and legal entity chosen by Pasha (recorded in ADR 0005 «Not decided here» → decided).
- [ ] Adapter with contract tests in the provider's test mode; secrets only in Fly/CI.
- [ ] Lawyer-approved texts for the waiver, the 13–17 rule and the deletion warning in texts-v1.md.
- [ ] Pasha enables `SHOP_ENABLED` in production.

## Must not change
- Engine and game rules; entitlement semantics of #119 (rewards never revoked; one active row per item).
- ADR 0005 decisions (server-to-server only; client never grants an item).
- Committed tests, golden replays, applied migrations.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test:db
pnpm --filter @rollisle/server test && pnpm --filter @rollisle/protocol test
BILLING_FAKE=1 pnpm --filter @rollisle/client e2e --grep @shop
```
`/security-review` before each PR.

## Risks
- The real MoR may not allow our own checkbox before its checkout or may need its own consent step; the adapter then maps it, and the evidence columns stay.
- Country from Cloudflare can be wrong (VPN); unknown or EU/UK shows the waiver, which errs on the buyer's side.
- The room hold adds a protocol field; older clients ignore it (schema is additive) but the version bump makes them reload.

## Depends on
#237 ← #119. #129 ← #237, #123 (lawyer, legal entity, MoR).

## Implementation notes (#237 part 1, server)
Decisions taken while building (прийнято за дорученням Pasha):
- `POST /api/purchases` keeps #119's body `{ itemId, platform }` and adds `waiverAccepted?`, `country?` (two letters from `/geo`; Cloudflare's `XX` and `T1` count as unknown), `locale?`. The answer is `{ checkoutId, redirectUrl }`. The fake provider's `redirectUrl` is a path on the game server (`/dev/fake-checkout/{sessionId}`); the client opens it against the API origin.
- The provider sends the buyer back to `{WEB_ORIGIN}/shop/checkout/{checkoutId}`; the client route that polls `GET /api/purchases/{checkoutId}` lives there.
- `BillingEvent.kind` gains `cancelled` (the buyer left the provider's page): decision 3 has a `cancelled` status, and real providers report it as an expired or cancelled session. `failed` and `cancelled` close only an `open` checkout; a late `paid` after them still grants (the money was taken).
- Order of checks for the web route: guest 403, flag 404, no provider 503, owned 409, 13–17 403, waiver 422. 13–17 uses `isMinor` until #121's `minorPolicy` lands.
- The webhook route lives while a provider is registered, also with `SHOP_ENABLED` off, so refunds after switching the shop off still revoke.
- Idempotency: the event id is recorded in the same transaction as its effect, and the checkout row is locked, so events of one session apply one after another. A second `paid` of a transaction never grants again, even after a refund.
- `store_view` stays a client event (#100 lists it outside `SERVER_EVENTS`); the server writes `purchase` on a grant and `refund` on a revoke.
- `billing_events` has no personal data and no retention rule; `checkouts` go with the account (FK cascade), as decision 3 says.
- Part 2 (next PR): the room start hold (decision 7) through an in-process `CheckoutRegistry`. `PROTOCOL_VERSION` stays 8: `paying` goes out as a new additive message rather than a new key on `LobbySlot` (a committed test pins version 8).
- The webhook route reads the body's exact bytes (`readRawBody`) and passes them to the adapter. The fake page's buttons apply their signed event in-process through the same `parseWebhook` check rather than over HTTP; its forms have no CSRF token (development only).
- A `paid` for an item the buyer already owns (two tabs, or another platform) is kept as a `revoked` entitlement row with reason `duplicate_purchase` and logged for a manual refund. A money event for a session with no checkout is logged too.
- Prices are cached per country and app language (`uk`, `en`), so unauthenticated requests cannot multiply calls to the provider.
- Risk for part B: the waiver country comes from the client (`/geo`), so a buyer can claim a non-EU country. Part B should also read the provider's or Cloudflare's country where it is available.
- Without `WEB_ORIGIN` the return link is relative to the API origin; set `WEB_ORIGIN` to the client's origin in development.

## Implementation notes (#237 part 2, room start hold)
Decisions taken while building (прийнято за дорученням Pasha):
- `CheckoutRegistry` (`packages/server/src/shop/checkout-registry.ts`) is in-process: the purchase route reports a new web checkout, the webhook its `paid`, `failed` or `cancelled`. A restart forgets them, which only lets a held start go ahead.
- Protocol stays 8. Instead of `LobbySlot.paying`, the waiting room sends a new additive message `paying { slots, startInMs }` whenever the list changes: `slots` = members in a checkout younger than 2 min («в оплаті»), `startInMs` = when the held start goes ahead, null when no start waits. Older clients ignore it.
- Only the host's start waits, and the host's own checkout does not hold it. The wait lasts at most 2 min from the press (D208 «до 2 хв»), however many checkouts a member opens. A member who starts paying during the wait holds it too, within that cap. When a holder's checkout reaches its 2 min, or the wait ends, and that same checkout is still open, the slot is released like leaving before the start, with the new close code `PAYING_RELEASED_CLOSE_CODE` (4106). An older abandoned checkout neither holds the start nor releases anyone.
- If the host leaves during the wait, the hold is dropped: the new host has not pressed start.
- The rematch room and «Перша гра» start at once, without the hold.
- Client: `paying` is accepted by the connection and ignored by the session until the lobby screen shows «в оплаті» (client thread).

## Implementation notes (e2e helpers for the client)
- With the fake provider only, the server catalogue adds a paid test skin `skin.test` at tier `t1` (no art).
- `GET /api/shop/prices` also answers `items: { [itemId]: tier }` (what is for sale) and `waiverRequired` for the `/geo` country (unknown = true).
- `GET /api/config` also answers `logins: ('email' | 'google' | 'apple' | 'discord')[]`: email when a sender exists, a provider when its keys are set.
- `GET /dev/last-email-code?email=` → `{ code }` for e2e sign-in with an account. Guarded twice: the store exists only with `DEV_EMAIL_CODES=1` (boot fails with it in production), and the route answers 404 whenever `NODE_ENV=production`.
