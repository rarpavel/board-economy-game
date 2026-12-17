# 64 · Server: match recovery (lease, SIGTERM, SERVER_MOVING, rejoin by matchId)

Issue #64 (stage B). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
A machine that restarts (crash, `kill -9`, Fly restart, SIGTERM) rebuilds every unfinished match it owns from the DB before taking traffic; players come back by matchId and their session/seat token and continue from the last persisted action.

## Context
- Spec: §16 «Відновлення партії» (D81), D91, D164, D167 (client rolls back to the journal state after a crash), D189 (lease, fly-replay and Redis presence switch on before the second machine; journal, snapshot and recovery are needed now).
- engine-draft §5 «Відновлення»: after a restart the step timer starts with its full duration; «Ліміт партії»: the clock stands during recovery.
- ADR 0006 (roomId = matchId, our seat token, rebuild on boot, `autoDispose = false`, client falls back to `joinById` with backoff on `MATCHMAKE_INVALID_ROOM_ID`).
- Code: `packages/server/src/main.ts`, `server.ts`, `match-room.ts` (`onCreate`, `parseJoin`, `onDrop`, `bind`), `lobby.ts` (token hashes in memory), `packages/client/src/net/connection.ts` (`StoredSeat`, `rejoin`), the spike in `packages/server/spike/colyseus-reconnect/`.
- Missing mockups B7 «Нові партії не стартують» and B8 «Примусове оновлення клієнта» (docs/design/missing-screens.md): stage B builds them grey from design-system components and texts-v1, like stage A **(прийнято за дорученням Pasha)**; the final look comes with the game screen in stage C (#92).

## Decisions
1. **Machine id**: `FLY_MACHINE_ID` env, `'local'` when unset. Lease: the owner renews `lease_until = now() + 10 s` every 3 s for all its live matches in one `UPDATE` (D81). Before the second machine nobody else claims; the claim code still checks the lease so #72 can use it.
2. **Boot order** (ADR 0006 §4, fixes the spike's listen-first gap): run migrations check → `listRecoverable(me)` (status `playing` or `paused`, and `owner = me` or `lease_until < now()`) → claim each (`UPDATE … SET owner_machine = me, lease_until = now()+10 s WHERE id = :id AND (owner_machine = me OR lease_until < now())`) → rebuild rooms → `listen()`.
3. **Rebuild**: `matchMaker.createRoom('match', { restore: matchId })`. `onCreate` accepts `restore` only if the id is in the module-level `pendingRestores` set filled by the boot code, so a client cannot send it. The room loads the snapshot and the journal tail after `snapshots.seq` (normally empty), rebuilds `Match` from the snapshot state plus that tail, rebuilds the dedup map from the last `DEDUP_PER_SEAT` `client_action_id`s per seat, rebuilds the lobby's seat → token hash / user id map from `match_seats`, and restores `RoomSnapshot` (#63).
4. **Engine version guard** (прийнято за дорученням Pasha): if `matches.engine_version !== ENGINE_VERSION`, the match is not resumed (no snapshot migration between engine versions in MVP, D164): status `abandoned`, error log + Sentry event (#74). #72 makes this unreachable in normal deploys.
5. **Timers after recovery** (D81, engine-draft §5): step, card choice, debt, role pick and auction timers start with their full duration (auction: base, cap base + 10 s); trade offers keep the time left in `RoomSnapshot`; the match clock and «Запас» continue from the snapshot (no downtime is charged); bots wait their normal delay. All humans count as disconnected until they rejoin, but the first 30 s after the room is rebuilt don't spend anyone's disconnect budget (#67) **(прийнято за дорученням Pasha)**.
6. **SIGTERM** (D81): stop accepting `create` and code joins (503); for each live match: stop timers and bots, flush its writer (#63), write a fresh snapshot with the current `RoomSnapshot`, send notice `{ kind: 'serverMoving' }`, close sockets with `SERVER_MOVING_CLOSE_CODE` (4104), set `lease_until = now()`; then exit 0. Waiting rooms close with `ROOM_EXPIRED_CLOSE_CODE`. The whole shutdown must finish within `kill_timeout` (set to 60 s in `fly.toml` by #72; Fly's maximum is 300 s).
7. **Client** (D167): on close 4104, or a network close the SDK could not reconnect, the client keeps `StoredSeat`, shows `ui.banner.serverRestore` and retries `joinById(matchId, …)` with backoff 0.5 → 1 → 2 → 4 → 8 s (cap 8 s) for up to 2 min, treating `MATCHMAKE_INVALID_ROOM_ID` and connection errors as retryable. On rejoin the `welcome` + `state` replace the local match state; queued animations for seq above the new `state.seq` are dropped (rollback), then play resumes. After 2 min it shows the existing «connection lost» state of stage A with a manual retry.
8. **Protocol** (extra care, bump `PROTOCOL_VERSION`): `SERVER_MOVING_CLOSE_CODE = 4104`, notice `serverMoving`, and `RestoreOptions` stays server-internal (not exported to the client).

## Acceptance criteria
- [ ] Boot rebuilds every recoverable match before `listen()`; a client that connects during boot gets the restored room, never `room not found` (test: restart with 3 live matches, join immediately).
- [ ] `restore` sent by a client in create options is rejected (400) because it is not in `pendingRestores`.
- [ ] After a restart the restored `MatchState` deep-equals `replay(journal)` from the DB, and each client's projected state after rejoin equals `project(replay(journal), viewer)`.
- [ ] Duplicate `clientActionId` sent before the restart and again after it gets the earlier answer and is not applied twice.
- [ ] Timer rule: a turn step that had 5 s left before the restart has the full step duration after it; the clock (`clockMs`) after the restart equals the snapshot's value at the moment the room is rebuilt; trade TTL continues from the snapshot.
- [ ] SIGTERM test (in process, fake `process.exit`): writers flushed, snapshot written, notice and close 4104 sent, lease released, exit within the budget; a second process then restores the same matches.
- [ ] Engine version mismatch marks the match `abandoned` and does not crash the boot.
- [ ] Lease renewal runs every 3 s and stops for matches that finished; finished matches get `status = finished`, `finished_at`, and the room disposes (`autoDispose` stays false until then).
- [ ] Client unit tests: backoff schedule, retry on `MATCHMAKE_INVALID_ROOM_ID`, rollback drops queued events above the new seq. Playwright e2e: restart the test server mid match; both tabs show the banner, reconnect and can act.
- [ ] Grey UI states B7/B8 from texts-v1 keys only (`ui.banner.serverRestore`; no new copy). If texts-v1 lacks a key for «new matches don't start» or «update the app», use `ui.reject.serverError` and list the missing key in the PR for the texts owner.

## Must not change
- Engine, golden replays, committed tests.
- Colyseus's own `allowReconnection` for short drops inside one process (ADR 0006 §6) stays as is.
- Spectators: after a restart they rejoin with `SpectateOptions` like before; they get no seat.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```
The `kill -9` end-to-end scenarios are #65.

## Risks
- Restoring many matches at boot delays `listen()`; measure with 200 matches in the test and record the time in the PR (target < 5 s).
- Fly may send SIGTERM twice or SIGKILL early (community reports); shutdown must be idempotent.
- Better Auth sessions (#69) change how a seat is proven; until #69 lands the seat token from `match_seats.token_hash` is the proof, afterwards both work (#69).

## Depends on
#63.
