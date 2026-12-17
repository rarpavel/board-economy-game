# 0006. Match recovery after a server restart: our seat tokens, not Colyseus reconnection

- Status: Accepted 17.12.2026 (spike #9, MVP step 1, D189)
- Context: spec v9 §16 (D81 recovery), §16в step 1 (D189), [0001](0001-stack.md), [0003](0003-action-protocol.md)

## Question
Can a client rejoin the same match by matchId and session after the server process is killed (`kill -9`) and restarted?

## Answer
**Yes, on Colyseus 0.18, but not through Colyseus's own reconnection.** We keep the match in our storage and rebuild the room under the same id.

Measured with `pnpm --filter @rollisle/server spike:reconnect` (code in `packages/server/spike/colyseus-reconnect/`), 4 runs in a row of the final version, all green:

| Check | Result |
| --- | --- |
| Invalid message (`amount: 1.5`) | rejected by the Zod schema, socket stays open, next action applies |
| Same seat token from a second socket while the first is still open | new socket gets the seat, old one is closed |
| 2 clients play 3 actions, `kill -9` the server | both sockets drop |
| Native `client.reconnect(reconnectionToken)` after restart | **fails**: `reconnection token invalid or expired` |
| `client.joinById(matchId, { seatToken })` after restart | works, same seat, same state (seq 3) |
| Next action after restart | applied, both clients see seq 4 |
| `joinById` with a forged seat token while a seat is free | refused by our seat check (`unknown seat token`) |

Versions tested: `@colyseus/core` 0.18.30, `@colyseus/ws-transport` 0.18.5, `@colyseus/schema` 5.0.53, `@colyseus/sdk` 0.18.10, `zod` 4.6.7, Node 22.23. The `colyseus` meta package is 0.18.12 at this date; we depend on the core packages directly so monitor, playground, auth and Redis packages are not installed until needed.

## Decision
1. **roomId = matchId.** `onCreate` sets `this.roomId = options.matchId` (allowed only in `onCreate`). Clients always find a match with `joinById(matchId)`.
2. **Seat token is ours.** On the first join the room issues a random seat token (32 bytes) and stores only its sha256 in the match record. Rejoin = `joinById(matchId, { seatToken })`; the newest connection for a seat wins and the old socket is closed. For that, `maxClients` is twice the seat count (room for one half-open socket per seat, the usual mobile case) and the seat limit is enforced in `onJoin`; with `maxClients` = seats Colyseus answers `room is locked` before our code runs. In production the seat is bound to the account session (Better Auth), and the token is the fallback for guests (D81 "matchId + session").
3. **Persist before broadcast.** Every accepted action is written (spike: temp file + rename; production: journal + snapshot in one transaction, D82, D217) before the new state is sent. An action that a client saw survives `kill -9`.
   - **Amended 17.12.2026 (#63, D123):** in production the room replies and broadcasts first and writes behind (`MatchWriter`: journal rows + snapshot in one transaction, in seq order). An action a client saw can be lost on `kill -9` (at most the in-flight transaction); after a restart clients roll back to the last persisted seq (D167, #64). A storage outage is buffered for 5 min, then the match pauses until it drains.
4. **Rebuild on boot.** At start the server creates a room for every unfinished match it owns, before taking traffic. In the spike `listen()` comes first, so a client can get `room not found` for a few ms: the client retries `joinById` with backoff on `MATCHMAKE_INVALID_ROOM_ID` (spec D81 client flow).
5. **`autoDispose = false`** on match rooms: the room must outlive all sockets during a reconnect window; the room disposes itself when the match ends or is abandoned.
6. **Colyseus reconnection stays for short drops.** Within one process, `onDrop` + `allowReconnection(client, seconds)` and the SDK's automatic retry handle Wi-Fi blips without a new join. After a restart the SDK's retry fails; the client then falls back to `joinById(matchId, { seatToken })`.

## Colyseus 0.18 API notes
- **Reconnection** lives only in the room's memory (`_reconnections`, keyed by reconnection token). A new process knows none of them, so `client.reconnect()` cannot work after a crash.
- **devMode** (`onCacheRoom` / `onRestoreRoom`, `.devmode.json`) caches rooms only during graceful shutdown or hot reload. It does nothing on `kill -9` or OOM and is not for production.
- **Server-side lifecycle**: `onJoin` → `onDrop(client, code)` (call `allowReconnection(client, seconds | 'manual')` here) → `onReconnect(client)` or `onLeave(client, code)`.
- **Client SDK**: `room.reconnection` (enabled, maxRetries, minDelay, maxDelay, backoff, buffered messages) controls auto-retry; `room.onDrop`, `room.onReconnect`, `room.onLeave` fire for the three outcomes.
- **Seat reservation**: matchmaking is an HTTP call that reserves a seat, then the WebSocket claims it. Default reservation is 15 s (`seatReservationTimeout`, env `COLYSEUS_SEAT_RESERVATION_TIME`). The `onAuth` / `onJoin` throw (`ServerError`) is what refuses a join.
- **Message validation**: `onMessage(type, schema, handler)` accepts any Standard Schema (Zod 4 works), but on a validation failure Colyseus closes the client's socket (`CloseCode.WITH_ERROR`). AGENTS.md wants a rejected action instead, so we call `schema.safeParse` inside the handler and reply with a rejection. Throws inside a handler are logged by Colyseus and do not crash the process.
- **Multi-process**: rooms are found through the driver and seats are reserved on the owning process over presence IPC (`@colyseus/redis-driver`, `@colyseus/redis-presence`). The room listing carries `publicAddress` per process.

## Routing on Fly.io (before the second machine, D189)
Not tested in the spike (one machine at launch). Plan:
- `matches` row holds owner machine id and a 10 s lease (D81). The matchmaking HTTP request and the WebSocket upgrade both carry `matchId`; a machine that does not own the match answers with the `fly-replay: instance=<machine_id>` header so Fly's proxy replays the request on the owner. fly-replay needs the HTTP handler and requests under 1 MB, both true for these requests.
- If the owner is gone (lease expired), the receiving machine takes the lease, rebuilds the room from the snapshot (step 4) and serves the join itself.
- Redis presence and driver are switched on together with the second machine.

## Consequences
- Recovery does not depend on Colyseus internals; upgrading Colyseus does not touch the match record.
- Clients need two paths: SDK auto-reconnect for short drops, `joinById` fallback after a restart. Both are covered by the D81 CI test ("kill -9 during auction, debt, trade") in MVP step 3.
- Spike code is a throwaway reference; the production room (step 3) uses the engine, the journal table and Zod schemas.
