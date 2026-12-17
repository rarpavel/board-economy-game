# Spike #9: Colyseus room recovery after kill -9

Throwaway reference for [ADR 0006](../../../../docs/adr/0006-match-recovery-after-restart.md). Not the production room: no engine, no journal table, no projection.

- `match-room.ts`: room with roomId = matchId, state written to a JSON file on every action, seat tokens (sha256 stored).
- `server.ts`: Colyseus server that rebuilds every match found in `SNAPSHOT_DIR` at boot.
- `run.ts`: starts the server, connects 2 clients, plays, `kill -9`, restarts, checks native reconnect and `joinById(matchId, { seatToken })`.

Run: `pnpm --filter @rollisle/server spike:reconnect` (exit 0 and `RESULT: yes` = recovery works).

Needs Node 22.18+ (runs `.ts` files through Node's built-in type stripping). Snapshots go to a temp dir; `server.ts` alone uses `SNAPSHOT_DIR` or `$TMPDIR/rollisle-spike-snapshots`.
