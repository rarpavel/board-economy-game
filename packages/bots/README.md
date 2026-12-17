# @rollisle/bots

Bot players (spec v9 §12) and the simulation harness for calibration (D214, D248, D251).

- `Bot.decide(BotInput) → ClientIntent`: a bot sees its seat's projection, the config, the decision's legal options and an `isLegal` check; randomness is injected. The room fills seq, seat, dice and spare like for a human.
- Room side (`legal.ts`): `pendingDecisions`, `legalOptions`, `isLegal`, `toAction`; legality is the engine's `reduce`.
- Ladder (#97): `nextLadder(state, place, players)` and `effectiveBotLevel(level, lock)`, pure; the server stores the state per user and calls them when a solo match with bots ends.
- Levels: `createEasyBot`, `createIntermediateBot`, `createMediumBot` (parameters exported for calibration). `sim/exploiter.ts` (never sells) and `sim/newbie.ts` (newcomer stand-in after the reference persona, used to calibrate «Перша гра» to D133) are benchmark players only; `simulate` seats both as humans, so the bots apply their human-table rules (issue #163).

## Simulation harness

```sh
pnpm --filter @rollisle/bots simulate --players 4 --limit 40 --bots medium --matches 500
pnpm --filter @rollisle/bots simulate --players 4 --bots newbie,easy,easy,easy --tempo firstGame --limit 20
pnpm --filter @rollisle/bots simulate --players 2 --bots medium,exploiter --matches 1000
pnpm --filter @rollisle/bots simulate --matches 20 --record sim-out      # one journal per match
pnpm --filter @rollisle/bots simulate --replay sim-out/match-0001.json   # engine-only re-run, compares the final state
```

Options: `--players 2–5`, `--limit 15–90`, `--tempo normal|calm|training|noTimers|firstGame`, `--think` seconds per decision (default 8, 2 in `firstGame`, D133), `--bots` one kind or one per seat (`easy`, `intermediate`, `medium`, `exploiter`, `newbie`; a `newbie` seat counts as a human newcomer and is the Builder in `firstGame`; the mix rotates by a seat each match unless `--no-rotate`), `--roles` one per seat (`-` = random offer), `--json`.

The report gives wins by seat, by bot (index 1.00 = fair share) and by role, rounds, match clock and real time, end reasons, the share of turn timeouts before the first roll and of turns finished by room defaults. Randomness comes from `crypto.randomInt`; the time model follows the reference room (`tools/reference-engine/room.py`, D45, D221, D236, D237, D220) plus the turn budget after «Запас» (12 s, 24 s in `calm` and `training`, from the moment it ran out; D219, D253). `firstGame` has no turn timer and its clock counts real time (D45).
