# 980. Play against bots without internet

## Goal

A player who has opened the game before can open it without a network and play a match with bots or a challenge
(З950). The engine and the bots run on the device. With a network everything stays as it is.

## Can the room's logic run on the device?

Yes. What a match needs besides Colyseus already sat in modules with an injected clock and randomness: `match.ts`,
`timers.ts`, `room-bots.ts`, `outbound.ts`, `deal.ts`, `trade-gate.ts`, `random.ts`. They move to `packages/table`; the
server keeps files of the same names that re-export them. The only new logic is a thin orchestrator for one person and
bots (`device.ts`, about 250 lines): the server's `match-room.ts` stays untouched, because it is tied to seats, rejoins,
storage and substitutes, none of which a match on the device has. So the rules, timers, bots and what a seat may see
have one copy; the order in which they are called exists twice, and a test plays the same script through both.

## Decisions

- **Same messages.** The device match sends the client the messages of protocol 8, through the handlers of a room. The
  protocol does not change.
- **No reward (D1240).** A match without the server gives no XP, rewards, league or statistics: it could be faked. The
  player reads that before the start.
- **No timers (D1241).** One person at the table; the match waits, and stands still while the tab is hidden.
- **Randomness (D1242).** `crypto.getRandomValues` with rejection sampling, never `Math.random`. The rule «only
  crypto.randomInt on the server» holds for every match the server counts.
- **Saved on the device only (D1243).** State, timers and how the table was set, after every change. Dropped when the
  match ends, the player leaves, or `ENGINE_VERSION` differs. Nothing goes to the server.
- **Where it shows (D1244).** Only when the browser is offline, the server did not answer or has no room, or an
  unfinished device match exists.
- **Opening without a network (D1245).** The service worker asks the network first, always. The copy is used only when
  the network fails, so a new version is never held back.
- **Left out of the first version:** hints, rematch vote, story and replay of the match, first game.

## Steps

1. `packages/table`, no change in behaviour.
2. The device match and its link to the client, no visible button.
3. The service worker opens the game without a network.
4. The hub: button, warning, «Продовжити», texts UK and EN.

## Must not change

Rules and `ENGINE_VERSION`, protocol 8, online matches, the server's room, stored data, the first load (260 KB).

## How to verify

`pnpm --filter @rollisle/table test`, the server's tests, `pnpm --filter @rollisle/client e2e` with the network off,
`pnpm --filter @rollisle/client budget`.
