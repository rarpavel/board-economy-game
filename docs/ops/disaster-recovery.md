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
   firewall that allows 2222, 80 and 443. SSH listens on 2222, because some networks block outgoing port 22 (check
   yours: `nc -vz -G 6 github.com 22`). Put this in the «Cloud config» field when you create the server:
   ```yaml
   #cloud-config
   write_files:
     - path: /etc/ssh/sshd_config.d/10-port.conf
       content: |
         Port 22
         Port 2222
   runcmd:
     - systemctl daemon-reload
     - systemctl restart ssh.socket
     - systemctl try-restart ssh.service
   ```
   Note its IPv4 and add it to `~/.ssh/config` on the Mac, so that every `ssh`, `scp` and `install.sh` below uses the
   port:
   ```
   Host <ip>
     Port 2222
     IdentityFile ~/.ssh/<admin key>
   ```
   Make the admin user as on the old machine (`ops`, sudo, your key) and check `ssh <admin>@<ip>` works. Then allow that user by name, because step 5 limits SSH to the users
   named in `AllowUsers` and refuses to run while only the deploy user would be left. **VPS:**
   ```bash
   echo 'AllowUsers <admin>' | sudo tee /etc/ssh/sshd_config.d/20-admin.conf && sudo sshd -t && sudo systemctl reload ssh
   ```
   `<admin>` is the admin user's exact name; root can no longer log in over SSH after this. Check in a second
   terminal that `ssh <admin>@<ip>` still works before you close the first.
2. **DNS.** In Vercel (domain `rollisle.com`), point `play` and `stats.play` at the new IP, TTL 60 s. They
   take minutes to an hour; go on meanwhile. Leave the apex and `www` alone: since 27.12 they are the landing page on
   Vercel, which sends old invite links on to `play` itself.
3. **Newest dump and its secrets from R2. Mac:**
   ```bash
   # An R2 API token with Object Read on the backup bucket (Cloudflare → R2 → Manage API tokens); a new one is fine.
   export AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… AWS_DEFAULT_REGION=auto
   r2=https://<account id>.r2.cloudflarestorage.com
   aws s3 ls --endpoint-url "$r2" s3://rollisle-backups/backups/ --recursive | sort | tail -n 4
   # the newest pair: …/rollisle-<utc>.dump.age and …/rollisle-<utc>.env.age (the same <utc>)
   aws s3 cp --endpoint-url "$r2" s3://rollisle-backups/<key>.dump.age db.dump.age
   aws s3 cp --endpoint-url "$r2" s3://rollisle-backups/<key>.env.age env.age
   # the newest list of deleted players from BEFORE the loss (a new machine sends its own, nearly empty ones), never one
   # older than the dump: …/rollisle-<utc>.deletions.age. None at all: nobody was deleted, leave it out in step 7
   aws s3 ls --endpoint-url "$r2" s3://rollisle-backups/backups/ --recursive | grep 'deletions\.age$' | sort | tail -n 5
   aws s3 cp --endpoint-url "$r2" s3://rollisle-backups/<key>.deletions.age deletions.age
   # or download the pair in the Cloudflare dashboard (no token needed): the folder comes in front of the file names
   # (backups_<yyyy>_<mm>_<dd>_rollisle-<utc>.dump.age); rename them to db.dump.age and env.age
   # the private key from the password manager into key.txt (umask 077), then:
   age --decrypt --identity key.txt --output db.dump db.dump.age
   age --decrypt --identity key.txt --output restore.env env.age
   age --decrypt --identity key.txt --output deletions.list deletions.age
   ```
   `restore.env` holds the session secret(s), the derived-keys seed, the analytics key and the site names. Do not
   open it in an editor that syncs, and never paste it anywhere.
4. **New deploy key pair** (the private half of the old one is only in a GitHub secret and cannot be read). **Mac:**
   ```bash
   ssh-keygen -t ed25519 -N '' -C rollisle-deploy -f deploy_key
   ```
   GitHub → Settings → Secrets: `PLAYTEST_DEPLOY_KEY` = the content of `deploy_key`. Variables: `PLAYTEST_HOST` = the
   new SSH host name (for example `<ip>.sslip.io` or the IP), `PLAYTEST_SSH_PORT` = 2222, `PLAYTEST_KNOWN_HOSTS` =
   the output of `ssh-keyscan -t ed25519 -p 2222 <ip>`, with the name of `PLAYTEST_HOST` in the brackets:
   `[<host>]:2222 ssh-ed25519 …`.
5. **Install, with the old secrets. Mac:**
   ```bash
   # without the names that live on Vercel, if an old backup still has them
   aliases=$(sed -n 's/^SITE_ALIASES=//p' restore.env | tr -d ' ' | tr ',' '\n' | grep -vxE '(www\.)?rollisle\.com' | paste -sd, -)
   RESTORE_ENV=restore.env deploy/playtest/install.sh <admin>@<ip> play.rollisle.com deploy_key.pub "${aliases:+$aliases,}<ip>.sslip.io"
   ```
   The fourth argument is the whole list of the other host names: those of the old machine plus the new
   `<ip>.sslip.io`, because the deploy workflow checks `https://<PLAYTEST_HOST>/` (step 4). The script refuses a file
   that is not a decrypted `.env.age`. `rollisle.com` and `www.rollisle.com` do not belong in the list: Caddy would
   keep asking for certificates for names that point at Vercel.

   In a drill the site is `<ip>.sslip.io` and the fourth argument only `www.<ip>.sslip.io`: without it the production
   names come from `restore.env`, and it must differ from the site.
6. **First deploy.** GitHub → Actions → Deploy playtest → Run workflow (main). It writes `server.env` and
   `backup.env` and starts the newest release on an empty database. Wait for green.

   By hand, in a drill or when Actions is down. **Mac** (`gh auth refresh -s read:packages` once; `<sha>` = the full
   commit of the last green Deploy playtest run, `<site>` = the site of step 5):
   ```bash
   deploy() { ssh -i deploy_key -o IdentitiesOnly=yes -p 2222 rollisle-deploy@<ip> "$@"; }
   printf 'WEB_ORIGIN=https://%s\nBETTER_AUTH_URL=https://%s\n' <site> <site> | deploy env
   gh auth token | deploy "deploy <sha>"
   ```
   This leaves out the logins, email, Sentry and the off-site backup: after a real loss run the workflow as soon as
   it works again. In a drill leave them out on purpose, so that the copy never writes to the production bucket.
7. **Restore.** **Mac:** `scp db.dump deletions.list <admin>@<ip>:/tmp/`. **VPS:**
   ```bash
   sudo rollisle-deploy restore /tmp/db.dump /tmp/deletions.list && sudo rm /tmp/db.dump /tmp/deletions.list
   ```
   A good run prints `ended N matches that were live in the dump`, `restore check: … migrations <n>`,
   `deletions repeated: N players deleted again, …` and ends with
   `running: <sha> in server-<slot> on the restored database`. Any failure changes nothing; read the line above it.
8. **Dashboards** (only if Grafana ran before): **Mac:** `deploy/stats/install.sh <admin>@<ip>`.
9. **Check.**
   - `curl -fsS https://play.rollisle.com/game/healthz` answers once DNS points at the new IP.
   - A guest from before signs in by itself: open the site in a browser that played before the loss; the nick and
     progress are there.
   - **VPS:** `sudo rollisle-backup` prints `off-site copy: …dump.age … and .env.age`; `sudo rollisle-hostcheck`
     prints `host check: ok`.
   - GitHub → Actions → Backup → Run workflow: green.
   - In a drill: ask `https://<ip>.sslip.io/game/healthz` instead, `sudo rollisle-backup` prints `off-site copy: not set
     up`, and skip the Backup workflow (it and `play.rollisle.com` are the live production). After a real recovery with a
     deploy by hand, repeat the backup checks once the Deploy playtest workflow has run.
10. **Clean up. Mac:** `rm -P db.dump db.dump.age env.age restore.env deletions.age deletions.list key.txt deploy_key deploy_key.pub` (or `rm` and
    empty the bin). Revoke the R2 token of step 3 if you made one. In the hosting console, delete the old VPS if it is
    still listed.

## Admin access without the usual laptop
The VPS itself is fine but the admin SSH key is not at hand: Hetzner Cloud Console → the server → **Console** (a
browser terminal, sign in as the admin user), or **Rescue** → enable → reboot to mount the disk. From there add a new
public key to `~<admin>/.ssh/authorized_keys`. Keep a second admin key (with its passphrase) in the password manager
so this is a fallback, not the plan.

## After a recovery
- **Deleted players stay deleted** (З830): the restore repeats every deletion of the list, asked in the game or by
  `support.ts delete`, puts accounts in their 7 days of undo back there, and keeps those whose player changed their mind. Not covered: a
  deletion in the last 5 minutes before the machine was lost; deletions before the list existed (the release of
  З830); a guest or a support deletion made while a release older than З830 runs; after an earlier restore, a guest
  merged into an account before it.
- **Repeat what support did after the dump's time.** The dump knows nothing of later moderation decisions
  (suspensions, nick resets, closed reports) and corrected ages. Take every entry of the ops log («Rollisle ops log», [support.md](support.md)) newer than the dump's time from its file name
  (`rollisle-<utc>.dump`) and run it again, except `delete`. `adult` and `teen` take the id with `--replay`, since the code from the game is gone:
  `teen <userId> <YYYY-MM> --yes --replay`. Without it a 13–17 player can be back without their protection. both also erase that player's
  statistics and need `ANALYTICS_PID_KEY` (З824, З825).
- Sentry: the uptime monitor already watches `https://play.rollisle.com/game/healthz`; nothing to change.
- If the old machine might have been compromised (not just lost), rotate the secrets afterwards: [secrets.md](secrets.md).

## Drills
Once a quarter run steps 1–9 on a throwaway VPS against a copy (a different site name, for example `<ip>.sslip.io`,
with `www.<ip>.sslip.io` as the other name; skip step 2 and the GitHub part of step 4, deploy by hand in step 6), then
delete it: it holds a copy of the players' data and the session secrets. Write the date and the time from step 1 to
a green step 9 here.

| Date | Time | Notes |
| --- | --- | --- |
| 28.12.2026 | 5 min | Passed, with a second try of steps 5–6 (the other name was the site itself; now refused), on a CPX22 (install 46 s, deploy 38 s, restore 10 s); a guest from the dump stayed signed in. Not covered: DNS, the R2 download by token, the GitHub secrets and workflows, the off-site copy, Grafana. The first server was replaced before the clock started: port 22 was blocked on the way (step 1). |
