# 66 · Server: «Запас» (reserve + time bank), turn budget after «Запас», emergency time, tempos

Issue #66 (stage B). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes: every number below is spec v9.

## Goal
Complete the room's timing model of engine-draft §5 on top of the stage A timers: one «Запас» pool per player, 12 free decision seconds per turn, the turn budget after «Запас» runs out (D219, D253), the emergency limit (D220, D250), the 2 s auto-end (D114), and the tempo multipliers. Table-driven tests for each rule.

## Context
- engine-draft §5 table (normative for timing): rows «Крок ходу», «Запас», «Таймер ходу після Запасу», «Борг», «Після дії», «Банк часу», «Аварійна межа», «Спокійний темп», «Обрив у кімнаті».
- Spec §3 «Таймер ходу», «Спокійний темп», «Навчальний темп» and the decision log: Р6-К1, D114, D155→D252, D177, D178, D179, D209/D224 (personal ×2 belongs to the «План» work of stage D, #106; leave a hook), D219–D224, D249–D253, D261.
- Code: `packages/server/src/timers.ts` (`RoomTimers`: step, auction, trades, clock with `DECISION_CAP_SEC` = 12, `turnCharge`), `deal.ts` (`matchSetup`, calm ×2), `match-room.ts` (`fireDue`, `sendTimers`), `outbound.ts` (`timeoutNotice`, `emergencyNotices`), `packages/protocol/src/server.ts` (`timers` message), engine `SYS_EMERGENCY_TIME` (sets `emergency = true`, every `zapasLeftMs = 0`), engine `RoomSettings` (`reserveSec` exists, unused by the room).
- Calibration: docs/specs/59-stage-a-calibration.md (slow tables: keep bank = limit ÷ (2 × players) and D219; D251 trigger not met).
- Client: `packages/client/src/match/TimerRing.tsx`, `ClockBar.tsx`, `countdown.ts`. Missing mockups B2 (reserve ring and «Резерв 0:42») and B3 («банк 4:10») are built grey **(прийнято за дорученням Pasha)**: D179 merged them into one «Запас» number next to the avatar, which texts-v1 already names (glossary 20, `ui.banner.bankLow`, `ui.banner.spareOut`).

## Rules to implement (all in `RoomTimers`, pure, `now` injected)
1. **Pool**: at the start each seat gets `zapasMs = reserveMs + bankMs`; `reserveMs = reserveSec × 1000` (default 60 s, host 0–180 s); `bankMs = floor(limitMin × 60 000 ÷ (2 × players))`. «Навчальний темп» and «Спокійний темп» double the bank (D178); both together don't stack (the larger value). The reserve is 120 s in «Навчальний темп» (Р4-К3); «Спокійний темп» leaves it as the host set it (spec §3 doubles the step, auction, role pick, debt, offers and the bank, not the reserve). Personal ×2 (D224) is a `personalSlow` flag per seat that doubles the step timer and the reserve only; it is wired but always false until #106.
2. **Decision time of a turn** = time the match waits for this seat's turn decision (steps, card choice, jail decision, post-roll time, D252) outside server animation windows and outside interrupts (auction, debt). The first 12 s of it per turn are free (the clock takes them, К8/D45 — already in `accrue`). Every ms above 12 s per turn is taken from `zapasMs` once (D221).
3. **Step timer** stays 30 s (host 15–90 s) per step (F-07). When it expires and `zapasMs > 0`, the step continues on «Запас» (no timeout). Expiry of the step is then the moment «Запас» reaches 0 plus the turn budget below.
4. **Turn budget after «Запас»** (D219, D253, D250): when `zapasMs` reaches 0 during a turn, the rest of that turn has `postZapasMs` = 12 s (24 s in «Навчальний» and «Спокійний темп»; 12 s in all tempos once `emergency` is true), counted from that moment. A turn that starts with `zapasMs = 0` has `postZapasMs` for the whole turn. When the budget is spent, the room applies `SYS_TIMEOUT` for the current step; each later step of the same turn times out at once until the turn ends (engine defaults: roll, buy at nominal if cash allows else auction (D249), jail roll, card timeout option, end turn).
5. **Debt** (D222): own timer 45 s (60 s «Навчальний», ×2 «Спокійний»), never spends «Запас»; the clock takes at most 12 s of it (already). The debtor's own trade offer lives 15 s.
6. **Auction, role pick, trade TTL**: no «Запас»; durations as today, ×2 in «Спокійний темп»; «Навчальний темп»: auction base 15 s cap 25 s, trade 45 s, role pick 20 s for everyone (Р6-К7).
7. **Auto-end after the roll** (D114, D155 definition kept for «no actions»): when the turn is in its post-roll phase and the player can neither build nor redeem and has no available «Ярмарок» discount, the room ends the turn 2 s after the animation window with `SYS_TIMEOUT{scope: 'turnStep'}`. This auto-end sends no timeout notice and does not count as a turn timeout for bot substitution (#67) or XP (D263). Otherwise post-roll time is decision time under rules 2–4.
8. **Emergency** (D220, D224): `realMs` = wall time of the match since `SYS_START` without pauses (#68) and without storage pauses (#63). When `realMs ≥ 2.5 × limitMs` and the match is not «Без таймерів», the room applies `SYS_EMERGENCY_TIME` once; every pool becomes 0 and rule 4 applies with 12 s. The existing `emergency` notice stays.
9. **Disconnect protection** hook for #67: `freezeZapas(seat, on)` stops rule 2 charging and the debt timer of that seat while its disconnect budget lasts.

## Decisions
- **Where «Запас» lives** (прийнято за дорученням Pasha): the room owns it (engine-draft §0: «банки часу» belong to the room). It is persisted in `RoomSnapshot` (#63) and sent to clients in the `timers` message as `zapas: { seat, msLeft }[]` plus `turnBudgetMsLeft` (null unless rule 4 is active) — a protocol change, extra care, bump `PROTOCOL_VERSION`. The engine's `SeatState.zapasLeftMs` is not updated per second (no system action per tick); it changes only through `SYS_EMERGENCY_TIME`. Spectators see everyone's «Запас» (D172).
- **Settings plumbing**: `RoomSettings` (engine type) is not extended for room-only values; the room keeps a `RoomTiming` object (`reserveMs`, `bankMs`, `postZapasMs`, `learning`, `calm`, `noTimers`) built by `deal.ts` from host settings. `SYS_START.settings` keeps its current fields so golden replays are untouched.

## Acceptance criteria
- [ ] A table test per rule above (`timers.zapas.test.ts`), each row: setup (players, limit, tempo), a sequence of `(now, state)` steps, expected `zapasMs`, deadlines and the system action due. At least: 4 players 40 min → bank 300 000 ms; 2 players 40 min → 600 000; «Навчальний» → bank ×2, reserve 120 s, post 24 s; «Спокійний» → bank ×2, reserve 60 s, step 60 s, post 24 s; both → no stacking; 13 s decision costs 1 s of «Запас»; two steps of 8 s in one turn cost 4 s; step expiry with «Запас» left does not time out; «Запас» hitting 0 at 50 s into a step leaves 12 s from then (D253); a turn started at 0 has 12 s total and then every step times out at once; debt never spends «Запас»; auction never spends it; auto-end at 2 s sends no notice; emergency at 2.5 × limit sets every pool to 0 and post 12 s also in tempos (D250); «Без таймерів» never fires the emergency.
- [ ] Property test (fast-check): over random decision timings the sum of «Запас» spent never exceeds the initial pool, never goes below 0, and the clock never runs faster than real time.
- [ ] Room test with bots: a 4-player 15-min match where one seat answers every decision after 40 s finishes, the slow seat's «Запас» reaches 0, and later turns of that seat end within 12 s + animation.
- [ ] `timers` message carries `zapas` and `turnBudgetMsLeft`; the grey client shows one «Запас» number next to each avatar (m:ss), the ring shows the step or the turn budget, `ui.banner.bankLow` when «Запас» < 60 s and `ui.banner.spareOut` when it is spent, with `{sec}` from the room value. No new copy.
- [ ] Simulator parity: `pnpm --filter @rollisle/bots calibrate` slow-table numbers (doc 59) don't move by more than their standard error when the harness uses the new `RoomTimers` (record before/after in the PR).

## Must not change
- Engine rules, golden replays; `SYS_START` payload shape.
- Stage A behaviour of auction, debt, role pick and trade timers except the tempo values above.
- The match clock formula (К8, D45, D237) already in `accrue`.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/server test
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/client test
pnpm --filter @rollisle/bots calibrate --matches 400
```

## Risks
- Rule interplay (step on «Запас», turn budget, interrupts pausing the step) is where bugs hide: keep one function that answers «when does the current step expire» and test it directly.
- Clients show `msLeft` relative values only; the client ring must end ~300 ms early as today (D85).

## Depends on
#42 (done). Coordinate with #67 (disconnect freeze hook) and #68 (tempos and «Без таймерів» come from host settings).
