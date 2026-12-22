# Playtest server (#58)

One Hetzner VPS for games with friends: the game server in two slots, Caddy and a Postgres container. Every match is saved (#63) and comes back after a restart of the server (#64); players rejoin by themselves. We stay on this VPS and grow it when it gets tight; Fly.io only comes back if one machine is not enough ([ADR 0009](../adr/0009-single-vps-hosting.md)).

The VPS also runs **cloudalert** (systemd service, its own user, `/opt/cloudalert`). Nothing here may change, restart or stop it. The game runs in Docker with memory and CPU limits (`deploy/playtest/compose.yml`).

## How an update gets there
1. `auto-merge.yml` merges a PR and starts `deploy-playtest.yml` (a merge made with `GITHUB_TOKEN` does not emit a `push` run; a merge by hand does).
2. The workflow builds two images, `rollisle-server` and `rollisle-web` (the built client, also at `/b/<sha>/`, and the Caddyfile), and pushes them to GHCR, tagged with the commit. The web image also carries the skin packs under `/skins/`, built and signed in the image build with the `SKIN_SIGNING_KEY` secret (the same key and the same bytes as the R2 publish); without that secret the site draws the grey board.
3. It connects over SSH as `rollisle-deploy`. The key can run only `deploy <commit sha>`. The registry token goes through stdin, lives for that run and is not stored on the VPS.
4. The server pulls the images and rolls the update out without a break (ADR 0009):
   1. the new server starts in the free slot (`server-a` or `server-b`) and applies the migrations;
   2. once it is healthy, the site switches to the new client (`/var/lib/rollisle/site/current`) and Caddy reloads its config if the Caddyfile changed; open sockets stay;
   3. the old slot drains: Caddy sends new players to the new slot, the old one keeps its matches (requests for them are routed to it) and exits once the last one ends; the timer removes it within 2 minutes.

   If the new server does not get healthy, it is removed and the running version stays. While the previous version still finishes matches, the next update waits (`deferred`); the timer tries every 2 minutes, and after 6 hours the old slot is stopped and the running slot takes its matches from Postgres.

Start by hand: Actions → Deploy playtest → Run workflow. **Rollback:** the same, with `image_sha` = the full commit sha of an earlier deploy; it rolls out like an update. Migrations only go forward and run while the previous release still serves its matches: add columns nullable or with defaults, drop them in a later release. An older server meets the newer schema, so roll back past a migration only with a dump from before it.

## On the VPS
| What | Where |
| --- | --- |
| Update script (root) | `/usr/local/sbin/rollisle-deploy` |
| The only command of the deploy key | `/usr/local/bin/rollisle-deploy-ssh` |
| Compose file, `env` with `SITE_ADDRESS` | `/opt/rollisle/` |
| Running and waiting version | `/var/lib/rollisle/current`, `pending` |
| Slots: which is active, the version in each | `/var/lib/rollisle/active-slot`, `slot-a`, `slot-b` |
| Client and Caddyfile of each release (14 days) | `/var/lib/rollisle/site/releases/`, `current` link, `Caddyfile` |
| Drain token (old slot, from inside its container) | `INTERNAL_TOKEN` in `/opt/rollisle/env` |
| Retry timer | `rollisle-deploy.timer` |
| HTTPS certificate (Caddy renews it) | Docker volume `rollisle_caddy-data` |
| Database (Postgres 17.12) | container `rollisle-db-1`, Docker volume `rollisle_pg-data` |
| Database password, guest session secret (#69) | `DB_PASSWORD`, `AUTH_SECRET` in `/opt/rollisle/env` (root only) |
| Nightly dumps, last 7 days | `/var/backups/rollisle/` (`rollisle-backup.timer`, 03:30 UTC) |

These files are copies of `deploy/playtest/`. The workflow updates only the images and the files inside them (client, Caddyfile), so after a change to `compose.yml`, the scripts or the units, run `deploy/playtest/install.sh` again. A changed `compose.yml` restarts everything once: it waits for an empty server (at most 6 hours).

## Database
The database has no published port and sits on an internal Docker network that only the game server joins. `install.sh` makes the password and the guest session secret once (`openssl rand`) and keeps them on later runs; they never go to GitHub. A new `AUTH_SECRET` would sign every guest out. The data volume keeps the password it was created with, so do not change `DB_PASSWORD` by hand. The game server applies the migrations (`packages/server/migrations/`) when it starts, before it takes players. An update recreates only the game containers; the database container and its volume stay.

```bash
sudo rollisle-backup                                         # dump now
sudo ls -l /var/backups/rollisle/                            # dumps
sudo docker exec -it rollisle-db-1 psql -U rollisle rollisle # SQL console
```

**Restore a dump** (ends the open matches):

```bash
sudo docker compose -p rollisle stop server-a server-b
sudo docker exec rollisle-db-1 sh -c 'dropdb -U rollisle rollisle && createdb -U rollisle rollisle'
sudo docker exec -i rollisle-db-1 pg_restore -U rollisle -d rollisle --no-owner < /var/backups/rollisle/<file>.dump
sudo rollisle-deploy apply   # starts the active slot again
```

The dumps live on the same disk as the database: they help against a bad migration or a mistake, not against losing the VPS.

```bash
sudo rollisle-deploy apply                                  # try a waiting update now
sudo docker compose -p rollisle ps                          # state
sudo docker compose -p rollisle logs -f --tail 100 server-a server-b   # log
```

A waiting update that fails later does not show in GitHub: the run was already green. To see what runs and why, read `/var/lib/rollisle/current` and `sudo journalctl -u rollisle-deploy.service`.

An update that waits for a draining slot (or a compose change that waits for an empty server) goes at once with the line below; the draining slot is stopped and its matches move to the running one from Postgres:

```bash
sudo MAX_WAIT_SEC=0 rollisle-deploy apply
```

## GitHub settings
Secret `PLAYTEST_DEPLOY_KEY`; variables `PLAYTEST_HOST` (`<ip>.sslip.io`), `PLAYTEST_SSH_PORT`, `PLAYTEST_KNOWN_HOSTS` (the server's host key line, `[<host>]:<port> ssh-ed25519 …`).

## First setup
`deploy/playtest/install.sh <ssh host> <site host> <deploy public key file>` from a machine with admin SSH access. It can be run again. It installs Docker from the Ubuntu packages, opens ports 80 and 443 in ufw, creates `rollisle-deploy` and adds it to the SSH `AllowUsers` in a separate file, makes the database password, the guest session secret and the drain token and turns on the nightly dump. The deploy public key is the key part of `~rollisle-deploy/.ssh/authorized_keys` on the VPS.
