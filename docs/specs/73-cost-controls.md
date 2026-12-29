# 73 · Cost controls and budget alerts (D80)

> 29.12.2026 (З891): the game runs on one VPS, not on Fly. The daily check counts what is really paid for (`ops/costs.json`); the decisions below stay for a return to Fly.

Issue #73 (stage B). Spec status: agent-ready, 17.12.2026; the live part needs Pasha's accounts and the monthly budget from #71. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
Fly.io has no spend limit, so the repo caps what can run, checks the bill every day, warns at 50/80/100% of the monthly budget and scales down to one machine at 150%. Neon and Cloudflare get their own budget alerts.

## Context
- Spec §16 «Хостинг» (D80, replaces the non-existent Fly spend limit D41), D212 (each ops promise marked auto/manual; manual ≤ 1 h/week).
- #72 (fly.toml, deploy script, drain: old machines stop themselves and must be destroyed), #71 (Pasha: hosting budget and a card with a limit).
- flyctl ≥ 0.5.25 (changelog 10.12.2026): `fly billing usage --json` (this month's usage by service, `--by app`), `fly billing alert set <amount>` (emails org admins at 90% and 100%, does not stop spending), `fly billing` (status and this month's usage). These need an org-level token, not the app deploy token.

## Decisions
1. **Budget file** (прийнято за дорученням Pasha): `ops/budget.json` = `{ "currency": "USD", "monthly": { "fly": N, "neon": N, "cloudflare": N } , "maxMachines": 2, "allowedVmSizes": ["shared-cpu-1x","shared-cpu-2x"], "maxMemoryMb": 2048 }`. The numbers are Pasha's (#71); until then the file holds `null` budgets and the daily check only reports usage.
2. **Static caps in CI**: a script `scripts/check-fly-config.mjs` (run in the `check` job) fails the PR if `fly.toml` asks for more than `maxMachines`, a VM size outside the list, more memory than allowed, autoscaling above the cap, or more than one region.
3. **Daily bill check**: `.github/workflows/cost-check.yml` (`schedule` daily 06:00 UTC + `workflow_dispatch`) runs `fly billing usage --json` with `FLY_ORG_TOKEN`, computes the share of the monthly budget, and:
   - ≥ 50%, 80%, 100%: opens or updates one GitHub issue per month titled «Hosting budget: N% of month» with label `ops:alert` (Pasha gets the GitHub notification; this is a money matter, so it goes to him by design);
   - ≥ 150%: also scales down: destroys every machine whose image is not the current release and sets `fly scale count 1`; matches on destroyed machines are lost (stated in the issue).
   Also sets `fly billing alert set <monthly.fly>` once as a backstop email.
4. **Machine cleanup**: the same workflow on an hourly schedule destroys stopped machines whose image label ≠ the current release (left by #72 drains). Running old machines are never touched by the hourly run.
5. **Neon and Cloudflare** (manual, one time): Neon project spend/consumption limit and Cloudflare billing notifications are console settings on Pasha's accounts. The PR adds `docs/ops/costs.md` with the exact clicks and marks them «вручну, один раз» (D212); Claude does not hold those logins.

## Acceptance criteria
- [ ] `check-fly-config.mjs` with tests: passes the repo's `fly.toml`; fails on 3 machines, `performance-8x`, 4 GB, two regions.
- [ ] Budget math as a pure module with table tests (0%, 49.9%, 50%, 80%, 100%, 150%, null budget); thresholds announced once per month each (state kept in the issue body).
- [ ] `cost-check.yml` with a dry-run mode used in the PR's CI against a recorded `fly billing usage --json` fixture (fixture taken from flyctl's documented shape; if the real output differs, the parser is the single place to fix).
- [ ] Hourly cleanup destroys only stopped machines with an old image (test on a recorded `fly machines list --json` fixture).
- [ ] `docs/ops/costs.md`: what is automatic, what is manual (D212 table), the tokens (`FLY_ORG_TOKEN` read billing + machines for this app) and where they live (GitHub secrets).

## Must not change
- Game code; deploy behaviour of #72 except the cleanup it relies on.

## How to verify
```
pnpm lint && pnpm typecheck && pnpm test
node scripts/check-fly-config.mjs fly.toml
DRY_RUN=1 FIXTURE=ops/fixtures/billing-usage.json node scripts/cost-check.mjs
```

## Risks
- `fly billing` is new (Dec 2026); its JSON may change: keep parsing in one module and fail loudly (an `ops:alert` issue «cost check broken») rather than silently.
- An org token in CI can destroy machines: scope it as narrowly as Fly allows and use it only in this workflow.
- Scaling down at 150% can cut matches; it is the D80 rule and the alternative is an unbounded bill.

## Depends on
#72; #71 for the budget numbers and accounts.

## Implementation notes (PR for #73)
- The CLIs are TypeScript like the other ops scripts: `packages/server/scripts/check-fly-config.ts` (`pnpm --filter @rollisle/server cost:fly-config`) and `scripts/cost-check.ts` (`cost-check --mode daily|hourly`); pure logic in `packages/server/src/ops/cost.ts`.
- The monthly issue is found by the `<!-- month: YYYY-MM -->` marker in its body, because its title changes with the threshold. A new threshold also adds a comment (a body edit notifies nobody).
- The current release = `SERVER_BUILD` of the newest non-destroyed machine (any state); the newest machine is never destroyed, so a stopped new release survives while an old machine drains. Scale-down skips transitional states and writes the issue before destroying. `cost-check.yml` has its own concurrency group: sharing `deploy-live` would let a queued cleanup cancel a queued deploy.
- CI dry run uses `ops/fixtures/budget.json` (budget 20, usage 31.25 → 156%) so the scale-down path runs on every PR. The billing fixture is an assumed shape (flyctl does not document it); the `-o <org>` flag and the idempotence of `fly billing alert set` are checked on the first real run.
