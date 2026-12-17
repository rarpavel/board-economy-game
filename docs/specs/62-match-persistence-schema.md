# 62 · DB schema: matches, seats, journal, snapshots

Issue #62 (stage B). Spec status: agent-ready, 17.12.2026. Decisions marked **(прийнято за дорученням Pasha)** were taken by Claude on Pasha's standing delegation (spec header, msg 17.12 08:00); a later change needs only a PR, not a rules change list.

## Goal
Postgres tables (Drizzle + Neon) that hold match ownership, the append-only action journal, the latest snapshot and the seat → user link, so that #63 can persist every action and #64 can rebuild a match after a restart.

## Context
- Spec: docs/product/spec.md §16 «Стан партії», «Відновлення партії» (D81, D82, D91, D123, D164, D167), §16а (D90: journal holds seatId only, seat → userId separate, account deletion nulls it), D93 (journal kept 30 days, retention job is #122, stage D).
- ADR: docs/adr/0001-stack.md (Neon, Drizzle), 0003-action-protocol.md §4 (journal entry shape), 0006-match-recovery-after-restart.md (roomId = matchId, our seat token, rebuild on boot).
- Code today: `packages/server/src/match.ts` (`JournalEntry {seq, actor, clientActionId?, action}`, `replay()`), `lobby.ts` (seat token, only its sha256 is kept), `match-room.ts` (`roomId = randomUUID()`), `timers.ts` (room-side timing state). No DB code and no `drizzle-orm` / `pg` dependency yet.
- Engine has no version constant yet: `packages/engine/package.json` is `0.0.0`.

## Decisions
1. **Driver** (прийнято за дорученням Pasha): `drizzle-orm` with `pg` (node-postgres `Pool`) against Neon's pooled connection string. The server is a long-lived Node process on Fly, so the HTTP/WebSocket serverless driver brings nothing. `drizzle-kit` generates SQL migrations into `packages/server/migrations/` (committed, never edited after merge; the protected-edit hook already blocks edits under any `migrations/` folder). Check current Drizzle and pg APIs with Context7 before writing code; pin exact versions (no `^`).
2. **One latest snapshot per match, not one row per action** (прийнято за дорученням Pasha). D82 says «snapshot після кожної дії»; the snapshot is rewritten (upsert) in the same transaction as each journal row. Keeping every snapshot would cost ~10–16 KB × ~1 000 actions per match; any earlier state is `replay(journal[0..seq])`.
3. **Engine version** (прийнято за дорученням Pasha): `@rollisle/engine` exports `ENGINE_VERSION` (string, starts at `'1.0.0'`), bumped by hand in any PR that changes rule behaviour (engine-draft, golden replays). `matches.engine_version` stores it; `matches.server_build` stores the git SHA of the image (env `SERVER_BUILD`, `'dev'` locally). A dispute replay checks out `server_build` (D82, D217).
4. **Waiting rooms are not persisted beyond a routing row** (прийнято за дорученням Pasha): a match row is created at room creation with `status = 'waiting'` and its `code`, so any machine can route a code join (#72); lobby members are not stored. A restart during the 30-min waiting room loses it (clients see «room expired»); deploys don't restart machines with live rooms (#72).

## Schema (`packages/server/src/db/schema.ts`)
| Table | Columns | Notes |
| --- | --- | --- |
| `matches` | `id uuid pk` (= Colyseus roomId), `code text null` (6 chars, D86), `status` enum `waiting \| playing \| paused \| finished \| abandoned`, `owner_machine text not null`, `lease_until timestamptz not null`, `last_seq int not null default 0`, `engine_version text not null`, `server_build text not null`, `protocol_version int not null`, `seats smallint not null`, `settings jsonb not null` (host settings as sent, validated by protocol), `created_at`, `started_at null`, `finished_at null` | partial unique index on `code where status = 'waiting'`; index on `(status, owner_machine)` and `(status, lease_until)` |
| `match_seats` | `match_id uuid fk → matches on delete cascade`, `seat smallint`, `user_id text null` (fk → Better Auth `user.id` once #69 lands, `on delete set null`; plain column until then), `token_hash text null` (sha256 of the seat token, ADR 0006), `bot_level text null` (`easy \| intermediate \| medium` for bot seats), `turns_total int not null default 0`, `turns_substituted int not null default 0` (for XP D176 later, filled by #67) | pk `(match_id, seat)`; written once at the start, counters at the end |
| `journal` | `match_id uuid fk`, `seq int`, `actor smallint null` (null = system), `client_action_id uuid null`, `action jsonb not null` (merged action exactly as applied, ADR 0003 §4), `at timestamptz not null default now()` | pk `(match_id, seq)`; a trigger rejects `UPDATE` (append-only); `DELETE` stays possible for the retention job (#122) |
| `snapshots` | `match_id uuid pk fk`, `seq int not null`, `state jsonb not null` (full server-side `MatchState`), `room jsonb not null` (`RoomSnapshot`, see #63/#66), `written_at timestamptz` | upserted with every journal row |

- No user ids, nicks or IPs in `journal`, `snapshots` or `matches` (D90, engine-draft §6 inv. 8). `SYS_START.seatOrder` stays the opaque `human-N` / `bot-N` refs it is today.
- `jsonb` holds integers only (money is integer, D1); `action` and `state` are validated on read by the existing engine types plus a Zod schema of the journal entry in `packages/server` (not in protocol: it is not a room message).

## Acceptance criteria
- [ ] `packages/server/src/db/schema.ts` defines the 4 tables above with Drizzle; `pnpm --filter @rollisle/server db:generate` produces the first migration in `packages/server/migrations/`; `db:migrate` applies it.
- [ ] `ENGINE_VERSION` is exported from `@rollisle/engine` with a test that it is a semver string; AGENTS.md › Gotchas gains one line: «bump ENGINE_VERSION in any PR that changes rule behaviour».
- [ ] A repository module `packages/server/src/db/matches-repo.ts` with typed functions used by #63/#64: `createMatch`, `startMatch(seats)`, `appendActions(matchId, machineId, expectedSeq, entries, snapshot)` (one transaction for one or more consecutive entries, see #63), `claimMatch` (lease takeover, #64), `loadForRecovery(matchId)`, `listRecoverable(machineId, now)`, `renewLeases(machineId, now)`, `finishMatch`. No SQL outside this folder.
- [ ] The journal trigger rejects `UPDATE` (test).
- [ ] Tests run against a real Postgres: CI job `db` with a `postgres:17` service container runs the migrations and the repo tests; locally `docker compose -f packages/server/docker-compose.test.yml up` (file added here). Unit tests that don't need SQL keep running without a DB.
- [ ] Round trip test: a match played in memory by `Match` (scripted `Rng` from `rng.test-util.ts`) is written action by action, then `replay(loadJournal())` deep-equals the in-memory state and equals the stored snapshot.
- [ ] `match_seats.user_id` and `token_hash` are never read into `journal` or `snapshots` (test greps the stored JSON for the seat token hash and a sample user id).
- [ ] `DATABASE_URL` comes only from the environment; no connection string in code, tests use the service container URL.

## Must not change
- Engine rules, golden replays, committed tests, `tools/reference-engine`.
- Protocol messages (this task adds no room message).
- Room behaviour: the room keeps working in memory without a DB until #63 wires it in.

## How to verify
```
pnpm install
pnpm lint && pnpm typecheck
docker compose -f packages/server/docker-compose.test.yml up -d
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server db:migrate
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm test
```

## Risks
- New dependencies (`drizzle-orm`, `drizzle-kit`, `pg`, `@types/pg`): extra care per AGENTS.md; give the reason in the PR. Neon pooled connections (PgBouncer, transaction mode) don't keep session state: no `SET`, no advisory session locks, no `LISTEN`.
- Snapshot size: `state` is the full server-side state (deck order included); it never leaves the server. Keep it out of logs and Sentry (#74).
- The schema is reviewed by the reviewer subagent and the AI review instead of Pasha (process change 17.12: Pasha is not involved in routine reviews).

## Depends on
#61 (gate A) only for the order of stages; technically none.
