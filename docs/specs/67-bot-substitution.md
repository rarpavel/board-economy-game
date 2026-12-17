# 67 · Server: substitute bot, disconnect budget, «Я тут»

Issue #67 (stage B). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
A player who lost the connection or stopped acting is replaced by a substitute bot that plays the restricted D97 strategy, and gets the seat back with «Я тут». The 90 s disconnect budget per match (D177, D223) protects short drops in rooms with other people. The match ends when no active humans are left (D157).

## Context
- Spec §3 «Обрив зв'язку», «Бот-підміна», «Час вийшов, а рішення немає»; decisions D97, D149, D157, D161 (30 s without connection → substitute), D163 (substitute bids exactly up to nominal), D177, D223, D249, D263 (substitute only after two turns in a row with no action by the player), Р6-К4.
- engine-draft §5 row «Обрив у кімнаті»; texts-v1: `ui.banner.botPlays` («Бот грає за тебе · Я тут»), `ui.toast.botTakeover`, `ui.toast.botTakeover.others` («Бот-підміна: {nick}»).
- Code: `packages/server/src/room-bots.ts` (`RoomBots`: bot seats fixed at the start, 2 s delay, `BOT_MAX_REPEAT`), `match-room.ts` (`onDrop` / `onReconnect` / `onLeave`, `setConnected`, `fireDue`), `packages/bots` (`legalOptions`, `isLegal`, `pendingDecisions`, `Bot` interface), `timers.ts` (#66 adds `freezeZapas`).
- Missing mockup B1 («Гліб без зв'язку · борг на паузі») and M13/M13b/M13c exist in Design; stage B builds the states grey **(прийнято за дорученням Pasha)**.

## Rules
1. **Who is substituted**: a human seat is `substituted` when (a) its member has had no open socket for 30 s (D161), or (b) two of its turns in a row ended with no action from the player (D263: a turn the server finished by D219 counts as the player's own if they made at least one action in it; the auto-end of #66 rule 7 is not a timeout). Bots that were bots from the start are unaffected.
2. **Disconnect budget** (D177, Р6-К4): 90 s of disconnected time per seat per match, in rooms with at least one other connected human. While the budget lasts: the seat's debt timer stands, its «Запас» does not burn (#66 `freezeZapas`), and the substitute is **restricted**: it rolls, pays, puts free property to auction (does not buy) and passes every auction. After the budget: disconnected time on the seat's own turn is decision time from the first second (D223, spends «Запас» by D221) and the substitute is **full** (rule 3). The first 30 s after a recovery (#64) don't spend the budget.
3. **Full substitute** (D97, D163, D249): rolls; pays; buys a free property at nominal if cash allows, else auction; bids up to exactly nominal (never above, D163) and passes above it; never offers, accepts or counters trades (incoming offers run out by TTL); does not build, sell upgrades, mortgage or redeem; in a debt pays if cash covers it, otherwise the room applies the debt default at once (auto-liquidation, `SYS_TIMEOUT{debt}`); on a card choice takes the timeout option; picks a random role of its two; in jail rolls for a double.
4. **«Я тут»**: the player sends `{ type: 'imBack' }` (new client message) or any valid action; the seat stops being substituted at once and the next decision is the player's. A reconnect alone after rule 1(a) also returns the seat. Rule 1(b) needs «Я тут» or an action.
5. **No humans left** (D157, D223): when no seat is active and human (bankrupt, surrendered or left for good), the room applies `SYS_NO_HUMANS` at once. When every human seat is disconnected in a room that had ≥2 humans, the room waits 2 min, then `SYS_NO_HUMANS`. A solo match (one human + bots) with a disconnect follows «Пауза в соло» (#68), not the 2-min rule.
6. **Counters**: per seat the room counts turns played and turns played by the substitute (`RoomSnapshot`, then `match_seats.turns_total` / `turns_substituted` at the end, #62), for XP and league rules later (D176, D263).

## Decisions
- **Substitute in `packages/bots`** (прийнято за дорученням Pasha): `createSubstituteBot({ restricted: boolean }): Bot`, pure, using `legalOptions`; tested like the other bots. The room keeps one instance per human seat and routes decisions to it while the seat is substituted, through the same `RoomBots` path (2 s delay from the end of the animation window, D133; same `ActionEnvelope` → `Match.submit`).
- **Visibility**: a new `presence` message carries per seat `control: 'human' | 'substitute' | 'bot'` and `connected: boolean`, sent with every state, on join and whenever it changes (a drop changes no game state, so it is not part of `state`); «Я тут» is `{ type: 'imBack' }` on the new `seat` message type (`SEAT_MESSAGE`, `SeatCommand`; #68 adds its own commands there). Protocol change, extra care, `PROTOCOL_VERSION` 7 (implemented 17.12, прийнято за дорученням Pasha); the substituted player gets `ui.banner.botPlays` with a «Я тут» button, others get `ui.toast.botTakeover.others` once. These are room facts, not hidden state, so the spectator sees them too.
- **No new journal shape**: substitute moves are ordinary player actions with a room-generated `clientActionId`; the journal does not mark who decided (the room snapshot counters do).

## Acceptance criteria
- [ ] `createSubstituteBot` unit tests per rule 3 and the restricted mode: never bids above nominal, buys at nominal only with enough cash, never trades or builds, takes the card timeout option, pays debts it can cover.
- [ ] Room tests (fake time): socket drop → after 30 s the restricted substitute acts; the debtor's timer stands and «Запас» does not burn while the budget lasts; after 90 s of total drops the substitute is full and «Запас» burns from the first second of the seat's turn; budget spent across several drops adds up; a solo match never uses the budget.
- [ ] Two turns in a row without a player action → substituted; one action in a turn finished by D219 resets the count; the auto-end of #66 does not count.
- [ ] «Я тут» and a reconnect return the seat; the next decision waits for the player.
- [ ] `SYS_NO_HUMANS` fires at once when no active human is left, and after 2 min when all humans of a multi-human room are disconnected; not in a solo match.
- [ ] Counters reach `match_seats` at the end (needs #63; if #63 is not merged yet, keep them in the room and add the DB write in #63's follow-up).
- [ ] Grey client: banner with «Я тут», toast for others, seat badge from `control` and `connected`; e2e: close one tab, see the toast in the other after 30 s, reopen, press «Я тут».

## Must not change
- Engine rules and defaults (`SYS_TIMEOUT` defaults are the engine's; this task only decides who acts and when).
- The bot seats of the lobby (`botSeats`) and their levels (D120).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/bots test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- Both triggers (disconnect and inactivity) can hit one seat; keep one `substituted` flag with the reason, cleared by rule 4.
- Recovery (#64): after a restart every human is disconnected; the 30 s grace keeps a restart from spending budgets or starting substitutes before people rejoin.

## Depends on
#64, #66.
