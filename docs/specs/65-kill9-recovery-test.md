# 65 · CI test: kill -9 during auction, debt and open trade does not lose the match

Issue #65 (stage B gate). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
The stage B criterion «рестарт машини не губить партію» (spec §16в step 3, D81) as an automated end-to-end test in CI: a real server process with a real Postgres is killed with SIGKILL in the middle of an auction, a debt and an open trade offer; after the restart the match continues from the journal and the clients reconnect.

## Context
- Spec: §16 «Відновлення партії» (D81: «тест kill -9 посеред аукціону, боргу, обміну в CI»), D167.
- Builds on #62 (schema), #63 (writer), #64 (boot restore, SIGTERM, client rejoin).
- Code: `packages/server/src/main.ts` (process entry), `match.ts` (`Match`, `replay`), `rng.test-util.ts` (scripted `Rng`), `@colyseus/sdk` (already a dev dependency of the server), the spike runner `packages/server/spike/colyseus-reconnect/run.ts` (spawns and kills a server process; reuse its approach, not its code).

## Decisions
1. **Deterministic start state** (прийнято за дорученням Pasha): the room uses `crypto.randomInt`, so the test does not try to reach an auction by playing random dice. A fixture builder (`packages/server/test/e2e/fixtures.ts`) plays a match in memory with the scripted `Rng` and scripted intents until the target state, then writes `matches`, `match_seats` (with seat token hashes), `journal` and `snapshots` rows through the #62 repo, owned by the test machine id. The server process then boots, restores it (#64) and the scenario continues live with real randomness.
2. **Three scenarios**, each target state checked by the fixture before writing:
   - **Auction**: top interrupt `auction`, one bid placed, two seats still eligible.
   - **Debt**: top interrupt `debt`, the debtor has properties to mortgage (so both `DEBT_PAY` after mortgage and the timeout default are possible).
   - **Open trade**: one `TRADE_OFFER` open from seat 0 to seat 1, no interrupt.
3. **Kill points**: in each scenario the test sends one live action (a bid; a `MORTGAGE`; a `TRADE_ACCEPT` race is avoided by sending `TRADE_COUNTER`), waits for `accepted`, then `kill -9` at once (inside the write-behind window) and, in a second run of the same scenario, after the DB shows the new seq. Both must recover; the first may lose the last action (D123/D167), the second must not.
4. **Process control**: the test spawns `node packages/server/src/main.ts` with `DATABASE_URL`, `PORT` (random free port) and `FLY_MACHINE_ID=test-machine`, waits for a readiness line on stdout, kills with `SIGKILL`, spawns again with the same env.

## Acceptance criteria
- [ ] `pnpm --filter @rollisle/server test:kill9` runs the 3 scenarios × 2 kill points; each scenario uses 2–3 `@colyseus/sdk` clients rejoining with `joinById(matchId, { seatToken })` (or the session of #69 once merged; the test supports whichever the room accepts).
- [ ] After the restart, for every client: the projected state equals `project(replay(journal from DB), viewer)`; `state.seq` equals `matches.last_seq`; for the «after persisted» kill point it equals the seq of the last accepted action.
- [ ] The match continues: auction — another bid is accepted and the auction closes (`SYS_AUCTION_CLOSE` by timer, timer shortened via the test env `ROOM_TIME_SCALE`, see risks); debt — the debtor pays or the debt timer applies auto-liquidation; trade — the counter-offer can be accepted and the trade completes, and its TTL kept counting from the snapshot.
- [ ] No duplicate journal rows, no gaps in seq, money invariant holds over the whole journal (engine-draft §6 inv. 1).
- [ ] A new CI job `recovery` in `.github/workflows/ci.yml` with a `postgres:17` service runs `test:kill9`; it is added to the `workflows:`/checks list that `.github/workflows/auto-merge.yml` waits for. Runtime target ≤ 4 min.
- [ ] Flakiness guard: the job runs the suite 3 times in a row in the PR that adds it (log in the PR); afterwards once per CI run.

## Must not change
- Production code paths only for testability: the time scale knob and the readiness log line are the only additions to `main.ts`, and the scale is refused when `NODE_ENV=production`.
- Engine, golden replays, committed tests.

## How to verify
```
docker compose -f packages/server/docker-compose.test.yml up -d
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test:kill9
```

## Risks
- Real timers make the test slow: `ROOM_TIME_SCALE` (e.g. 0.1) multiplies every room duration in `RoomTimers`/`RoomBots`, read once at boot, forbidden in production. It must not change what is journaled, only when.
- Port reuse after `SIGKILL` on CI: use a new random port per spawn and pass it to the clients.
- The «immediate» kill point is inherently racy (the write may or may not land): the assertion accepts either seq N−1 or N, but never a state that is not a journal prefix.

## Depends on
#64.
