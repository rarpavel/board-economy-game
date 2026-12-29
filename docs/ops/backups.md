# Backups and restore (#75)

Spec §16 «Експлуатація» (D92), feature spec [docs/specs/75-backups.md](../specs/75-backups.md). Since ADR 0009 the
database is the Postgres container on the VPS (docs/ops/playtest.md). The VPS dumps it every night, keeps 7 days on
its own disk and, once set up, sends an encrypted copy to Cloudflare R2, so the data survives the loss of the VPS.
GitHub checks every day that a fresh copy of a sane size arrived with its secrets copy, and proves every week that the newest one restores.

## What runs

| Job | When | What it does |
| --- | --- | --- |
| `rollisle-backup.timer` → `deploy/playtest/rollisle-backup` (on the VPS) | daily 03:30 UTC (+ up to 15 min) | `pg_dump --format=custom` in the db container to `/var/backups/rollisle/` (7 days), encrypt with `age` to `BACKUP_AGE_RECIPIENT`, upload to `s3://<bucket>/backups/YYYY/MM/DD/rollisle-<utc>.dump.age` (on the 1st of a month also to `monthly/YYYY/MM/`). Settings in `/opt/rollisle/backup.env` (root only), written by every deploy from GitHub (`rollisle-deploy env`); the game server never sees them |
| `rollisle-hostcheck.timer` → `rollisle-backup deletions` (on the VPS) | every 5 minutes | the list of deleted players (З830: ids, times and who undid a deletion) from the database to `/var/backups/rollisle/deletions.list`; a changed one goes encrypted to `backups/YYYY/MM/DD/rollisle-<utc>.deletions.age`. The nightly dump uploads it too, changed or not. A failure alerts (`ops.backup`, subject `deletions`) |
| `.github/workflows/backup.yml` → `CHECK_ONLY=1 scripts/backup.sh` | daily 06:00 UTC + manual | fails if the newest dump under `backups/` is older than 25 hours, smaller than 10 kB or under half of the one before, has no `.env.age` or `.deletions.age` next to it, or R2 keeps anything longer than the rule |
| `.github/workflows/restore-test.yml` → `scripts/restore-test.sh` | Mondays 07:00 UTC + manual | download the newest dump (fails if it is older than 2 days) and its `.env.age`, decrypt both (the secrets copy must hold the session secret and the analytics key; its lines are never printed), check that the newest `.deletions.age` is whole, `pg_restore` into a fresh `postgres:17` container, then `packages/server/scripts/verify-restore.ts`: migrations are a no-op, newer migrations may apply but the dump must carry its own history, game and Better Auth tables exist, journal rows exist when finished matches do, `replay(journal)` equals the snapshot for 5 random finished matches |
| Pull requests that touch the backup path | on the PR | `scripts/backup-roundtrip.sh`: seeds a scratch Postgres with finished sample matches, backs up with a throwaway key into a local folder, restores and verifies |

A failed scheduled run alerts in the ops channel (`deploy/playtest/rollisle-alert`: a Sentry event with tag `ops`,
kinds `ops.backup` and `ops.restore-test`; docs/ops/README.md, «Alerts») and also opens (or comments on) a GitHub
issue labelled `ops:alert` as a log: «Daily backup failed» or «Weekly restore test failed». Until the setup below is done, both scheduled jobs run the dry round trip; once
`ops/backup-recipient.txt` is committed, a missing secret fails the job (and alerts) instead.

The restore test also prints, from the restored copy, when the retention run (#122) last ended and which of its rules failed; an old run or a failed rule is a warning on the run (release checklist row 10).
The restore test replays only finished matches of the current `ENGINE_VERSION` (an older engine's journal need not
replay on the new rules, D164); with no such match it reports 0 replays and still checks tables and migrations.

Logs carry no secret: the scripts never use `set -x`, connection strings come only from secrets (GitHub masks them),
the key file is written with `umask 077` and removed, and on the VPS the R2 secret goes to `curl` on stdin.

## Retention

R2 lifecycle (set once in the R2 console): prefix `backups/` 35 days; prefix `monthly/` (the dump of the 1st of each
month, copied there by the job) 365 days. The daily job lists both prefixes and fails if anything under `backups/`
is older than 37 days or under `monthly/` older than 368 days (two days of slack for the lifecycle run).

**Deleted players (З830).** A dump does not know the deletions after it, so `rollisle-deploy restore` repeats them from
the list. An id leaves the list 368 days after the deletion (rule `oldDeletedUsers`), when the last monthly dump that
could hold the player is gone; copies of the list go after the 35 days of `backups/`. Dumps leave the ids out
(`--exclude-table-data=deleted_users`).

## RPO / RTO

- **RPO 24 h** for the loss of the VPS (the R2 copy); a bad migration or a mistake can go back to any of the last
  7 nightly dumps on the VPS.
- **RTO**: about 2–4 hours by [disaster-recovery.md](disaster-recovery.md) (the drill of 28.12.2026 on a spare
  VPS took 5 minutes, without DNS, the R2 download by token and the GitHub workflows). A restore on the living VPS (`rollisle-deploy restore`) takes minutes.
- Before an update with new migrations the VPS dumps the database first (`rollisle-deploy`), so going back past them
  loses minutes, not a day.
- Matches live at the moment the database is lost are lost; finished ones survive up to the last dump.

### Before the shop takes payments: hourly dumps
Purchases live in the same database, so a day of RPO is a day of payments to reconcile. Before the shop goes on,
dump every hour. **VPS:**
```bash
sudo systemctl edit rollisle-backup.timer   # in the editor: [Timer] / OnCalendar= / OnCalendar=hourly
sudo systemctl list-timers rollisle-backup.timer
```
The override lives in `/etc/systemd/system/rollisle-backup.timer.d/` and survives `install.sh`. Nothing else
changes: `monthly/` still gets one dump (the first of the 1st), the checks read the newest dump, R2 keeps 35 days
(about 840 small objects). After any restore, compare checkouts after the dump with the payment provider's list.

## Manual restore runbook

On the living VPS (a bad migration, a mistake): `sudo rollisle-deploy restore /var/backups/rollisle/<file>.dump`
(docs/ops/playtest.md). After the loss of the VPS: [disaster-recovery.md](disaster-recovery.md), step by step.

## One-time setup (Pasha: accounts and keys)

1. **Key pair** (done 22.12.2026, post-quantum `age1pq1…`, so age >= 1.3 everywhere: `scripts/install-age.sh` pins it): on the Mac, `age-keygen -o rollisle-backup-key.txt`. Commit the printed public key (one line,
   `age1…`) as `ops/backup-recipient.txt`; every deploy hands it to the VPS. Store the private key file in the
   password manager **and** a second offline copy: without it every dump is useless. Put its content into the GitHub
   secret `BACKUP_AGE_IDENTITY` (used only by the restore test), then delete the local file.
2. **R2**: bucket (e.g. `rollisle-backups`) → secret `R2_BACKUP_BUCKET`; account id → `R2_ACCOUNT_ID`; an R2 API
   token with Object Read & Write on that bucket only → `R2_BACKUP_ACCESS_KEY_ID`, `R2_BACKUP_SECRET_ACCESS_KEY`.
3. **R2 lifecycle rules** on the bucket: «delete after 35 days» for prefix `backups/`, «delete after 365 days» for
   prefix `monthly/`.
4. Run `deploy/playtest/install.sh` again (docs/ops/playtest.md) if the VPS has not had it since this setup was
   added: it installs `age` (pinned release, `scripts/install-age.sh`) and the scripts that read `backup.env`. Then run **Deploy playtest** once by hand (it
   writes `backup.env` on the VPS) and run `sudo rollisle-backup` on the VPS: it must print `off-site copy: backups/…`
   (the first real proof that R2 accepts the upload). Then run **Backup** and **Restore test** by hand and check both
   are green.

## Automatic or manual (D212)

| Promise | Kind | Kept by |
| --- | --- | --- |
| Daily dump off the VPS | авто | `rollisle-backup.timer`, checked by `backup.yml` |
| Weekly restore test | авто | `restore-test.yml` |
| Failure noticed | авто | `rollisle-alert` → Sentry (tag `ops`) → email and the Sentry app; `ops:alert` issue as a log |
| R2 lifecycle rule, key custody, secrets | вручну, один раз | setup above |
