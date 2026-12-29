# Playtest server (#58)

One Hetzner VPS for games with friends: the game server in two slots, Caddy and a Postgres container. Every match is saved (#63) and comes back after a restart of the server (#64); players rejoin by themselves. We stay on this VPS and grow it when it gets tight; Fly.io only comes back if one machine is not enough ([ADR 0009](../adr/0009-single-vps-hosting.md)).

The VPS also runs **cloudalert** (systemd service, its own user, `/opt/cloudalert`). Nothing here may change, restart or stop it. The game runs in Docker with memory and CPU limits (`deploy/playtest/compose.yml`).

## How an update gets there
1. `auto-merge.yml` merges a PR and starts `deploy-playtest.yml` (a merge made with `GITHUB_TOKEN` does not emit a `push` run; a merge by hand does).
2. The workflow builds two images, `rollisle-server` and `rollisle-web` (the built client, also at `/b/<sha>/`, and the Caddyfile), and pushes them to GHCR, tagged with the commit. The web image also carries the skin packs under `/skins/`, built and signed in the image build with the `SKIN_SIGNING_KEY` secret (the same key and the same bytes as the R2 publish); without that secret the site draws the grey board.
3. It connects over SSH as `rollisle-deploy`. The key can run only `env` and `deploy <commit sha> [--now]` (and the load test verbs). `env` first writes the game server's settings to `/opt/rollisle/server.env` (see «Server settings» below). The registry token goes through stdin, lives for that run and is not stored on the VPS.
4. The server pulls the images and rolls the update out without a break (ADR 0009):
   1. the new server starts in the free slot (`server-a` or `server-b`) and applies the migrations;
   2. once it is healthy, the site switches to the new client (`/var/lib/rollisle/site/current`) and Caddy reloads its config if the Caddyfile changed; open sockets stay;
   3. the old slot drains: Caddy sends new players to the new slot, the old one keeps its matches (requests for them are routed to it) and exits once the last one ends; the timer removes it within 2 minutes.

   If the new server does not get healthy, it is removed and the running version stays. While the previous version still finishes matches, the next update waits (`deferred`); the timer tries every 2 minutes, and after 6 hours the old slot is stopped and the running slot takes its matches from Postgres. A wait over an hour sends `ops.deploy` once.

Start by hand: Actions → Deploy playtest → Run workflow.

### Rollback
In this order, or the next merge deploys the bad change again within minutes:
1. **Hold** the deploys of merges: GitHub → Settings → Secrets and variables → Actions → Variables → `DEPLOY_HOLD` = the reason (for example `rollback 23.12, bad <sha>`). Merges still build and run their checks; their runs say «Deploys are on hold» and do not touch the VPS.
2. **Roll back:** Actions → Deploy playtest → Run workflow (main), `image_sha` = the full commit sha of an earlier good deploy. It rolls out like an update; without `DEPLOY_HOLD` the run refuses. A rollback that fails, is cancelled in the queue or only waits behind older matches (`deferred`) goes red and sends `ops.deploy`.
   - **Urgent (`now`):** tick `now` in the same form, or run it again with `now` after a red `deferred`. No slot is left playing another version (server side; an open tab keeps its client code until it is back on the hub after its next room, where it reloads once for the server's build, З394): the slot that still finishes older matches is stopped instead of waited for, and once the target version is healthy, the slot it replaces is stopped instead of drained. Their matches are saved and resume on the target version; open tabs reconnect within seconds (twice, if both slots had matches; a match of another `ENGINE_VERSION` waits up to 5 min, then ends as below). A plain rollback that went green still leaves the replaced slot draining its matches on the bad version: run it again with `now` (the same `image_sha`) and that slot is stopped too. A lobby that has not started yet is not stored and closes. A match whose `ENGINE_VERSION` differs from the running slot's ends as abandoned (`recovery.ts`), so use `now` only when the wait costs more than those matches. An urgent fix forward goes the same way: `image_sha` = the sha of the fix's merge (its build ran), with `now`.
   - Until `install.sh` has run once with this change, the VPS does not know `--now` (the run goes red without pulling). Meanwhile run the rollback without `now`; when it goes red with `deferred: server-X …`, on the VPS (ops user): `sudo docker stop -t 30 rollisle-server-X-1 && sudo rollisle-deploy apply`. The stop is the same SIGTERM, with the same `ENGINE_VERSION` caveat. Once `running: <sha> in server-X` shows, stop the other slot the same way (`sudo docker stop -t 30 rollisle-server-Y-1`, Y the other letter), or its matches stay on the bad version until they end.
3. **Fix main:** revert the bad PR (or merge the fix) and let its checks go green.
4. **Release the hold:** delete `DEPLOY_HOLD`, then Run workflow (main, `image_sha` empty) so the fixed main goes out now.

A bad migration as well: roll back the version first (steps 1–2), then `sudo rollisle-deploy restore <dump from before it>` on the VPS: the restore checks the dump with the running version's image, so it must already be the old one.

Migrations only go forward and run while the previous release still serves its matches: add columns nullable or with defaults, drop them in a later release. An older server meets the newer schema, so roll back past a migration only with a dump from before it.

## On the VPS
| What | Where |
| --- | --- |
| Update script (root) | `/usr/local/sbin/rollisle-deploy` |
| The only command of the deploy key | `/usr/local/bin/rollisle-deploy-ssh` |
| Load test's side (`loadtest …` of the deploy key, `docs/ops/load-test.md`) | `/usr/local/sbin/rollisle-loadtest` → `/usr/local/lib/rollisle-loadtest/` |
| Compose file, `env` with `SITE_ADDRESS` | `/opt/rollisle/` |
| Running and waiting version | `/var/lib/rollisle/current`, `pending` |
| Slots: which is active, the version in each | `/var/lib/rollisle/active-slot`, `slot-a`, `slot-b` |
| Client and Caddyfile of each release (14 days, newest 30) | `/var/lib/rollisle/site/releases/`, `current` link, `Caddyfile` |
| Drain token (old slot, from inside its container) | `INTERNAL_TOKEN` in `/opt/rollisle/env` |
| Analytics pseudonym key (#100, never change it) | `ANALYTICS_SECRET` in `/opt/rollisle/env` |
| Retry timer | `rollisle-deploy.timer` |
| Host check every 5 min (disk, memory, OOM, containers, dump age) | `rollisle-hostcheck.timer` → `/usr/local/sbin/rollisle-hostcheck` |
| Sample for the error budget every minute (site answers, slot counters) | `rollisle-slo.timer` → `/usr/local/sbin/rollisle-slo`, samples in `/var/lib/rollisle/slo/` |
| Alerts (Sentry event, tag `ops`; DSN from `server.env`) | `/usr/local/sbin/rollisle-alert` |
| HTTPS certificate (Caddy renews it) | Docker volume `rollisle_caddy-data` |
| Database (Postgres 17.12) | container `rollisle-db-1`, Docker volume `rollisle_pg-data` |
| Logins, email codes, Sentry (written by the deploy) | `/opt/rollisle/server.env` (root only) |
| Database password, guest session secret (#69) | `DB_PASSWORD`, `AUTH_SECRET` in `/opt/rollisle/env` (root only) |
| Docker kept out of unattended-upgrades (upgraded by hand, below) | `/etc/apt/apt.conf.d/51rollisle-docker` |
| Nightly dumps, last 7 days | `/var/backups/rollisle/` (`rollisle-backup.timer`, 03:30 UTC) |

These files are copies of `deploy/playtest/`. The workflow updates only the images and the files inside them (client, Caddyfile), so after a change to `compose.yml`, the scripts or the units, run `deploy/playtest/install.sh` again. A changed `compose.yml` restarts everything once: it waits for an empty server (at most 6 hours).

## Docker updates
Ubuntu patches itself, except Docker (`docker.io`, `containerd`, `runc`, `docker-compose-v2`): an upgrade restarts
every container, the database too. Upgrade it by hand **on the first Monday of the month**, and the same day when
Ubuntu publishes a security notice for Docker, containerd or runc, at a quiet hour (04:00–06:00 Kyiv). **VPS:**
```bash
sudo apt-get update -q && apt list --upgradable 2> /dev/null | grep -E '^(docker|containerd|runc)' || echo 'nothing to do'
sudo docker exec rollisle-db-1 psql -U rollisle -XAtc "select count(*) from matches where status in ('playing','paused')"
sudo apt-get install -y --only-upgrade docker.io containerd runc docker-compose-v2   # only if the count above is 0
sudo rollisle-deploy apply   # starts the active game slot now instead of at the next timer run
sudo rollisle-hostcheck && curl -fsS https://play.rollisle.com/game/healthz
```
The database and Caddy come back by themselves; `rollisle-hostcheck` prints `host check: ok`.
Check that the rule is in place: `apt-config dump | grep -A3 Package-Blacklist` lists `^docker`, `^containerd`,
`^runc$`.

## Server settings
Sign-in with Google, Apple and Discord, email codes and Sentry (#109, #209, #74) come from GitHub: every deploy sends them with `env`, and `rollisle-deploy` writes the non-empty ones to `/opt/rollisle/server.env`, the server's `env_file`. It accepts only the names in its `ENV_NAMES` list, never the database password or the session secret. A changed file starts the running version again in the other slot, like an update: matches in progress finish on the old slot (ADR 0009). To change a value: edit it in GitHub, then Actions → Deploy playtest → Run workflow.

| Server variable | GitHub |
| --- | --- |
| `WEB_ORIGIN`, `BETTER_AUTH_URL` | variable `PLAYTEST_WEB_ORIGIN`, e.g. `https://play.rollisle.com` |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | variables `SENTRY_SERVER_DSN`, `PLAYTEST_SENTRY_ENVIRONMENT` |
| `GOOGLE_CLIENT_ID`, `DISCORD_CLIENT_ID`, `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID` | variables of the same names |
| `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_SECRET`, `APPLE_PRIVATE_KEY` | secrets of the same names |
| `EMAIL_PROVIDER`, `EMAIL_FROM` | variables of the same names |
| `EMAIL_RESEND_KEY`, `EMAIL_POSTMARK_TOKEN` | secrets of the same names |

The browser's Sentry DSN (variable `SENTRY_CLIENT_DSN`) is built into the web image. Caddy sends `/api/*` to the server without the `/game` prefix: the providers return to `{origin}/api/auth/callback/<provider>`.

## Database
The database has no published port and sits on an internal Docker network that only the game server joins. `install.sh` makes the password and the guest session secret once (`openssl rand`) and keeps them on later runs; they never go to GitHub. A new `AUTH_SECRET` would sign every guest out. The data volume keeps the password it was created with, so do not change `DB_PASSWORD` by hand. The game server applies the migrations (`packages/server/migrations/`) when it starts, before it takes players. An update recreates only the game containers; the database container and its volume stay.

```bash
sudo rollisle-backup                                         # dump now
sudo ls -l /var/backups/rollisle/                            # dumps
sudo docker exec -it rollisle-db-1 psql -U rollisle rollisle # SQL console
```

**Restore a dump** (ends the open matches): one command, no other step before or after it.

```bash
sudo rollisle-deploy restore /var/backups/rollisle/<file>.dump   # players deleted since are deleted again (З830)
```

It holds the deploy lock (the timer and a deploy wait), stops both slots, restores into a new database with
`--exit-on-error`, ends the matches that were live in the dump, checks the result with
`packages/server/scripts/verify-restore.ts` (the running version's image), and only then swaps it in and starts the
active slot. Any failure leaves the database as it was and starts the game again. The previous database stays as
`rollisle_before_restore`; a second restore first dumps it to
`/var/backups/rollisle/rollisle-before-restore-<utc>.dump`, so taking the wrong dump first loses nothing. A good run
ends with `running: <sha> in server-<slot> on the restored database`. After the loss of the whole VPS:
[disaster-recovery.md](disaster-recovery.md).

Back to the database from before the restore:
```bash
sudo docker exec rollisle-db-1 psql -U rollisle -d postgres -c 'ALTER DATABASE rollisle_before_restore WITH ALLOW_CONNECTIONS true'
sudo docker exec rollisle-db-1 pg_dump -U rollisle -d rollisle_before_restore --format=custom | sudo tee /var/backups/rollisle/rollisle-back.dump > /dev/null
sudo rollisle-deploy restore /var/backups/rollisle/rollisle-back.dump
```

Before an update with new migrations `rollisle-deploy` dumps the database once per version. If only the off-site copy
of that dump fails (R2 down), the update goes on with the local dump and `ops.backup` reports the upload.

These dumps live on the same disk as the database: they help against a bad migration or a mistake. Against losing the VPS, each night's dump also goes encrypted to R2 once set up ([backups.md](backups.md)).

```bash
sudo rollisle-deploy apply                                  # try a waiting update now
sudo docker compose -p rollisle ps                          # state
sudo docker compose -p rollisle logs -f --tail 100 server-a server-b   # log
```

A waiting update that fails later goes to the alert channel (`rollisle-alert`, Sentry tag `ops`, kind `ops.deploy`). To see what runs and why, read `/var/lib/rollisle/current` and `sudo journalctl -u rollisle-deploy.service`. An update whose image brings new migrations first runs `rollisle-backup` (local and off-site); without a good dump it waits.

An update that waits for a draining slot (or a compose change that waits for an empty server) goes at once with the line below; the draining slot is stopped and its matches move to the running one from Postgres:

```bash
sudo MAX_WAIT_SEC=0 rollisle-deploy apply
```

## GitHub settings
After an update the job opens `PLAYTEST_WEB_ORIGIN` (`https://play.rollisle.com`): the page must be the game and `/api/config` must say `shopEnabled: false`; both lines stay in the job's log and summary (release checklist rows 12 and 13).

Secret `PLAYTEST_DEPLOY_KEY`; variables `PLAYTEST_HOST` (`<ip>.sslip.io`), `PLAYTEST_SSH_PORT`, `PLAYTEST_KNOWN_HOSTS` (the server's host key line, `[<host>]:<port> ssh-ed25519 …`).

## First setup
`deploy/playtest/install.sh <ssh host> <site host> <deploy public key file>` from a machine with admin SSH access. It can be run again. It installs Docker from the Ubuntu packages, opens ports 80 and 443 in ufw, creates `rollisle-deploy` and adds it to the SSH `AllowUsers` in a separate file, makes the database password, the guest session secret and the drain token, installs `age` (pinned release) and turns on the nightly dump. The deploy public key is the key part of `~rollisle-deploy/.ssh/authorized_keys` on the VPS.

Analytics dashboards on this machine (Grafana at `stats.<site>`): [stats.md](stats.md).
