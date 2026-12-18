# 72 · Deploy pipeline: one Fly machine in the EU, Neon in the same region, Cloudflare Pages, deploys that don't cut matches

Issue #72 (stage B). Spec status: agent-ready, 17.12.2026; the live part waits for Pasha's Fly.io, Neon and Cloudflare accounts and the hosting budget (#71, #58). **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
Every merge to `main` deploys the server to Fly and the client to Cloudflare Pages without a person. A running match finishes on the machine that started it (D164); new matches start on the new version; a client is forced to update only between matches.

## Context
- Spec §16 «Хостинг» (one EU region, Neon in the same region, D123), «Відновлення» (D81, D91: fly-replay routing), deploy rules D123, D164 («стара машина тримає партію до кінця: 3 × ліміт + до 30 хв паузи», no snapshot transfer between engine versions), D189 (one machine at launch; lease, fly-replay and Redis before the second machine), D217, ADR 0001 §5, ADR 0006 «Routing on Fly.io».
- Builds on #58 (minimal deploy for friends: Dockerfile and fly.toml, no recovery) and #64 (recovery, SIGTERM). If #58 is not merged yet, this task creates the Dockerfile and fly.toml.
- Fly facts (docs, checked 17.12.2026): `kill_timeout` is at most 300 s, so a 60-min drain cannot ride on SIGTERM; `fly-replay` response header supports `instance=<machine id>` and `elsewhere=true`, needs the http handler and requests < 1 MB, and the replaying app must not upgrade the WebSocket itself; `fly machine cordon` stops the proxy from routing to a machine; flyctl ≥ 0.5.25 has `fly billing …` (#73).
- Repo fact: merges by `.github/workflows/auto-merge.yml` use `GITHUB_TOKEN`, so they don't fire `push` workflows (memory of the auto-merge setup); `workflow_run` and `workflow_dispatch` still work.

## Decisions
1. **Region** (прийнято за дорученням Pasha): Fly `fra` (Frankfurt), Neon `aws-eu-central-1` (Frankfurt), one `shared-cpu-2x` 1 GB machine to start (#76 sizes it). `fly.toml`: `auto_stop_machines = 'off'`, `auto_start_machines = false`, `min_machines_running = 1`, `kill_timeout = 60`, http service with WebSocket, health check `GET /healthz` (process up, DB reachable, not draining).
2. **Drain deploy, not bluegreen** (прийнято за дорученням Pasha). `scripts/deploy-server.sh` (flyctl, run by CI):
   1. `fly deploy --build-only --push` with label = git SHA; `SERVER_BUILD` = SHA.
   2. Start one new machine from that image with the app's config (`fly machine run` or `fly machine clone` + `update --image`; pick the one that keeps services and checks, test it in staging), wait for its health check.
   3. Call `POST /internal/drain` on every old machine (bearer `INTERNAL_TOKEN`, Fly private network `<id>.vm.<app>.internal`).
   4. Exit. The old machines finish their matches and stop themselves (rule 4). The cleanup job (#73) destroys stopped machines whose image is not the current one.
3. **Routing while two machines run** (D81, D91, ADR 0006): every machine reads `matches` (#62) before Colyseus handles a matchmaking request or a WebSocket upgrade that names a match:
   - create, or join by code of a room owned by another machine → a draining machine answers `fly-replay: elsewhere=true`; a code that belongs to another live machine gets `fly-replay: instance=<owner>`. Room codes therefore resolve through `matches.code` (status `waiting`), not only the in-process `RoomCodes`.
   - `joinById(matchId)` and the upgrade of a seat reservation for a match owned by another machine with a live lease → `fly-replay: instance=<owner>`. Owner gone (lease expired) → this machine claims and restores it (#64 claim path).
   - The leases of #64 are renewed only by the owner; a draining machine keeps renewing until it exits.
4. **Draining machine**: refuses new matches (replay elsewhere), keeps its live matches and waiting rooms until each ends or expires, then exits 0 (restart policy `on-failure`, so it stays stopped). Hard deadline per match = `started_at + 3 × limit + 60 min` (D164 with the 60-min solo pause total of D194); a match still running at the deadline goes through the SIGTERM path of #64 and, on a new engine version, is marked `abandoned` (#64 decision 4). Waiting rooms expire by D86 (30 min).
5. **Client** (D164): Pages project `rollisle-web`; each build is published at `/` and also kept at `/b/<build>/` (Vite `base`) for 14 days. The server sends its `server_build` in a `build` message right after `welcome` (a separate message instead of a `welcome` field, so older bundles are unaffected and `PROTOCOL_VERSION` stays; part 3) and at the end of the 426 answer of a version mismatch (`…; build=<sha>`). A server from before part 3 sends neither: the client then just asks to update. A client whose stored match answers 426 on rejoin moves to `/b/<build of that match>/` and finishes the match there; between matches the app reloads to `/`. A brand-new match never needs an old bundle.
6. **CI** (прийнято за дорученням Pasha): `.github/workflows/deploy.yml` on `workflow_run` of the auto-merge workflow (completed, branch `main`) and `workflow_dispatch`; it first checks that CI on `main`'s head is green, then deploys server and client. No manual approval: Pasha asked not to be involved (17.12), and GitHub environment reviewers are not available for private repos on the Free plan. `concurrency: deploy` so deploys never overlap. Add it to the auto-merge workflow's watched list only if needed (it is post-merge).
7. **Secrets** (D92): `FLY_API_TOKEN` (deploy token for this app only), `CLOUDFLARE_API_TOKEN` (Pages edit for one project), `CLOUDFLARE_ACCOUNT_ID` as GitHub secrets; `DATABASE_URL`, `BETTER_AUTH_SECRET`, `INTERNAL_TOKEN`, `SENTRY_DSN` as Fly secrets. Nothing in the repo; `.env.example` lists names only. Migrations run from CI (`db:migrate` with `DATABASE_URL` from a GitHub secret) before step 2; migrations must be backward compatible with the previous release (add columns nullable or with defaults; drop only in a later release).

## Acceptance criteria
- [ ] Dockerfile (Node 22, pnpm, production deps only, non-root) builds the server image; `docker run` with a local Postgres passes `/healthz`.
- [ ] Routing middleware with unit tests: own match → serve; other live owner → `fly-replay: instance=…`; draining + create → `fly-replay: elsewhere=true`; expired lease → claim; no `FLY_MACHINE_ID` (local) → always serve.
- [ ] Drain: `POST /internal/drain` needs `INTERNAL_TOKEN`; afterwards creates are replayed, live matches continue, the process exits 0 when the last match ends; the deadline path is covered by a fake-clock test.
- [ ] `deploy.yml` + `scripts/deploy-server.sh` + `scripts/deploy-client.sh`; a dry-run mode (`DRY_RUN=1`) prints every flyctl/wrangler call and runs in the PR's CI.
- [ ] Client: `base` per build, the `/b/<build>/` copy, 426 → old bundle redirect, unit test for the redirect decision.
- [ ] Staging check, run once by the implementer when the accounts exist: start a match, deploy, see new matches land on the new machine (the `build` message), finish the old match, old machine stops; record the log in the PR. Until the accounts exist the PR merges with dry-run only and the issue stays open with label `type:human` for the live check.
- [ ] `docs/ops/deploy.md`: how a deploy works, how to roll back (`fly deploy --image <previous label>` through the same script), which secrets exist and who holds them.

## Must not change
- Engine, protocol message schemas except the additive `build` server message (extra care), committed tests.
- One machine at steady state (D189); two only during a drain.

## How to verify
```
pnpm lint && pnpm typecheck && pnpm test
docker build -t rollisle-server . && docker run --rm -e DATABASE_URL=… -p 2567:2567 rollisle-server
DRY_RUN=1 scripts/deploy-server.sh && DRY_RUN=1 scripts/deploy-client.sh
```

## Risks
- fly-replay to a specific instance had bugs in community reports: verify it in staging before relying on it; fallback = `fly-force-instance-id` header set by the client for rejoins (machine id from `welcome`).
- Old machines can live up to ~5.5 h after a deploy with a 90-min limit: two machines' cost for that time, bounded by #73 caps.
- Accounts, budget and the card are Pasha's (#71, #58): the code can be written and dry-run without them.

## Depends on
#64; #71 and #58 for the live part.
