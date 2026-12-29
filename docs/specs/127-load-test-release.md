# 127 · Load test at the release target

Issue #127 (stage E). Spec status: agent-ready, 17.12.2026; the measured run needs the staging app and Pasha's accounts (#71, #72), like #76. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Before the public web release, prove that the production setup (one Fly machine, Neon, the full HTTP + room path) holds the expected launch load with headroom, survives a spike, a deploy drain and a restart under that load, and record the number in the repo. #76 measured one machine's room capacity in stage B; this run checks the whole release build at the release target.

## Context
- Spec §16в step 8 (D213: «load-тест» in the release checklist), D189 (web release on one machine sized by the load test; lease, fly-replay and Redis presence only before a second machine), D186 (first thousand players from UA board-game communities; ad budget 0).
- Specs: #76 (tooling in `packages/server/load/`, step runner, pass criteria, `docs/adr/0008-capacity-of-one-machine.md`), #72 (staging app, drain deploy, `/healthz`), #74 (metrics and alerts), #64/ADR 0006 (recovery after restart), #69 (guest sign-in), #70 (rate limits, `LOAD_TEST_TOKEN` on staging only), #100 (analytics ingest), #111 (meta job after a match), #99 (invites), #119 (`GET /api/config`).
- Everything the beta (#125) added after #76 runs per match now: guest auth, hub API, analytics batches, meta jobs, invites. Those are what this run adds to the load.

## Decisions
1. **Release target** (прийнято за дорученням Pasha): **100 concurrent matches** (≈ 400 seats, half load clients, half room bots) on the production VM size. Derivation, kept in the report: first month ≤ 1 000 players (D186), DAU ≤ 30% → 300, peak hour ≤ 25% of DAU online → 75 people ≈ 25 matches; ×4 for a spike after a community post. If the beta (#125) shows a different DAU share or match length, the report recomputes the target with the same formula before the run.
2. **Scenario `release`** (extends the #76 load client): each load client does the full player path once per match: guest sign-in (#69) → `GET /api/me`, `GET /api/config` → create or join a room by code (one host creates, the other joins with the code; 1 in 5 rooms via an invite link of #99) → plays the match as in #76 → sends analytics batches as a consenting player (#100, ≤ 50 events per batch, the real client cadence) → results and hub calls (`GET /api/hub`, #116) → rematch in 1 of 3 matches. Matches use the 20-min short mode (D22) so a 2-h soak cycles each seat several times.
3. **Phases** (one staging run, production VM size and Neon compute of the release):
   | Phase | Load | Pass |
   | --- | --- | --- |
   | Ramp | 0 → 100 matches over 10 min | #76 per-step criteria at every 25 matches |
   | Soak | 100 matches for 2 h | #76 criteria hold throughout; memory growth < 10% between minute 30 and minute 120 |
   | Spike | +50 matches in 2 min on top of the soak | p95 action latency ≤ 250 ms, 0 non-game rejects; back to soak numbers within 5 min after the spike ends |
   | Deploy | a drain deploy (#72) during the soak | 0 matches lost; new rooms go to the new machine; old machine exits after its matches end |
   | Restart | `fly machine restart` of the live machine during the soak | 0 matches `abandoned`; every load client back in its seat (ADR 0006 path) with p95 ≤ 20 s from the kill |
4. **Extra pass criteria** beyond #76: HTTP API p95 ≤ 300 ms, measured on the server (Pasha, 29.12; the time with the generator's network is reported next to it), and 0 responses 5xx; Neon connections ≤ 80% of the pool; meta job queue drained within 60 s of each match end; analytics ingest p95 ≤ 300 ms; Sentry receives 0 new error issues during the run (the staging DSN).
5. **If the target fails**: first a bigger VM from `ops/budget.json` `allowedVmSizes` (#73). If that is not enough, or the size is outside the budget, stop: a second machine needs the D189 lease, fly-replay and Redis presence, which is new work and new money; the report goes to Pasha with the numbers and the options (money decision).
6. **Artifacts**: `docs/ops/release-capacity.md` (target derivation, setup, per-phase table, bottleneck, chosen VM and Neon size, date, commit) and an update of ADR 0008's numbers with a link. Re-run rule: before any change of VM size, after a change of journal writes or snapshot size, and after a 20% engine slowdown in the bench (as #76).

## Acceptance criteria
- [ ] `pnpm --filter @rollisle/server load:release --phases ramp,soak,spike,deploy,restart` drives the scenario of decision 2 and writes the JSON + Markdown report per phase.
- [ ] A CI smoke of the `release` scenario (5 matches, 3 min, local server + Postgres) runs in the existing load smoke job and fails on any non-game reject, 5xx or lost match.
- [ ] Load clients use `crypto.randomInt`, never `Math.random`; they talk only to the public HTTP/room protocol plus internal `/metrics`.
- [ ] Measured run on staging: all five phases pass (or decision 5 applies and is reported); `docs/ops/release-capacity.md` and ADR 0008 updated in the same PR.
- [ ] `fly.toml` VM size and `ops/budget.json` match the size chosen in the report.

## Must not change
- Server, client and engine behaviour; rate limits in production (the bypass exists on staging only).
- Committed tests, golden replays, applied migrations.

## How to verify
```
pnpm lint && pnpm typecheck && pnpm test
DATABASE_URL=… pnpm --filter @rollisle/server load:smoke --scenario release
LOAD_TARGET=https://<staging>.fly.dev LOAD_TEST_TOKEN=… pnpm --filter @rollisle/server load:release --phases ramp,soak,spike,deploy,restart
```

## Risks
- Staging Neon on a smaller compute than production would hide the bottleneck: the run uses the production compute size (cost: a few hours of compute, within the #71 budget).
- 400 sockets from one generator IP: the generator runs on its own Fly machine (#76) and may need two machines for the spike; record the generator's own CPU so it is not the bottleneck.
- A 20-min short-mode match is denser in actions per minute than a 40-min match; that is deliberate (worst case per seat).

## Depends on
#76 (tooling), #72, #74, #125 (beta numbers for the target check).

## Implementation notes (22.12.2026: the run moved to the VPS)
- Pasha decided to stay on the Hetzner VPS instead of Fly and Neon, so the measured run targets it: `deploy/loadtest/run.sh` starts a throwaway copy of the stack next to the playtest and drives it with `load:steps --scenario release` from an admin machine (`docs/ops/load-test.md`). The steps of #76 give the capacity and the bottleneck; «a bigger VM» of decision 5 reads as a bigger VPS plan or wider container limits.
- No `LOAD_TEST_TOKEN` in the server: only the load stack's Caddy marks requests as loopback, which the limits of #70 already skip.
- The soak, spike, deploy and restart phases of decision 3 run after the update without interruptions lands on the VPS (its own thread); `fly machine restart` becomes a restart of the server container.
- Those phases are `load:release` (`packages/server/load/release.ts`): one soak with the spike, the deploy and the restart under it, on a load stack with the live site's two slots and routing. `deploy/loadtest/run.sh … release` runs the steps at the live CPU quota and at a wider one before it; the generator is a GitHub runner (the `Load test` workflow) or an admin machine. Rematches (decision 2) are not in the load client: a finished match is followed by the hub calls and a new room.
- Deviations of that run from decision 3, forced by one soak holding all phases: there is no `--phases` flag (the phases are the times `--spike-at`, `--deploy-at`, `--restart-at`); memory growth is judged per server process over the quiet part (from one generation of matches after the process got its matches, so after the old slot of the deploy is gone, never before minute 30, to the restart; 30 min after the deploy command was inside the new slot's warm-up in the 27.12 run), because the deploy and the restart replace the process inside «minute 30 to minute 120»; start failures and HTTP errors in the 3 minutes after the deploy or the restart are judged in that phase; «the spike ends» is when its 20-minute matches are gone. The limits themselves are unchanged.
