# Analytics dashboards (/stats)

Product analytics (#100, plan «Аналітика гравців» 22.12) lives in the game's Postgres (`analytics_events`, `analytics_counters`, the `v_*` views). Pasha chose to read it with Grafana OSS on the same VPS, not a SaaS: no new processor of player data, nothing leaves the machine.

- Address: `https://<site>/stats/`, Grafana's own sign-in (user `admin`, no sign-up, no anonymous access).
- Files: `deploy/stats/` (compose project `rollisle-stats` in `/opt/rollisle-stats`, its own from the game). Caddy of the game proxies `/stats*` to `grafana:3000` (`deploy/playtest/Caddyfile`); before the install that path answers 502 and nothing else changes.
- Database access: role `rollisle_stats`, `SELECT` on `analytics_events`, `analytics_counters` and views named `v_*` only; read-only transactions, 30 s statement timeout, 5 connections. It cannot read users, sessions, matches or emails.
- Limits: 384 MB memory (about 240 MB at start), 0.5 CPU, a quarter of the game's CPU weight.
- Grafana sends nothing out: usage reports, update checks, news and plugin downloads are off.

## Install and update

From Pasha's Mac (admin SSH, the same as `deploy/playtest/install.sh`):

```sh
deploy/stats/install.sh <ssh host>
```

The script keeps two passwords in `/opt/rollisle-stats/env` (made once): the Grafana admin password (`sudo cat /opt/rollisle-stats/env`, change it in Grafana after the first sign-in) and the database password of `rollisle_stats`. Run it again after a change in `deploy/stats/` or after a migration adds a `v_*` view; Grafana restarts, the game does not.

Dashboards are JSON files in `deploy/stats/provisioning/dashboards/`; edits in the UI are not kept, change the file.

## Remove

`cd /opt/rollisle-stats && sudo docker compose --env-file env down -v`, then `DROP ROLE rollisle_stats` after `REVOKE`s in the game database. `/stats` then answers 502 until the Caddyfile line goes.
