# 119 · Entitlements table, «Хочу цей скін», shop behind a disabled flag

Issue #119 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. No billing: web billing waits for the legal entity and MoR (#129, #123, D210).

## Goal
One entitlements table holds every owned cosmetic (rewards now, purchases later); the shop exists behind a server flag that is off, so «Хочу цей скін» records demand; purchases are refused for guests; the host's skin showcase («Поле від: {nick}», «Спробувати з ботами» for one match) works.

## Context
- Spec §12 «Магазин» (D71–D73, D76: in MVP behind a feature flag, prices later (D26); while the flag is off «Хочу цей скін» writes an event; entitlements table; purchase only with a linked account; one catalogue, store billing per platform; host skin showcase: badge «Поле від Олі», «Спробувати з ботами» for 1 match), D72 (entitlements: account, item, source, platform, transaction, status; refund revokes; server-to-server confirmation), D77 (14-day withdrawal checkbox at payment), D208 (14-day checkbox for EU and UK buyers on web; a room match does not start while someone pays, up to 2 min; «Спробувати з ботами» 3 times per skin per day; «не скасувати» text vs 7 days of account deletion), D191 (13–17: no purchase offer in results), D210 (shop starts after legal entity and MoR).
- ADR 0005 (one catalogue, one entitlements table, `BillingProvider` adapter per platform, no payment SDK before the provider is chosen; the schema is designed in its own issue — this one).
- UX v2 §4.2 (item states incl. «Хочу цей скін» → «Ти вже хочеш»; item card with «Спробувати з ботами»), §5 (entry points, flow, states, rules), missing-screens D4; texts-v1 §10 (`showcase_view`, `showcase_try`, `showcase_want`, `store_view`, `purchase`, `refund`).
- Specs: #109 (linked account check, merge/delete registries), #112 (catalogue in `packages/skins/cosmetics/`, reward grants use this table), #68 (room skin setting), #93 (waiting room and results), #100 (analytics with consent), #121 (13–17 hides the results offer).

## Decisions
1. **Schema** (DB, extra care) (прийнято за дорученням Pasha): `entitlements(id uuid pk, user_id text not null fk on delete cascade, item_id text not null, source text not null /* base | level | achievement | purchase | grant */, platform text not null /* server | web | ios | android | steam */, transaction_id text null, status text not null /* active | revoked */, created_at, revoked_at null, revoke_reason null)`; unique `(user_id, item_id) where status = 'active'`; unique `(platform, transaction_id) where transaction_id is not null` (one grant per store transaction). Reward rows are never revoked (#112). `skin_wants(user_id, item_id, created_at, pk)`.
2. **Catalogue**: skins join the #112 catalogue as `class: 'skin'` with `price: null | { tier: string }` and `free: boolean`; MVP skins `ua` and `island` are free (`kind: 'base'`). Fixture paid items exist only in tests.
3. **Flag**: server config `SHOP_ENABLED` (env, default `false`), exposed by `GET /api/config { shopEnabled }`; the client hides «Купити · ціна» and «Відновити покупки» while false. `POST /api/purchases` exists behind the `BillingProvider` interface with no providers registered: guest → 403 `needs_account`; flag off → 404; flag on without a provider → 503. No payment SDK is added.
4. **«Хочу цей скін»** (D71): `POST /api/items/{id}/want` inserts into `skin_wants` (idempotent) — product data, kept regardless of analytics consent so the button state «Ти вже хочеш» syncs across devices — and emits `showcase_want { skin_id }` through #100 only with consent. Toast «Дякуємо! Скажемо, коли з'явиться» (UX v2 §5).
5. **Showcase** (D76): waiting room and results show «Поле від: {nick}» when the room skin is the host's and the viewer does not own it; tap opens the item card (`showcase_view`). The results offer appears at most once a week per user (`users.showcase_offer_at`), never for 13–17 (#121 adds the minor check through the policy helper; this issue calls it).
6. **«Спробувати з ботами»** (D76, D208): from the item card, starts a solo bots room with that skin as the board for one match, allowed 3 times per skin per local day (`skin_trials(user_id, item_id, day, count)`; time zone of #109); the room accepts a skin the host does not own only with a single-use trial token issued by `POST /api/items/{id}/trial` (`showcase_try`).
7. **Purchase-time rules for later** (#129): the 14-day checkbox (EU/UK web buyers), «room does not start while someone pays, up to 2 min», and the D208 wording vs 7-day account deletion are written into ADR 0005 «Consequences» by this PR as requirements for #129 — not built now.
8. **Merge/delete** (#109 registries): entitlements union by item (guests have no purchases, D165); `skin_wants` union; delete cascades.

## Acceptance criteria
- [ ] Migration with the constraints above; DB tests: duplicate active entitlement refused; same store transaction twice refused; revoke sets status and keeps the row.
- [ ] `GET /api/config` returns `shopEnabled: false` by default; client hides purchase UI and «Відновити покупки».
- [ ] Purchase endpoint: guest 403 `needs_account`, flag off 404, flag on without provider 503 (tests with the flag toggled).
- [ ] «Хочу цей скін»: idempotent row, button «Ти вже хочеш» on another device, analytics only with consent.
- [ ] Showcase: badge only when the viewer does not own the host's skin; results offer once per week; hidden for minors (policy helper stubbed until #121).
- [ ] Trial: 3 per skin per local day, 4th refused; trial token single use; the room refuses a non-owned skin without a token.
- [ ] ADR 0005 gains the #129 requirements; no new dependency in any package.

## Must not change
- Engine; room settings other than the trial token path; ADR 0005 decisions (only «Consequences» extended).

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```
`/security-review` before the PR (payments-adjacent).

## Risks
- With both MVP skins free, the showcase rarely shows in the beta; tests cover it with fixture items, and «Хочу цей скін» data waits for the first paid skin.

## Depends on
#109.

## Implementation notes (part 1: server)
- Part 1 is the server: migration 0012 (`entitlements`, `skin_wants`, `skin_trials`, `skin_trial_tokens`, `users.showcase_offer_at`), `src/shop/` (catalogue, entitlements, billing interface, HTTP), merge and delete registry steps, retention rule `oldSkinTrials`, ADR 0005 «Consequences».
- Routes: `GET /api/config`, `GET /api/items` (`owned`, `wanted`: the «Ти вже хочеш» state and the showcase badge on every device), `POST /api/items/{id}/want`, `POST /api/items/{id}/trial` (`{ token, left }`, 429 at the limit), `POST /api/showcase/offer` (`{ show }`, false for 13–17), `POST /api/purchases`. With the flag off the purchase route answers 404 for everyone; with it on: guest 403 `needs_account`, no provider 503.
- Item ids are `skin.<pack id>` (`skin.ua`, `skin.island`, both free). Since #112 the shop reads the one cosmetics catalogue in `packages/skins/src/cosmetics.ts`.
- The trial token is single use: only its SHA-256 is stored, it lasts 10 minutes, `useTrial` spends it.
- Part 2: the room accepting a non-owned skin only with a trial token (the room has no skin setting yet, #68 / server thread), the client (flag, «Хочу цей скін» toast, showcase badge and results offer, item card), the analytics events `showcase_*` (#100, with consent), and the #121 policy helper replacing `accounts/minor.ts`.

## Implementation notes (room skin, #117 decision 5 + part 2 «the room accepts a non-owned skin only with a trial token»)
Decisions taken while building (прийнято за дорученням Pasha):
- Protocol stays 8, additive only: host command `{ type: 'skin', skin, trial? }` and server message `roomSkin { skin }`. `roomSkin` comes after `lobby` on a join, after `welcome`/`build` in a match (spectators and rejoins too) and on every change. A refusal is the usual `rejected`: `NOT_HOST`, `WRONG_PHASE` after the start, `INVALID_MESSAGE` for a skin the host does not own, an unknown skin, a trial with more than one person, or «Перша гра».
- The room starts on `skin.ua` for everyone. The default by language (`island` for English, #117) waits for the island pack and the «Для твоїх кімнат» preference (#116); until then the host picks in the waiting room.
- The skin belongs to the host who chose it: a new host gets the default back. A trial skin lasts while the host is alone; a second person takes it back (D208: solo with bots). The token is spent only when the room accepts it.
- The match stores a non-default skin in `matches.settings.skin`; a restore deals on it. A rematch keeps it only when the same person hosts the rematch, never a trial skin.
- The check uses the shop's catalogue (with the fake provider also `skin.test`), so a skin bought in the #237 e2e can host a room. Without a DB only base skins are allowed.
- Invite previews and `game_start.skin_id` show the room's skin.
