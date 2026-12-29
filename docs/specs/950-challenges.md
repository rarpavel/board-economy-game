# 950. Challenges against bots

## Goal

A player alone gets something shorter than a match: a prepared table, one goal, a few minutes, repeatable.

## Context

- Spec: docs/product/changes/z950-challenges.md (З950, D1210–D1215). Texts: docs/product/texts/z950-challenges.md.
- Code: `packages/protocol/src/challenges.ts` (tables, goals, `challengeStatus`), `packages/server/src/match-room.ts`
  (`challenge`), `packages/bots/src/sim/challenges.ts` (difficulty), `packages/client/src/challenges/`.
- Similar implementation: the first game preset (#95).

## How it works

- `create('match', { protocolVersion, challenge })` is a message of its own; `CreateMatchOptions` is unchanged.
- The room seats the person first, settles the role pick, then replaces the state with the prepared table
  (`Match.prepare`). The journal could not replay that, so the match is never written: no `MatchWriter`, hence no
  statistics, awards, XP, league or past match. The routing row of the waiting room ends as `abandon`.
- The client reads the goal from the public state it already has. Once the goal is reached or missed it leaves, and the
  room closes at once.
- The tab and the device remember the match is a challenge (`rl.challengeMatch`), so the goal survives a reload and a
  return from a new tab; a return on another device shows an ordinary match without results.

## Difficulty

`pnpm --filter @rollisle/bots challenges 300` (bots 1.8.0, seeds fixed), share of runs that reach the goal:

| Challenge | Level | Bots | Presses anything | Newcomer with hints | Plays for the goal |
| --- | --- | --- | --- | --- | --- |
| `group` | easy | easy | 0 % | 8 % | 100 % |
| `build` | easy | easy | 0 % | 8 % | 86 % |
| `debt` | medium | intermediate | 0 % | 25 % | 64 % |
| `behind` | medium | intermediate | 8 % | 26 % | 45 % |
| `duel` | hard | medium | 0.3 % | 27 % | 29 % |
| `underdog` | hard | medium | 0.7 % | 21 % | 27 % |

The newcomer follows the hints of an ordinary match and knows nothing of the goal, so for the easy ones the last column
is the one that says how hard it is to a person who has read it. The players are stand-ins: real numbers need real
people. A change of a bot level that challenges use needs this table again; `sim/challenges.test.ts` only catches a
large shift.

## Must not change

- Rules, `CreateMatchOptions`, ordinary matches and their bots.

## How to verify

- `pnpm --filter @rollisle/protocol test`, `pnpm --filter @rollisle/bots exec vitest run src/sim/challenges.test.ts`
- `pnpm --filter @rollisle/server exec vitest run src/match-room.challenge.test.ts`
- `pnpm --filter @rollisle/client e2e e2e-scripted/challenges.e2e.ts`

## Risks

- A server restart ends a running challenge. It is short and can be started again.
- One more solo room per player counts towards MATCH_CAPACITY, as any match against bots does.
