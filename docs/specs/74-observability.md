# 74 · Sentry, metrics and alerts

Issue #74 (stage B). Spec status: agent-ready, 17.12.2026; the live part needs a Sentry account (Pasha's, free tier) and #72. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
Errors from server and client land in Sentry without personal data; the server exposes metrics for active rooms, action latency, journal write lag and reconnects; alerts fire on a lost match, a storage pause and an error spike; every ops promise of spec §16 is marked automatic or manual, with manual work ≤ 1 h per week (D212).

## Context
- Spec §16 «Експлуатація» (D92: Sentry, metrics and alerts; secrets only in CI and on the server), D94, D212, §16а (privacy: journal holds seatId only, D90; analytics only with consent is a different thing, #100).
- Hooks already planned: #63 `packages/server/src/metrics.ts` counters (write latency, queue depth, oldest unwritten age), #64 abandoned-on-version-mismatch event, #63 storage pause, #67 substitutions, #70 429s.
- Fly: an app can declare `[metrics] port/path` in fly.toml; Fly scrapes it into its managed Prometheus with a hosted Grafana (check the current fly.toml syntax in Fly docs before writing it).

## Decisions
1. **Libraries** (прийнято за дорученням Pasha): `@sentry/node` in the server, `@sentry/react` in the client (errors only: no session replay, no performance tracing at first; `tracesSampleRate` 0), `prom-client` for metrics. Exact versions pinned; check APIs with Context7.
2. **Privacy** (D90, §16а): `sendDefaultPii: false`; `beforeSend` / `beforeBreadcrumb` drop request headers, cookies, query strings, IPs, bearer and seat tokens, room codes and any `state`/`snapshot`/`action` payload (deck order is hidden state); the user is not attached. A unit test feeds an event with all of those and asserts none survive.
3. **Metrics** on an internal port (`9091`, `/metrics`, not routed publicly): `rooms_active{phase}`, `matches_active`, `clients_connected`, `action_latency_seconds` (histogram: message in → `accepted` out), `journal_write_seconds` (histogram), `journal_queue_depth`, `journal_oldest_unwritten_seconds`, `reconnects_total{kind=sdk|rejoin}`, `substitutions_total{reason}`, `rate_limited_total{what}`, `matches_finished_total{how=normal|no_humans|abandoned}`, `storage_paused_matches`, plus default Node process metrics. Low cardinality only: no matchId or user labels.
4. **Alerts** (auto):
   | Alert | Source | Rule |
   | --- | --- | --- |
   | Match lost | Sentry event `match.abandoned` (level error) | any |
   | Storage pause | Sentry event `storage.paused` | any |
   | Optimistic-lock conflict | Sentry event `journal.conflict` | any |
   | Error spike | Sentry issue alert | > 20 events in 5 min, or a new issue |
   | Server down | Sentry uptime monitor on `/healthz` | 2 failures in a row |
   | Slow actions | Grafana alert on `action_latency_seconds` p95 | > 250 ms for 10 min (target from #76) |
   Alerts go to Pasha's email (the only owner). Setting up the alert rules in the Sentry/Grafana UI is a one-time manual step listed in the doc below.
5. **Ops promises table** (D212): `docs/ops/README.md` lists every promise of spec §16 «Експлуатація», «Відновлення», «Хостинг» with «авто» / «вручну», the job or alert that keeps it, and the weekly manual minutes (target ≤ 60). Examples: daily pg_dump — авто (#75); monthly restore test — авто (#75); bill check — авто (#73); Neon/Cloudflare budget alerts — вручну, один раз (#73); security updates within 48 h (D88) — авто PR by Dependabot + auto-merge, вручну only on a failing update.

## Acceptance criteria
- [ ] Server: Sentry init only when `SENTRY_DSN` is set; errors from room handlers (already caught and logged) are also reported; the scrub test of decision 2 passes.
- [ ] Client: Sentry init only when the build has `VITE_SENTRY_DSN`; React error boundary reports; the same scrub rules; source maps uploaded in the deploy job (#72) with `SENTRY_AUTH_TOKEN`, not served publicly.
- [ ] `/metrics` serves the metrics of decision 3 on the internal port; a test scrapes it after a bot match and finds non-zero `action_latency_seconds_count`, `journal_write_seconds_count`, `matches_finished_total`.
- [ ] The events `match.abandoned`, `storage.paused`, `journal.conflict` are emitted at the places #63/#64 define (tests with a fake Sentry transport).
- [ ] `fly.toml` `[metrics]` section; `docs/ops/README.md` with the D212 table, the alert table and the one-time setup steps (Sentry project, alert rules, uptime monitor, Grafana panel JSON committed under `ops/grafana/`).

## Must not change
- Engine, protocol, committed tests. Logging to stdout stays (Fly logs).

## How to verify
```
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @rollisle/server start & curl -s localhost:9091/metrics | head
```

## Risks
- New dependencies (`@sentry/node`, `@sentry/react`, `prom-client`): extra care; reason in the PR.
- Sentry free tier quotas: errors only, sample nothing else; a crash loop could exhaust the quota, which the uptime monitor still catches.

## Depends on
#72; #63 and #64 for the hook points.
