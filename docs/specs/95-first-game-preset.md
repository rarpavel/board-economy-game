# 95 · «Перша гра» preset, goal card, rule cards, «3 відмінності»

Issue #95 (stage C). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
A new player starts a first solo match in one tap, tuned for learning: 20 minutes, 3 easy bots acting at 2 s (roll and end of turn at 0.7 s, D133 ✎ 20.12), no turn timer, the Builder role given automatically, a goal card before the first roll, debt without a timer with the recommended step highlighted, and a first-game results screen that leads to playing with friends. Players who know similar games get «3 відмінності» instead. A newcomer in a room sees 4 rule cards while waiting.

## Context
- Spec §3 «Пресет «Перша гра»» (К6, D133, Р5-К4, D199, D176 one per account, D107, D144), «Стани гравця» (D118), §10 (D61 debt without timer and highlighted step in the first game), §13 (D66 goal card and fork, D67 results main button «Зіграти з друзями», D68 «Чому так сталося»), D156 (finished match; first game offered once, also to those whose first match was in a room; can be skipped).
- UX v2 §6.1 (fork, first-game offer), §6.2 (4 rule cards with «Далі»/«Назад»), §6.3 («Твоя роль: Будівельник»), §6.9 (debt in the first game), §6.10 (first-game results).
- texts-v1 §4.1 (`onb.fork.*`, `onb.first.*`), §4.2 goal card, §4.3 rule cards, §4.4 «3 відмінності», §4.7 «Чому так сталося»; `{limit}` rule of texts-v1 §4 (20 in the first game).
- Missing screens C4–C6, C8–C10, C12, C13.
- Code: server `deal.ts` (`matchSetup`, learning values), `match.ts` (`SYS_ROLE_OFFERS`), `room-bots.ts` (`BOT_DELAY_MS` 2000, `BOT_ROUTINE_DELAY_MS` 700 since D133 ✎ 20.12, easy bot), #68 «Без таймерів», solo pause and «Продовжити?»; #69 user columns (`finished_matches`).

## Decisions
1. **Preset is a room option** (протокол and DB, extra care; `PROTOCOL_VERSION` bump) (прийнято за дорученням Pasha): `CreateMatchOptions` gains `preset?: 'firstGame'`. The server accepts it only for a user with no first game yet (`users.first_game_at is null`) and `finished_matches = 0` or whose finished matches were all in rooms with other humans (D156); otherwise it rejects with `INVALID_MESSAGE`. The preset fixes: 4 seats (1 human + 3 easy bots), limit 20 min, human timers off with the clock and pause rules of «Без таймерів» (#68 rules 2–3, D224, D196), bot delay 2 s (D133), first auction rule unchanged. `first_game_at` (new nullable column, migration) is set when the match starts, so a crash or leave still uses it up (D176 «one per account»).
2. **Auto-Builder without engine change**: the room's `SYS_ROLE_OFFERS` gives the human `[builder, X]` and the bots offers without `builder`; the room then submits `PICK_ROLE builder` for the human seat itself (journaled like any action, so replay is unchanged). The client shows the card «Твоя роль: Будівельник…» (`onb.first.role`) instead of the role pick screen.
3. **Debt in the first game** (D61): no debt timer (already true with human timers off); the «Збери X» card highlights one recommended step from a pure client function `recommendDebtStep(view)`: mortgage a property without levels outside a full group (cheapest first) → mortgage one in a full group without levels → sell one level (highest first) → mortgage the rest. Highlight = border + «Радимо» text chip (text, not colour only).
4. **Entry points**: after onboarding (#94) a new solo player gets the fork «Є досвід у настільних іграх про купівлю вулиць?» (D66): «Ні, навчи мене» → first-game offer; «Так, покажи різницю» → «3 відмінності» → hub. The first-game offer (`onb.first.cta` / `onb.first.skip`) is shown once (device flag `rl.firstOfferSeen`, server `first_game_at` wins); invite-link players skip the fork (D129) and see the offer after their first room match (D156).
5. **Goal card** before the first roll of the first game: modal-free card over the main button with «Кинути» (texts-v1 §4.2); its button sends `ROLL`.
6. **Rule cards in the waiting room**: a member marked new (#68 newcomer badge) sees the 4 cards of texts-v1 §4.3 with «Назад» / «Далі» / «Готово»; others don't.
7. **First-game results** (D67, D68): main button «Зіграти з друзями» (opens «З друзями» of the «Грати» sheet), secondary «На хаб». If the player went bankrupt in the first game: «Нова гра» (main) and «Чому так сталося» — three lines built from the journal on the client (texts-v1 §4.7: biggest payment, cash vs mortgageable assets, one tip by cause).
8. **Hints** in the first game are mandatory (ledger hints with buttons, #96): the «hints off» setting is ignored for this preset only.

## Acceptance criteria
- [ ] Protocol: `preset` schema; server rejects it for a user with a first game or a finished room-free match; DB test for `first_game_at` set at start.
- [ ] Server table test: preset → 4 seats, 3 easy bots, limit 20, human timers off, bot delay 2000 ms; journal has the room's `PICK_ROLE builder` for the human; replay of the journal reproduces the match (existing replay test pattern).
- [ ] Bots never receive `builder` in their offers in the preset (property test over 1 000 deals).
- [ ] `recommendDebtStep` unit table (each branch + nothing available).
- [ ] «Чому так сталося» builder: unit tests on three journal fixtures, one per tip cause.
- [ ] Client e2e: new guest → fork «Ні» → «Зіграти першу гру» → role card → goal card → first roll, in ≤3 taps after onboarding; «Так» → «3 відмінності» → hub; offer not shown twice.
- [ ] Waiting room: newcomer sees 4 rule cards with keyboard-operable buttons; a non-new member does not.
- [ ] Results variants for the first game (normal and bankrupt).
- [ ] Copy only from texts-v1 §4.1–4.4, §4.7; `{limit}` = 20 for the goal card and «3 відмінності» outside a match per texts-v1 §4.

## Must not change
- Engine rules and role resolution (D104); easy bot behaviour (calibrated in #59/PR 159; #98 re-checks).
- Room rules for rooms with other humans.

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- The easy-bot win rate (35–45%, D133) was measured with the simulator's first-game clock (real time). The preset uses the «Без таймерів» clock (D224); #98 re-measures on the room's model and retunes if needed.

## Depends on
#94, #68, #69. Hints (#96) plug in after.
