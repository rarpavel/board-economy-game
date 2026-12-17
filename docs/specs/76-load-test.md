# 76 · Load test: capacity of one machine

Issue #76 (stage B gate). Spec status: agent-ready, 17.12.2026; the measured run needs the Fly account (#71, #72). **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
Know how many concurrent matches one Fly machine holds while actions stay fast, so the web release can plan machines (D189: one machine at launch, sized by this test) and the stage B gate «load-тест дав місткість» is met.

## Context
- Spec §16в step 3 («Рестарт машини не губить партію; load-тест дав місткість»), D189, D123 (journal writes per action), D83 (frame and rate limits).
- Code: `packages/server` (room, journal writer #63), `packages/bots` (bots and the simulation harness), `@colyseus/sdk` (dev dependency), metrics of #74 (`action_latency_seconds`, `journal_write_seconds`, queue depth, event-loop lag from process metrics).
- A full-capacity test at the target scale before the release is #127 (stage E); this one finds the number for one machine.

## Decisions
1. **Load shape** (прийнято за дорученням Pasha): each match has 4 seats: 2 load clients (SDK sockets that play from their projected state: roll, buy when cash ≥ price + 200, build when the bots' build rule allows, bid up to nominal, otherwise pass, end turn; one trade offer per 10 turns) and 2 room bots (easy, D120). Each load client waits 2–8 s (uniform, `crypto.randomInt`) before a decision to look like people; 1 spectator per 10 matches. Matches start staggered over the first minute of a step. *Implementation note (#76 PR):* the load client's choices come from the medium bot (`@rollisle/bots`), which buys with a reserve, builds, bids up to its valuation and offers swaps for a missing group cell; the handwritten rule above is its simplified description. The spectator joins the first match of every ten.
2. **Steps**: 25 → 50 → 100 → 200 → 400 → 800 concurrent matches, 10 min per step, stop at the first failing step.
3. **Pass criteria per step** (all must hold): server p95 `action_latency_seconds` ≤ 100 ms and p99 ≤ 250 ms; event-loop lag p99 ≤ 50 ms; `journal_oldest_unwritten_seconds` ≤ 2 s; no storage pause; CPU ≤ 75%; memory ≤ 75% of the VM; client-observed p95 send → `accepted` ≤ 250 ms from a load generator in the same region; 0 rejected actions other than legitimate game rejections; 0 dropped sockets. Capacity = the largest passing step × 0.7 (headroom for spikes and deploy drains).
4. **Where**: the server runs on a staging Fly app with the production VM size (`shared-cpu-2x`, 1 GB) and a Neon branch in the same region; the load generator runs on a separate Fly machine in `fra` (`fly machine run` with the load image), so the runner's own network does not dominate. A 2-min local smoke (5 matches against a local server and Postgres) runs in CI so the script does not rot.
5. **Size choice**: if `shared-cpu-2x` gives < 100 matches, repeat once with `performance-1x` and record both; the cheaper size that holds the expected launch load (closed beta 30–50 people, D213) wins. The size goes into `fly.toml` and `ops/budget.json` caps (#73).

## Acceptance criteria
- [ ] `packages/server/load/` with the load client, the step runner and a report writer (JSON + Markdown table per step: matches, sockets, p50/p95/p99 server and client latency, write lag, CPU, memory, pass/fail).
- [ ] `pnpm --filter @rollisle/server load:smoke` runs locally and in a CI job (≤ 3 min) and fails if any action of the load clients is rejected for a non-game reason (`INTERNAL_ERROR`, `RATE_LIMITED`, `INVALID_MESSAGE`).
- [ ] The load client uses no `Math.random`; randomness via `crypto.randomInt`.
- [ ] The measured run on staging (needs #72 and Pasha's accounts) produces `docs/adr/0008-capacity-of-one-machine.md`: setup, numbers per step, the bottleneck seen, chosen VM size, capacity, and when to re-run (any change to journal writes, snapshot size, or a 20% engine slowdown in the bench). Until the accounts exist, the PR merges with the tooling and the smoke job, and the issue keeps `type:human` for the run.

## Must not change
- Server behaviour; the load tooling talks to the public protocol only (plus the internal `/metrics`).
- Engine, protocol, committed tests.

## How to verify
```
pnpm lint && pnpm typecheck && pnpm test
DATABASE_URL=… pnpm --filter @rollisle/server load:smoke
LOAD_TARGET=wss://<staging>.fly.dev pnpm --filter @rollisle/server load:steps --max 800
```

## Risks
- Snapshot JSON per action (#63) is the likely bottleneck (CPU for `JSON.stringify` and Neon latency); the report must show `journal_write_seconds` per step so the fix (batching, smaller snapshot) is targeted.
- The rate limits of #70 key by IP: the load generator's IP is allow-listed by `LOAD_TEST_TOKEN` on staging only; production has no bypass.

## Depends on
#72 (staging app and deploy), #74 (metrics).
