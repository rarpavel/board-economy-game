# Hosting costs and budget alerts (#73, D80)

Fly.io has no spend limit, so the repo caps what can run and watches the bill. Neon and Cloudflare have their own limits, set once in their dashboards.

## What is automatic and what is manual (D212)

| What | Mode | Where |
|---|---|---|
| `fly.toml` asks for at most `maxMachines` machines, an allowed VM size, at most `maxMemoryMb`, one region | авто | CI job `check`: `pnpm --filter @rollisle/server cost:fly-config` fails the PR |
| Daily Fly bill against `ops/budget.json`; issue at 50 / 80 / 100%; scale down to one machine at 150% | авто | `.github/workflows/cost-check.yml`, 06:00 UTC |
| Fly's own email at 90% and 100% of the budget (`fly billing alert set`) | авто | set by every daily run (assumed idempotent; check on the first real run) |
| Stopped machines of an old image (left by drain deploys, #72) destroyed | авто | same workflow, every hour |
| Neon spending limit and notifications | вручну, один раз | Neon console, below |
| Cloudflare budget alert | вручну, один раз | Cloudflare dashboard, below |
| Budget numbers and the card limit | вручну (Pasha, #71) | `ops/budget.json` |

## Budget file
`ops/budget.json`: `monthly.fly`, `monthly.neon`, `monthly.cloudflare` in whole `currency` units, plus the static caps. A `null` budget means «not set yet»: the daily run only prints the usage. Raising a budget is a one-line PR.

## Daily bill check
`pnpm --filter @rollisle/server cost-check --mode daily` reads `fly billing usage --json` for the org and computes the share of `monthly.fly`.
- 50%, 80%, 100%: one issue per month titled «Hosting budget: N% of YYYY-MM» (label `ops:alert`). Each threshold is announced once per month (the issue body keeps `<!-- announced: … -->`); a new threshold adds a comment, which sends the GitHub notification. Closing the issue silences the daily updates until the next threshold.
- 150%: the issue is written first, then every machine of an old image (except the newest) is destroyed and the app is scaled to one machine (`fly scale count 1`). Matches on destroyed machines are lost; this is the D80 rule, the alternative is an unbounded bill. While the month stays above 150% every daily run keeps the app at one machine.
- The JSON of `fly billing usage` is not documented. It is read in one place (`usageCents` in `packages/server/src/ops/cost.ts`); an unknown shape fails the run, and the failure opens «Cost check broken» (label `ops:alert`) instead of going quiet. The fixture `ops/fixtures/billing-usage.json` is an assumed shape: compare it with the first real output and fix the parser if it differs.

## Hourly cleanup
`--mode hourly` lists the app's machines and destroys only **stopped** machines whose `SERVER_BUILD` differs from the current release. The current release is the build of the newest machine in any state (a drain deploy creates the new machine last), and the newest machine is never destroyed, so a stopped new release survives while an old machine still drains. Running machines are never touched by the hourly run. A machine without `SERVER_BUILD` counts as old. If the newest machine reports no build, nothing is destroyed.

## Tokens
| Secret / variable | What | Where |
|---|---|---|
| `FLY_ORG_TOKEN` (secret) | org token that reads billing and lists, destroys and scales the app's machines: `fly tokens create org -o <org>` | GitHub › Settings › Secrets › Actions; used only by `cost-check.yml` |
| `FLY_ORG`, `FLY_APP` (variables) | the org slug and `rollisle-server` | same place, Variables (already used by the error budget, #128) |

Until `FLY_ORG_TOKEN` and `FLY_ORG` exist the workflow only writes a notice. The org token can destroy machines, so it lives only in this workflow, runs only from `main`, and never goes into `fly secrets`.

## One-time setup (Pasha's accounts)
1. Fly: create `FLY_ORG_TOKEN` (above); put the monthly Fly budget into `ops/budget.json` (`monthly.fly`). Start the workflow once by hand (Actions › Cost check › Run workflow, mode daily) and check the log.
2. Neon: set the organization spending limit to `monthly.neon` and turn on spending notifications ([spending limits](https://neon.com/blog/introducing-organization-spending-limits), [spending notifications](https://neon.com/docs/introduction/spending-notifications)).
3. Cloudflare: add a budget alert at `monthly.cloudflare` for the account, email to Pasha ([budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/)); a spending limit is optional ([spend management](https://developers.cloudflare.com/billing/manage/spend-management/)).
4. Write the date of each step here when done.

## Local check
```
pnpm --filter @rollisle/server cost:fly-config
DRY_RUN=1 FIXTURE=$PWD/ops/fixtures BUDGET_FILE=$PWD/ops/fixtures/budget.json pnpm --filter @rollisle/server cost-check --mode daily
DRY_RUN=1 FIXTURE=$PWD/ops/fixtures pnpm --filter @rollisle/server cost-check --mode hourly
```
