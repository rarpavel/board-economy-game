# Playtest server (#58)

One Hetzner VPS for games with friends, stage A: one process, no match recovery. A restart of the server ends every match. Production hosting (Fly.io, Cloudflare; spec §16, ADR 0001) is separate and comes with #72.

The VPS also runs **cloudalert** (systemd service, its own user, `/opt/cloudalert`). Nothing here may change, restart or stop it. The game runs in Docker with memory and CPU limits (`deploy/playtest/compose.yml`).

## How an update gets there
1. `auto-merge.yml` merges a PR and starts `deploy-playtest.yml` (a merge made with `GITHUB_TOKEN` does not emit a `push` run; a merge by hand does).
2. The workflow builds two images, `rollisle-server` and `rollisle-web` (Caddy + built client), and pushes them to GHCR, tagged with the commit.
3. It connects over SSH as `rollisle-deploy`. The key can run only `deploy <commit sha>`. The registry token goes through stdin, lives for that run and is not stored on the VPS.
4. The server pulls the images. If someone has a game open, the update waits (`deferred` in the run summary): a timer tries again every 2 minutes, for at most 6 hours. If the new containers do not get healthy, the previous version starts again.

Start by hand: Actions → Deploy playtest → Run workflow. **Rollback:** the same, with `image_sha` = the full commit sha of an earlier deploy.

## On the VPS
| What | Where |
| --- | --- |
| Update script (root) | `/usr/local/sbin/rollisle-deploy` |
| The only command of the deploy key | `/usr/local/bin/rollisle-deploy-ssh` |
| Compose file, `env` with `SITE_ADDRESS` | `/opt/rollisle/` |
| Running and waiting version | `/var/lib/rollisle/current`, `pending` |
| Retry timer | `rollisle-deploy.timer` |
| HTTPS certificate (Caddy renews it) | Docker volume `rollisle_caddy-data` |

These files are copies of `deploy/playtest/`. The workflow updates only the images, so after a change to `compose.yml`, the scripts or the units, run `deploy/playtest/install.sh` again.

```bash
sudo rollisle-deploy apply                                  # try a waiting update now
sudo docker compose -p rollisle ps                          # state
sudo docker compose -p rollisle logs -f --tail 100 server   # log
```

A waiting update that fails later does not show in GitHub: the run was already green. To see what runs and why, read `/var/lib/rollisle/current` and `sudo journalctl -u rollisle-deploy.service`.

A rollback also waits for an empty server. To switch at once and end the open matches:

```bash
sudo MAX_WAIT_SEC=0 rollisle-deploy apply
```

## GitHub settings
Secret `PLAYTEST_DEPLOY_KEY`; variables `PLAYTEST_HOST` (`<ip>.sslip.io`), `PLAYTEST_SSH_PORT`, `PLAYTEST_KNOWN_HOSTS` (the server's host key line, `[<host>]:<port> ssh-ed25519 …`).

## First setup
`deploy/playtest/install.sh <ssh host> <site host> <deploy public key file>` from a machine with admin SSH access. It can be run again. It installs Docker from the Ubuntu packages, opens ports 80 and 443 in ufw, creates `rollisle-deploy` and adds it to the SSH `AllowUsers` in a separate file.
