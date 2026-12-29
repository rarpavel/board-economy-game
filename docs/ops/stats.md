# Analytics dashboards (stats.<site>)

Product analytics (#100, plan «Аналітика гравців» 22.12) lives in the game's Postgres (`analytics_events`, `analytics_counters`, the `v_*` views). Pasha chose to read it with Grafana OSS on the same VPS, not a SaaS: no new processor of player data, nothing leaves the machine.

- Address: `https://stats.<site>/` (for the sslip.io address the name resolves by itself; for a real domain add a DNS record `stats.<site>` to the VPS). Grafana's own sign-in: user `admin`, no sign-up, no anonymous access.
- Its own origin on purpose: the game keeps the player's sign-in in `localStorage`, so a Grafana bug on the game's origin could read it.
- Files: `deploy/stats/` (compose project `rollisle-stats` in `/opt/rollisle-stats`, apart from the game). The game's Caddy proxies `stats.<site>` to `grafana:3000` (`deploy/playtest/Caddyfile`); that file arrives with the next game release. Before the install the name answers 502 and nothing else changes.
- Database access: role `rollisle_stats` with `SELECT` on `analytics_events`, `analytics_counters` and views named `v_*` only; it cannot read the rows of users, sessions, matches or emails (only the counts in `v_signups_daily`, `v_matches_daily`, `v_first_match_daily` and `v_returns_daily`), and cannot write. Its sessions start read-only with a 30 s statement timeout and at most 5 connections (defaults a session could change; the grants are the boundary).
- Limits: 384 MB memory (about 240 MB at start), 0.5 CPU, a quarter of the game's CPU weight.
- Grafana sends nothing out: usage reports, update checks, news and plugin downloads are off.

## Install and update

After a game release with the Caddyfile above, from Pasha's Mac (admin SSH, the same as `deploy/playtest/install.sh`):

```sh
deploy/stats/install.sh <ssh host>
```

The script keeps two passwords in `/opt/rollisle-stats/env` (made once): the Grafana admin password (`sudo cat /opt/rollisle-stats/env`; change it in Grafana after the first sign-in, then the file's value is stale) and the database password of `rollisle_stats`. Run it again after a change in `deploy/stats/` or after a migration adds a `v_*` view; Grafana restarts, the game does not.

Dashboards are JSON files in `deploy/stats/provisioning/dashboards/`; edits in the UI are not kept, change the file. `product.json` («Rollisle: гравці і партії») shows new players and accounts (those still in the database: guests without matches leave after 7 days), matches (solo or with friends, finished, minutes), how seats leave a match, the top tapped buttons, screen views, opened cells, returns after the first match (next day, within 7 days, 6–8 days), the first match started and played to the end, and the share of finished matches with no level built plus trades per match, by kind of table (`v_build_share_daily`, spec §25 З194: above ~15 % at tables of people only, the rules of selling between people come back for review), and the 8-week rule (D187, #130): D7 and the share of finished matches with 2 or more people for each of the last 8 full weeks, with the verdict over all of them. Players, matches, the first match and returns count everyone (service figures from the game's tables, through the `v_signups_daily`, `v_matches_daily`, `v_first_match_daily`, `v_returns_daily` and `v_build_share_daily` views: counts only; retention audit H5, because consent is asked after the first match); everything else counts only players who agreed to analytics. The consent-based `v_d1_d7` and `v_first_match_finished` stay in the database for comparison; the weekly targets script (`pnpm --filter @rollisle/server metrics`) reads the new views for the first match, D1 and D7. A deleted account leaves its seats without a user (D90), so past days of the new views can shrink, as `v_signups_daily` does.

## Remove

`cd /opt/rollisle-stats && sudo docker compose --env-file env down -v`, then `DROP OWNED BY rollisle_stats; DROP ROLE rollisle_stats` in the game database. `stats.<site>` then answers 502 until its block leaves the Caddyfile.
