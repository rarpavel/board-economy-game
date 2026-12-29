# Hosting costs and budget alerts (#73, D80)

## What we pay for now (З891)
The game runs on one VPS ([ADR 0009](../adr/0009-single-vps-hosting.md)), so the Fly parts below are off until the variable `FLY_COST_CHECK` is `on` (the job shows as skipped).

`ops/costs.json` lists the paid things. Pasha agreed on the VPS and the domain and on nothing above them (29.12.2026): both are marked `agreed`, never alert, and their prices are not kept in this public repo. `extraBudget` (0) is what may be spent above the agreed things. `.github/workflows/cost-check.yml`, job `paid`, 06:00 UTC:
- adds the prices of what is not agreed and the backup storage in R2 above its free 10 GB (measured; [prices](https://developers.cloudflare.com/r2/pricing/) as of 28.12.2026: 0.0185 USD per GB-month; requests and the skin packs in another bucket are not counted, though the free 10 GB are for the whole account);
- compares the total with `extraBudget` (with 0, any cost is 100%), and the storage with the free 10 GB, at 50, 80 and 100%. One issue for each (label `ops:alert`), a comment for every new level. The issue closes by itself at 45%; a level counts as left 5 points below it; closing it by hand silences it until the next level (with `extraBudget` 0, until the next increase);
- opens «Cost check broken» when the size cannot be read.

A new paid service is a new line with its `monthly` price in `ops/costs.json` in the PR that starts to use it (a line without a price fails the check); it alerts until Pasha agrees and the line gets `agreed`. The VPS and the domain have fixed prices; their bills are not read.

Test that an alert arrives: Actions › Cost check › Run workflow, mode `drill`. It opens issues «Drill: …» with invented numbers, one comment per level, and closes them.

## Fly (not used now)
Fly.io has no spend limit, so the repo caps what can run and watches the bill. Neon and Cloudflare have their own limits, set once in their dashboards.

### What is automatic and what is manual (D212)

| What | Mode | Where |
|---|---|---|
| `fly.toml` asks for at most `maxMachines` machines, an allowed VM size, at most `maxMemoryMb`, one region | авто | CI job `check`: `pnpm --filter @rollisle/server cost:fly-config` fails the PR |
| Daily Fly bill against `ops/budget.json`; issue at 50 / 80 / 100%; scale down to one machine at 150% | авто | `.github/workflows/cost-check.yml`, 06:00 UTC |
| Fly's own email at 90% and 100% of the budget (`fly billing alert set`) | авто | set by every daily run (assumed idempotent; check on the first real run) |
| Stopped machines of an old image (left by drain deploys, #72) destroyed | авто | same workflow, every hour |
| Neon spending limit and notifications | вручну, один раз | Neon console, below |
| Cloudflare budget alert | вручну, один раз | Cloudflare dashboard, below |
| Budget numbers and the card limit | вручну (Pasha, #71) | `ops/budget.json` |

### Budget file
`ops/budget.json`: `monthly.fly`, `monthly.neon`, `monthly.cloudflare` in whole `currency` units, plus the static caps. A `null` budget means «not set yet»: the daily run only prints the usage. Raising a budget is a one-line PR.

### Daily bill check
`pnpm --filter @rollisle/server cost-check --mode daily` reads `fly billing usage --json` for the org and computes the share of `monthly.fly`.
- 50%, 80%, 100%: one issue per month titled «Hosting budget: N% of YYYY-MM» (label `ops:alert`). Each threshold is announced once per month (the issue body keeps `<!-- announced: … -->`); a new threshold adds a comment, which sends the GitHub notification. Closing the issue silences the daily updates until the next threshold.
- 150%: the issue is written first, then every machine of an old image (except the newest) is destroyed and the app is scaled to one machine (`fly scale count 1`). Matches on destroyed machines are lost; this is the D80 rule, the alternative is an unbounded bill. While the month stays above 150% every daily run keeps the app at one machine.
- The JSON of `fly billing usage` is not documented. It is read in one place (`usageCents` in `packages/server/src/ops/cost.ts`); an unknown shape fails the run, and the failure opens «Cost check broken» (label `ops:alert`) instead of going quiet. The fixture `ops/fixtures/billing-usage.json` is an assumed shape: compare it with the first real output and fix the parser if it differs.

### Hourly cleanup
`--mode hourly` lists the app's machines and destroys only **stopped** machines whose `SERVER_BUILD` differs from the current release. The current release is the build of the newest machine in any state (a drain deploy creates the new machine last), and the newest machine is never destroyed, so a stopped new release survives while an old machine still drains. Running machines are never touched by the hourly run. A machine without `SERVER_BUILD` counts as old. If the newest machine reports no build, nothing is destroyed.

### Tokens
| Secret / variable | What | Where |
|---|---|---|
| `FLY_ORG_TOKEN` (secret) | org token that reads billing and lists, destroys and scales the app's machines: `fly tokens create org -o <org>` | GitHub › Settings › Secrets › Actions; used only by `cost-check.yml` |
| `FLY_ORG`, `FLY_APP` (variables) | the org slug and `rollisle-server` | same place, Variables (already used by the error budget, #128) |

Set the variable `FLY_COST_CHECK` to `on` last: until then the job is skipped. The org token can destroy machines, so it lives only in this workflow, runs only from `main`, and never goes into `fly secrets`.

### One-time setup (Pasha's accounts)
1. Fly: create `FLY_ORG_TOKEN` (above); put the monthly Fly budget into `ops/budget.json` (`monthly.fly`). Start the workflow once by hand (Actions › Cost check › Run workflow, mode daily) and check the log.
2. Neon: set the organization spending limit to `monthly.neon` and turn on spending notifications ([spending limits](https://neon.com/blog/introducing-organization-spending-limits), [spending notifications](https://neon.com/docs/introduction/spending-notifications)).
3. Cloudflare: add a budget alert at `monthly.cloudflare` for the account, email to Pasha ([budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/)); a spending limit is optional ([spend management](https://developers.cloudflare.com/billing/manage/spend-management/)).
4. Write the date of each step here when done.

### Local check
```
pnpm --filter @rollisle/server cost:fly-config
DRY_RUN=1 FIXTURE=$PWD/ops/fixtures BUDGET_FILE=$PWD/ops/fixtures/budget.json pnpm --filter @rollisle/server cost-check --mode daily
DRY_RUN=1 FIXTURE=$PWD/ops/fixtures pnpm --filter @rollisle/server cost-check --mode hourly
```
