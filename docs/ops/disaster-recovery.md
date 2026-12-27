# Disaster recovery: the VPS is gone

The one document for bringing the game back on a new machine, from «buy a VPS» to «a guest signs in». Production is
one VPS ([ADR 0009](../adr/0009-single-vps-hosting.md), [playtest.md](playtest.md)); its database is dumped every
night and the dump, with a copy of the few secrets a new machine needs, goes encrypted to R2
([backups.md](backups.md)). For a bad migration or a mistake on a living VPS this page is not needed: run
`sudo rollisle-deploy restore /var/backups/rollisle/<file>.dump` there.

**Loses:** everything after the newest dump (at most 24 hours, less after an update with migrations, which dumps
first). Matches live at that dump end as abandoned. **Takes:** about 2–4 hours, most of it waiting for DNS and the
first build. Write the time of every drill at the end of this page.

## What you need, and where it lives

| Thing | Where | If it is lost too |
| --- | --- | --- |
| age private key of the backups | password manager + one offline copy | every dump is unreadable: no recovery |
| Admin SSH key | the Mac (`ssh-add -l`) | make a new one; the provider's web console gets you in once (step 1) |
| Hosting account (Hetzner), its 2FA codes | password manager | provider's account recovery |
| Cloudflare account (R2), Vercel (DNS), GitHub | password manager | each provider's account recovery |
| Tools on the Mac | `brew install age awscli` (age ≥ 1.3: the key is post-quantum) | — |

## Steps

Commands marked **Mac** run in the repository on the Mac; **VPS** run over SSH as the admin user.

1. **New VPS.** In the provider's console: Ubuntu 24.04 LTS, at least the size of the old one, your SSH key, a
   firewall that allows 22, 80 and 443. Note its IPv4. Make the admin user as on the old machine (`ops`, sudo, your
   key) and check `ssh <admin>@<ip>` works. Then allow that user by name, because step 5 limits SSH to the users
   named in `AllowUsers` and refuses to run while only the deploy user would be left. **VPS:**
   ```bash
   echo 'AllowUsers <admin>' | sudo tee /etc/ssh/sshd_config.d/20-admin.conf && sudo sshd -t && sudo systemctl reload ssh
   ```
   `<admin>` is the admin user's exact name; root can no longer log in over SSH after this. Check in a second
   terminal that `ssh <admin>@<ip>` still works before you close the first.
2. **DNS.** In Vercel (domain `rollisle.com`), point `play`, `stats` and the apex/`www` records at the new IP, TTL
   60 s. They take minutes to an hour; go on meanwhile.
3. **Newest dump and its secrets from R2. Mac:**
   ```bash
   # An R2 API token with Object Read on the backup bucket (Cloudflare → R2 → Manage API tokens); a new one is fine.
   export AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… AWS_DEFAULT_REGION=auto
   r2=https://<account id>.r2.cloudflarestorage.com
   aws s3 ls --endpoint-url "$r2" s3://rollisle-backups/backups/ --recursive | sort | tail -n 4
   # the newest pair: …/rollisle-<utc>.dump.age and …/rollisle-<utc>.env.age (the same <utc>)
   aws s3 cp --endpoint-url "$r2" s3://rollisle-backups/<key>.dump.age db.dump.age
   aws s3 cp --endpoint-url "$r2" s3://rollisle-backups/<key>.env.age env.age
   # the private key from the password manager into key.txt (umask 077), then:
   age --decrypt --identity key.txt --output db.dump db.dump.age
   age --decrypt --identity key.txt --output restore.env env.age
   ```
   `restore.env` holds the session secret(s), the derived-keys seed, the analytics key and the site names. Do not
   open it in an editor that syncs, and never paste it anywhere.
4. **New deploy key pair** (the private half of the old one is only in a GitHub secret and cannot be read). **Mac:**
   ```bash
   ssh-keygen -t ed25519 -N '' -C rollisle-deploy -f deploy_key
   ```
   GitHub → Settings → Secrets: `PLAYTEST_DEPLOY_KEY` = the content of `deploy_key`. Variables: `PLAYTEST_HOST` = the
   new SSH host name (for example `<ip>.sslip.io` or the IP), `PLAYTEST_SSH_PORT` = 22, `PLAYTEST_KNOWN_HOSTS` = the
   output of `ssh-keyscan -t ed25519 -p 22 <ip>` (the line `[<host>]:22 ssh-ed25519 …` for a non-default port).
5. **Install, with the old secrets. Mac:**
   ```bash
   RESTORE_ENV=restore.env deploy/playtest/install.sh <admin>@<ip> play.rollisle.com deploy_key.pub
   ```
   The other host names come from `restore.env` too. The script refuses a file that is not a decrypted `.env.age`.
6. **First deploy.** GitHub → Actions → Deploy playtest → Run workflow (main). It writes `server.env` and
   `backup.env` and starts the newest release on an empty database. Wait for green.
7. **Restore.** **Mac:** `scp db.dump <admin>@<ip>:/tmp/db.dump`. **VPS:**
   ```bash
   sudo rollisle-deploy restore /tmp/db.dump && sudo rm /tmp/db.dump
   ```
   A good run prints `ended N matches that were live in the dump`, `restore check: … migrations <n>` and ends with
   `running: <sha> in server-<slot> on the restored database`. Any failure changes nothing; read the line above it.
8. **Dashboards** (only if Grafana ran before): **Mac:** `deploy/stats/install.sh <admin>@<ip>`.
9. **Check.**
   - `curl -fsS https://play.rollisle.com/game/healthz` answers once DNS points at the new IP.
   - A guest from before signs in by itself: open the site in a browser that played before the loss; the nick and
     progress are there.
   - **VPS:** `sudo rollisle-backup` prints `off-site copy: …dump.age … and .env.age`; `sudo rollisle-hostcheck`
     prints `host check: ok`.
   - GitHub → Actions → Backup → Run workflow: green.
10. **Clean up. Mac:** `rm -P db.dump db.dump.age env.age restore.env key.txt deploy_key deploy_key.pub` (or `rm` and
    empty the bin). Revoke the R2 token of step 3 if you made one. In the hosting console, delete the old VPS if it is
    still listed.

## Admin access without the usual laptop
The VPS itself is fine but the admin SSH key is not at hand: Hetzner Cloud Console → the server → **Console** (a
browser terminal, sign in as the admin user), or **Rescue** → enable → reboot to mount the disk. From there add a new
public key to `~<admin>/.ssh/authorized_keys`. Keep a second admin key (with its passphrase) in the password manager
so this is a fallback, not the plan.

## After a recovery
- **Repeat what support did after the dump's time.** The dump knows nothing of later `support.ts delete` runs and
  moderation decisions (suspensions, nick resets, closed reports): a deleted player is back and can sign in. Take
  every entry of the ops log («Rollisle ops log», [support.md](support.md)) newer than the dump's time from its file name
  (`rollisle-<utc>.dump`) and run it again. Deletions a player asked for in the game before the dump finish by
  themselves.
- Sentry: the uptime monitor already watches `https://play.rollisle.com/game/healthz`; nothing to change.
- If the old machine might have been compromised (not just lost), rotate the secrets afterwards: [secrets.md](secrets.md).

## Drills
Once a quarter run steps 1–9 on a throwaway VPS against a copy (a different site name, for example `<ip>.sslip.io`,
and skip step 2), then delete it. Write the date and the time from step 1 to a green step 9 here.

| Date | Time | Notes |
| --- | --- | --- |
| — | — | not yet run |
