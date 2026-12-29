# 970. Advice after a match

## Goal

After a match the player can open up to four pieces of advice on their own decisions: when, what happened, what the
hard bot does and why. Wrong advice is worse than none, so each kind had to prove itself in the simulator.

## Context

- Spec: docs/product/changes/z970-match-advice.md (З970, D1230–D1235). Texts: docs/product/texts/z970-match-advice.md.
- Code: `packages/bots/src/advice.ts` (`findAdvice`), `packages/bots/src/sim/advice.ts` (the check),
  `packages/client/src/advice/`, `ownMoves` in `packages/server/src/meta/match-replay.ts`.
- Built on the replay of a past match (З790) and the expert bot with its characters (З900, З901).

## How it works

- The card asks for nothing until the tap. Then it loads the replay (`GET …/replay`) and `AdviceList.tsx`, the only
  client file that may import bots, and only `@rollisle/bots/advice` (ESLint holds both).
- `findAdvice` walks the frames, follows each turn's events and asks the three characters of the expert bot at the
  player's own decisions (`own`). It gives way to the screen every six frames.
- Everything it reads is the projection of the player's seat, so it cannot show what they could not see.
- `own` comes from the server: the seat's journal entries that the person sent. A timeout has no client action id; a
  move of a bot, the substitute included, has one of UUID version 8 (`packages/server/src/bot-action-id.ts`). In a
  journal older than that mark, a player whom the substitute replaced gets no advice.

| Kind | Given when | Not given |
| --- | --- | --- |
| `build` | 3 or more own turns in a row end with a full group, and every character would build | last round |
| `offer` | 4 or more own turns in a row start without asking for the last piece, and every character would offer cash | duel, last round |
| `lots` | 2 or more free cells every character would take go to rivals, 60 or more below their prices in total | last round, after a trade in the same turn |

## Is it worth following

`pnpm --filter @rollisle/bots advice 560 40 <seed>`, seeds 101–104, bots 1.8.0: 1351 matches of nine models of a
person (from one who never builds to the bots themselves) against bots of every level. From the first advised turn the
rest of the match was played 40 times without the advice and 40 times with it. Mean gain, 95 % interval:

| Kind | Pieces | Chance to win, pp | Share of all capital, pp | Surely helps | Surely harms |
| --- | --- | --- | --- | --- | --- |
| `build` | 192 | +14.0 ± 3.1 | +6.2 ± 1.2 | 111 | 0 |
| `offer` | 191 | +14.3 ± 3.7 | +5.7 ± 1.3 | 80 | 7 |
| `lots` | 65 | +7.7 ± 2.3 | +4.6 ± 1.0 | 29 | 0 |
| all | 448 | +13.2 ± 2.1 | +5.7 ± 0.8 | 220 | 7 |

«Surely» is two standard errors of the share within one piece of advice; about 2 % would land on either side by chance
alone. Against expert bots the gain is smaller (+3.6 ± 2.4 pp to win). The run used no floor for `lots`; those with less
than 60 saved gained least, so the floor was added after it and the table shows the rest.

Tried and left out, because the gain was not there: a single move that differs from the bot's, «you should not have
accepted this trade» (63 pieces, −0.9 ± 1.2 pp to win), pledging cells to build, offers in a duel.

Strong play gets almost none: the model that plays as the medium bot had advice in 2 of 156 matches, the expert in 3
of 156. The people are models, not players; real numbers need real matches.

## Must not change

- Rules, protocol 8, stored data; nothing new is sent to the server.
- The first load: the bots' code is a file of its own (56 KB before compression).

## How to verify

- `pnpm --filter @rollisle/bots exec vitest run src/advice.test.ts`
- `pnpm --filter @rollisle/server exec vitest run src/meta/match-replay.own.test.ts src/match-room.bot-moves.test.ts`
- `pnpm --filter @rollisle/client exec vitest run src/advice`, `pnpm --filter @rollisle/client e2e:db match-advice`

## Risks

- A change of the expert bot or of the rules needs the table again; the unit tests only check that the advice is true
  to the match, not that it still pays.
- A replay counts towards 30 an hour (З790); advice and watching the same match ask for it separately.
