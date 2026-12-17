# 63 · Server: persist journal and snapshot per action

Issue #63 (stage B). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
Every action the room applies is written to the journal together with the new snapshot in one transaction, in seq order, without delaying the reply to the client. A Neon outage up to 5 min is buffered; after that the match pauses and new matches don't start.

## Context
- Spec: §16 «Стан партії» (D82, D123), «Відновлення» (D81 optimistic locking), D91 (without Neon matches continue in memory, new ones don't start), D167 (after a crash the client rolls back to the journal state), D164.
- ADR 0003 §4 (journal entry), ADR 0006 §3 «persist before broadcast».
- Schema and repo: #62 (`matches`, `journal`, `snapshots`, `appendAction`).
- Code: `packages/server/src/match.ts` (`Match.apply` pushes to `entries`; `drainEvents`), `match-room.ts` (`onAction`, `fireDue`, `afterChange`, `start`), `timers.ts` (`RoomTimers`), `room-bots.ts`.

## Decisions
1. **Reply first, write behind** (D123, normative): the room answers `accepted` and broadcasts state at once; the write is queued. This supersedes ADR 0006 §3 for production; D167 covers the gap: after a crash, clients resync to the last persisted seq (#64). This PR adds an «Amended» line to ADR 0006 §3.
2. **One writer per match** (прийнято за дорученням Pasha): `MatchWriter` holds a FIFO of pending entries and runs one transaction at a time. Each transaction writes one or more consecutive entries (batching allowed while a previous write is in flight) plus one snapshot at the last of them.
3. **Optimistic lock** (D81): the transaction runs `UPDATE matches SET last_seq = :last WHERE id = :id AND last_seq = :first - 1 AND owner_machine = :me`; zero rows = conflict. On conflict the machine has lost the match: the room stops writing, closes every socket with the new close code `MOVED_CLOSE_CODE` (4105, protocol), disposes, and logs an error. The `journal` primary key is a second guard.
4. **Room snapshot** (прийнято за дорученням Pasha): `snapshots.room` holds `RoomSnapshot`, a versioned plain object the room needs to resume that the engine does not hold: `{ v: 1, clockMs, auctionsSeen, trades: [offerId, msLeft][], turnCharge, zapas (#66), disconnect budgets (#67), substitute flags (#67), pause totals (#68) }`. Each later task adds its own fields with a default so older snapshots still load. Absolute deadlines are not stored: #64 restarts decision timers with their full duration (D81).
5. **Buffer and pause** (D123, D91): on a write error the writer retries with backoff 0.5 s → 1 → 2 → 4 → 8 s (cap 8 s) and keeps queueing. If the oldest unwritten entry is older than `STORAGE_PAUSE_MS = 5 min`, the match pauses: no timer or bot fires, the clock stands, every player action is rejected with the new reject code `STORAGE_PAUSED`, clients get notice `{ kind: 'storagePause' }` and show `ui.banner.serverRestore` («Сервер оновлюється, годинник стоїть», texts-v1). When the queue drains, the match resumes with decision timers restarted at full duration (same rule as recovery, D81) and notice `{ kind: 'resumed' }`.
6. **New matches** (D91, D123): while any writer of this process is degraded (unwritten entry older than 10 s) or the last DB health check failed, `create` and code joins answer `ServerError(503, 'storage unavailable')`; the client shows `ui.reject.serverError`. Existing matches keep running.
7. **Memory bound**: a paused match keeps its queue in memory; there is no disk spill. With one machine and ≤ a few hundred matches this is a few MB.

## Acceptance criteria
- [ ] `Match` emits each journaled entry (system steps, bot moves and timeouts included) to a `MatchWriter`; the writer persists entries strictly in seq order, one transaction at a time, with the snapshot of the last entry of the batch.
- [ ] `start()` creates the `matches` row (`status = playing`, `engine_version`, `server_build`, `protocol_version`, settings) and `match_seats` before the first journal row; room creation writes the `waiting` row with the code (#62 decision 4).
- [ ] The `accepted` reply and the state broadcast don't wait for the DB: a test with a writer whose transaction never resolves still gets `accepted` and the new `state`.
- [ ] Optimistic lock: a test where another «machine» bumps `last_seq` or `owner_machine` makes the next write fail with a conflict; the room closes sockets with 4105 and writes nothing more.
- [ ] Buffer: a fake DB that fails for 4 min then recovers loses nothing and the match never pauses; one that fails for 5 min + 1 s pauses the match (timers and bots stop, actions rejected with `STORAGE_PAUSED`, notice sent), then resumes and persists the whole queue in order when the DB is back. Time is driven through the injected `MatchRoom.now` and a fake clock, not real waits.
- [ ] While degraded, `create` and `join` by code fail with 503; `joinById` rejoin of a running match still works.
- [ ] Replay test: after a match finishes, `replay(journal from DB)` deep-equals the room's final `MatchState`, and every stored snapshot equals `replay` up to its seq (checked on a sample of seqs).
- [ ] Protocol (extra care, bump `PROTOCOL_VERSION`): `MOVED_CLOSE_CODE = 4105`, reject code `STORAGE_PAUSED`, notices `storagePause` and `resumed`; schemas and the client's message handling updated; texts keys reused, none invented.
- [ ] Metrics hooks for #74 exist as plain counters/gauges in `packages/server/src/metrics.ts` (journal write latency, queue depth, oldest unwritten age); no exporter yet.

## Must not change
- Engine rules and golden replays; the journal entry shape of ADR 0003 §4.
- Idempotency of client action ids (D18, D57): dedup stays in memory per match; after a recovery it is rebuilt from `journal.client_action_id` (#64).
- Spectator projection: nothing new reaches clients except the notices above.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/protocol test && pnpm --filter @rollisle/client test
```

## Risks
- Reply-before-write means an action a client saw can be lost on `kill -9` (≤ one in-flight transaction, normally a few ms). Accepted by D123/D167; #64 makes the client roll back cleanly.
- A slow DB grows the queue: the 10 s «degraded» threshold stops new matches long before memory matters.
- Snapshot JSON of the full state on every action: measure size and write latency in the test and record them in the PR; if p95 write > 50 ms on Neon, batching (decision 2) already absorbs it.

## Depends on
#62.
