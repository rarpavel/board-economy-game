# Operations: promises, alerts, setup (#74, D212)

**Production is one VPS** ([ADR 0009](../adr/0009-single-vps-hosting.md)): the game server in two slots, Caddy and Postgres in Docker, at `https://play.rollisle.com`. The files and scripts still say «playtest» from before; that is the production machine. Start here, then:

- running it, updates, a restore on the living machine: [playtest.md](playtest.md)
- the machine is gone: [disaster-recovery.md](disaster-recovery.md)
- trial apps for Android and Mac: [apps.md](apps.md)
- backups: [backups.md](backups.md); secrets and how to replace each: [secrets.md](secrets.md)

The Fly.io and Neon setup (fly.toml, `docs/ops/deploy.md`) is kept unused, for a later move (ADR 0009); rows below that name Fly describe that setup. This page lists every operations promise of spec §16 «Експлуатація», «Відновлення» and «Хостинг», marks it **авто** or **вручну** (D212), and names what keeps it. Target: manual work ≤ 60 min per week.

## Promises (D212)

| Promise (spec)                                                                         | Авто / вручну     | What keeps it                                                                                                                | Manual min/week                 |
| -------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| A restart or deploy does not lose a match (D81, D164)                                  | авто              | journal + snapshot per action (#63), restore on boot (#64), drain deploy (#72), kill -9 test in CI (#65); alert «Match lost» | 0                               |
| Neon down: matches go on in memory up to 5 min, then pause; no new matches (D91, D123) | авто              | writer queue and storage pause (#63), `/healthz` 503; alert «Storage pause»                                                  | 0                               |
| Errors are seen (D92)                                                                  | авто              | Sentry, server now, client with the client part of #74; alert «Error spike»                                                  | 10 (read new issues)            |
| Metrics and alerts (D92)                                                               | авто              | `/metrics` on `METRICS_PORT` scraped by Fly; Grafana panel `ops/grafana/game-server.json`; alerts below                      | 5                               |
| Daily pg_dump to R2, weekly restore test, RPO/RTO written (D92)                       | авто              | #75, `rollisle-backup` on the VPS (ADR 0009)                                                                                                                        | 0 (a failed run alerts, tag `ops`) |
| Hosting cost under the budget (D80)                                                    | авто              | daily bill check, 50/80/100% alerts, scale-down at 150% (#73, `docs/ops/costs.md`)                                           | 5                               |
| Neon and Cloudflare budget alerts (D80)                                                | вручну, once      | set in their dashboards (#73)                                                                                                | 0                               |
| Security updates within 48 h (D88)                                                     | авто              | Dependabot PRs + auto-merge; manual only when an update fails CI                                                             | 10                              |
| Secrets only in CI and on the server (D92)                                             | вручну, on change | GitHub secrets, `fly secrets`                                                                                                | 0                               |
| Rate limits from fly-client-ip with a shared store (D88)                               | авто              | #70; `rate_limited_total` on the panel                                                                                       | 0                               |
| Guests without matches deleted after 7 days; journal 30 days (D88, D93)                | авто              | retention runner (#122, [terms](../privacy/retention.md)); alert «Retention failed»                                          | 0                               |
| Weekly error budget (#128)                                                             | авто              | weekly SLO report issue (#128)                                                                                               | 5                               |
| **Total**                                                                              |                   |                                                                                                                              | **≤ 35**                        |

## Alerts (#74 decision 4)

**One channel:** an error event in the server's Sentry project with the tag `ops`. One Sentry alert rule («an event's
tag `ops` is set» → email and the Sentry mobile app's push) wakes Pasha for all of them. The game server sends its own
(`reportOps`), the VPS and the workflows send theirs with `deploy/playtest/rollisle-alert <kind> <message>` (DSN from
`server.env` on the VPS, the variable `SENTRY_SERVER_DSN` in GitHub; at most once per kind and subject in 6 hours, and at once again after the check was green). GitHub issues
labelled `ops:alert` stay as a log only.

| Alert | Source | Rule |
| --- | --- | --- |
| Server down, certificate expiring | Sentry uptime monitor on `https://play.rollisle.com/game/healthz` | 2 failures in a row |
| Match lost, storage pause, journal conflict, retention failed or blocked | server `reportOps`: `match.abandoned`, `storage.paused`, `journal.conflict`, `retention.failed`, `retention.blocked` | tag `ops` |
| Player reports waiting (daily while any is open; count and oldest age in the log and `/metrics`, never a nick or id, D311) | server `reportOps`: `reports.open` | tag `ops`; act per «Скарги» below |
| Disk ≥ 85 %, memory < 10 %, OOM kill, a container down, local dump > 26 h, list of deleted players not copied, update waiting > 7 h | VPS `rollisle-hostcheck` every 5 min: `ops.disk`, `ops.memory`, `ops.oom`, `ops.container`, `ops.backup`, `ops.deploy` | tag `ops` |
| An update failed on the VPS (also one that waited and ran later) | `rollisle-deploy`: `ops.deploy` | tag `ops` |
| A deploy workflow failed | `deploy-playtest.yml` job `alert`: `ops.deploy` | tag `ops` |
| Off-site backup stale, too small or without its secrets copy or list of deleted players | `backup.yml` daily: `ops.backup` | tag `ops` |
| Weekly restore test failed | `restore-test.yml`: `ops.restore-test` | tag `ops` |
| Nightly CI red on main | `ci.yml` job `nightly-report`: `ops.nightly` (and a comment on the `ci-nightly` issue) | tag `ops` |
| Sign-in mail not sent (provider down, over its limit, key refused) | server `reportOps`: `email.failed` | tag `ops` |
| Error spike | Sentry issue alert | > 20 events in 5 min, or a new issue |
| Server filling up: time to think about a bigger one | VPS `rollisle-slo` every minute: `ops.capacity` | matches ≥ 70% of `MATCH_CAPACITY` in 8 of the last 10 minutes; what to do: [capacity.md](capacity.md) |
| Server no longer keeps up | VPS `rollisle-slo` every minute: `ops.overload` | a new match was refused, or in 8 of the last 10 minutes: event-loop lag p99 > 50 ms, the slot or the database ≥ 85% of its CPU limit, or more than 5% of actions slower than 0.25 s |

## Скарги (D311)

Сповіщення `reports.open` приходить раз на добу, поки є відкриті скарги. Строк реакції: 72 години від скарги (у лозі сервера рядок `reports: N open, oldest since … (past 72 h)`, коли строк минув). Скарги читає Pasha.

1. Зайти на сервер і відкрити список (на плейтест-VPS усередині контейнера сервера, `DATABASE_URL` уже задано):
   `sudo docker exec -it rollisle-server-a-1 node packages/server/scripts/moderation.ts reports`
   Скарги згруповано за гравцем (D322): спершу той, на кого скаржаться більше людей, з якими він грав або листувався запитами. Заголовок групи: id гравця, теперішній нік, скільки скарг і скаржників, скільки з них «зі зв'язком». Під ним рядок на скаргу: дата, id скарги, тип (`nick`, `request`, `invite`, `behavior`, `other`), нік на момент скарги, хто скаржився, партія. `(no link)` означає, що скаржник не грав із гравцем, не надсилав йому запиту й не дружить із ним. Такі скарги варто перевірити, але самі по собі вони не є підставою для рішення.
2. Вирішити (та сама команда, що в кроці 1, з іншим кінцем замість `reports`; причина в лапках іде в журнал рішень):
   - нік образливий чи видає себе за адміністрацію: `reset-nick <userId> "<причина>" --rule <правило> --report <reportId>`. Правило називай завжди, його гравець побачить у грі (без нього — лише загальну причину): `insult` (образа чи погроза), `name` (чуже ім'я або бренд), `ad` (реклама), `staff` (видає себе за нашу команду), `other` (інше); текст причини він не бачить (D774). Свій нік не можна 7 днів (D340); повторно: `--lock 30`; помилкове скидання без замка: `--lock 0`;
   - тяжке чи повторне порушення: `suspend <userId> <днів> "<причина>" --report <reportId>` (не зайде в партію, не надішле запит чи запрошення); `0` днів знімає;
   - інакше нічого.
3. Закрити: `close <reportId> actioned "<причина>"` (щось зроблено) або `dismissed "<причина>"` (порушення нема). Закрита скарга зберігається 12 місяців; нерозглянута зникає через 12 місяців після подання (D1303).
4. Що вже вирішено щодо гравця: `log <userId>`. Хто вирішив: `sudo docker exec -e MODERATOR=<ім'я> -it …`, інакше в журналі `operator`.

Сповіщенням служить подія `reports.open`, а не `reports_open` у `/metrics`: це число з останньої щоденної перевірки лише в того процесу, що її зробив (після рестарту 0 до наступної).

Призупинений гравець бачить на головному екрані, до коли, причину за видом скарги і адресу для оскарження (D769), тож завжди додавай `--report <reportId>`: без нього причина буде загальна. Той, хто скаржився, після `close` бачить, чи знайшли порушення (D770). Твій текст у лапках не бачить ніхто з них.

## Зміна Умов чи Політики (D773)

Тексти живуть на ralevio.com. Умови обіцяють казати в грі про суттєві зміни щонайменше за 30 днів, тож разом із такою зміною постав у грі нову дату, з якої вона діє: `LEGAL_VERSION` у `packages/client/src/legal/links.ts`, і виклади гру. Кожен гравець один раз побачить картку на головному екрані. Дрібні правки (одруківки, контакти) дати не міняють.

## Metrics

`GET /metrics` on `METRICS_PORT` (9091 in the server image), inside the Docker networks only: on the VPS `rollisle-slo` reads the counters of the error budget every minute. On Fly it would be scraped through the `[metrics]` section of `fly.toml` (`port = 9091`, `path = "/metrics"`) into its managed Prometheus; Grafana at fly-metrics.net. Labels are fixed words, never ids. Series: `rooms_active{phase}`, `matches_active`, `clients_connected`, `action_latency_seconds`, `journal_write_seconds`, `journal_queue_depth`, `journal_oldest_unwritten_seconds`, `storage_paused_matches`, `journal_write_errors_total`, `journal_conflicts_total`, `reconnects_total{kind}`, `substitutions_total{reason}`, `rate_limited_total{what}`, `matches_finished_total{how}`, `retention_deleted_total{rule}`, `reports_open`, `reports_oldest_open_seconds`, plus Node process metrics (`nodejs_eventloop_lag_p99_seconds`, `process_resident_memory_bytes`, CPU).

## Error budget (#128)
Four weekly SLOs (Monday–Sunday, Europe/Kyiv): lost matches ≤ 0.5% (≤ 1 in a week under 200 matches), availability ≥ 99.5%, action p95 ≤ 100 ms with «Slow actions» firing at most once, client crashes ≤ 1 per 100 matches. On the VPS `rollisle-slo.timer` writes a sample every minute to `/var/lib/rollisle/slo/` (24 days kept): whether `https://play.rollisle.com/game/healthz` answers, and the counters of each game slot (action latency, finished and lost matches). Numbers only. A gap of 3 minutes or more counts as downtime. When a running slot gives no counters for more than 5% of a week, matches and latency of that week are not judged. What a slot counted in its last minute before it exits is not in the samples, so the last match on a slot that an update empties is usually missing from the total; lost matches are counted by the slot that starts next and are not affected. `.github/workflows/slo-weekly.yml` reads them with the deploy key (`slo`), runs `slo-report --samples … --weeks 2` every Monday 07:00 UTC and writes the issue «Error budget: week of …» (label `ops:report`). A row without data does not pass; the release needs two full weeks in a row that pass every row (`docs/release/checklist.md`).

## Server environment

| Variable             | Meaning                                                                |
| -------------------- | ---------------------------------------------------------------------- |
| `METRICS_PORT`       | Port of `/metrics`; empty = not served                                 |
| `SENTRY_DSN`         | Sentry project DSN (a secret: `fly secrets set`); empty = no reporting |
| `SENTRY_ENVIRONMENT` | `production` by default; `staging` on the staging app                  |
| `SERVER_BUILD`       | Release name in Sentry (the commit, set by the deploy)                 |
| `VITE_SENTRY_DSN` | Client build: DSN of the browser project; empty = the client ships without the SDK |
| `VITE_RELEASE` | Client build: release name in Sentry (the commit) |

What Sentry never receives (server and client): the user, request headers, cookies, query strings, IPs, tokens, room codes, game state, snapshots, actions, journal rows, console logs (`packages/server/src/observability/sentry.ts`, `packages/client/src/app/sentry.ts`, tested).

## One-time setup (Pasha's accounts)

1. Sentry (free tier): create the organisation and a Node project; put its DSN into `fly secrets set SENTRY_DSN=…` on the production and staging apps. Add a Browser JavaScript project for the client; its DSN goes into the repo variable `SENTRY_CLIENT_DSN` (the deploy workflow passes it to the client build as `VITE_SENTRY_DSN`) and its slug into the repo variable `SENTRY_CLIENT_PROJECT`. Client crashes carry the tag `boundary:react` (the error-budget query). For readable client stack traces, an org auth token with `project:releases` (and `org:read`) as repo secret `SENTRY_AUTH_TOKEN` and the repo variable `SENTRY_ORG`: the deploy then builds hidden source maps, uploads them with `@sentry/cli` (release = commit) and deletes them before publishing to Pages.
2. Sentry alerts: one issue alert in the server project «an event's tag `ops` is set» (every event, not only new issues; action interval 5 min) → email **and** the Sentry mobile app signed in on the phone with push on; one issue alert «> 20 events in 5 min or a new issue» → email. Repository variable `SENTRY_SERVER_DSN` = the server project's DSN (the workflows' alerts use it). Test: on the VPS run `sudo rollisle-alert ops.test "test alert"` and see the push.
3. Sentry uptime monitor: `https://play.rollisle.com/game/healthz`, every minute, alert after 2 failures, to the same email and app.
4. Grafana (fly-metrics.net): import `ops/grafana/game-server.json`, choose the Prometheus on Fly data source; add the «Slow actions» alert from the table above.
5. Cost check (#73): repo secret `FLY_ORG_TOKEN` and variable `FLY_ORG`, the budgets in `ops/budget.json`, Neon and Cloudflare limits: `docs/ops/costs.md`.
6. Error budget report (#128): a Sentry auth token with `org:read` as repo secret `SENTRY_READ_TOKEN`; repo variables `SENTRY_ORG`, `SENTRY_CLIENT_PROJECT` (client crashes) and `SENTRY_UPTIME_MONITOR_ID` (the id of the monitor of step 3: availability seen from outside). Without them the crash row says «no data» and the week does not pass. Planned downtime goes into the variable `SLO_PLANNED_WINDOWS` as `[{"from":"ISO","to":"ISO"}]`.
7. Write the date of each step here when done.
