# 1020. Challenge of the day

## Goal

A reason to come today, even with no friends online: one short challenge a date, the same for everyone.

## Context

- Spec: docs/product/changes/z1020-daily-challenge.md (З1020, D1280–D1285). Texts: docs/product/texts/z1020-daily-challenge.md.
- Code: `packages/protocol/src/daily.ts` (tables, dice, calendar), `day.ts` (the date), `packages/table/src/device.ts`
  (`kind: 'daily'`), `packages/bots/src/sim/daily.ts` (choosing and checking), `packages/client/src/challenges/`.
- Similar implementation: challenges (З950), a match on the device (З980).

## How it works

- `dayOf(now)` is the date on the player's own calendar. Its number modulo 365 is a place in the calendar; `ATTEMPTS`
  says which draw of that place is used. The draw gives the table and the seed of the dice.
- The dice are fixed by the moment, not by the order of draws: `Rng.at('roll:round:seat:n')` starts the stream of one
  roll. So two people who trade, build or bid differently still get the same throws and cards, also after a reload
  (a bot forgets its plans for the current turn then, as in any match on the device). Only
  this source has `at`; for the server's and the device's own randomness the calls do nothing.
- The match runs on the device (З980), saved as version 3, so an older build does not offer to go on with it, and with the
  draw it plays, so a build with another calendar does not go on with it: the card still offers it (the hub does not
  load the tables), the first tap drops it, the next one starts afresh.
- The device keeps one value, `rl.dailyPassed`: the last day passed and the best round.
- A list left open past midnight turns to the new day before it starts anything. «Ще раз» after a try that ended past
  midnight repeats the same date: the dialog names it.

## The calendar

A table drawn blindly is often hopeless, and with fixed dice it is so for everybody. `daily` plays each place with its
own dice and keeps the first draw where people who play for the goal (each keeps other sums in hand and slips in one
decision of six) win at least 40 %, whoever presses anything at most 5 %, whoever only follows the hints at most 60 %,
the goal is not reached before round 3, and a run takes at most 10 minutes; then another crowd must agree.

`daily check` with a third crowd (40 runs a day, bots 1.8.0), average over 73 days of each goal:

| Goal | Plays for the goal | Hardest day | Newcomer with hints | Presses anything | Minutes |
| --- | --- | --- | --- | --- | --- |
| `debtFree` | 95 % | 65 % | 0.2 % | 0 % | 5.2 |
| `group` | 91 % | 40 % | 2 % | 0 % | 3.6 |
| `lead` | 72 % | 20 % | 27 % | 0.9 % | 7.3 |
| `lastStanding` | 69 % | 23 % | 14 % | 0 % | 5.8 |
| `levels` | 60 % | 28 % | 5 % | 0 % | 5.3 |

So every one of the 365 days has been won with its own dice. The players are stand-ins: real numbers need real people.

## Must not change

Rules and `ENGINE_VERSION`, protocol 8, the six challenges, other matches and their randomness, the first load (260 KB).

## How to verify

- `pnpm --filter @rollisle/protocol test`, `pnpm --filter @rollisle/table exec vitest run src/daily.test.ts`
- `for k in 0 1 2 3; do pnpm --filter @rollisle/bots daily check $k 4 & done; wait` (about 5 minutes)

## Risks

- A change of the rules or of a bot level may spoil some days. `sim/daily.test.ts` looks at ten of them; if it fails, run
  `daily 0 4` … `daily 3 4` and put the digits into `ATTEMPTS` in the order of places.
- The dice of a day can be learned by trying again. There is nothing to win by it: no reward and no table of results.
