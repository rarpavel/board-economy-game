# Backups and restore (#75)

Spec §16 «Експлуатація» (D92), feature spec [docs/specs/75-backups.md](../specs/75-backups.md). Since ADR 0009 the
database is the Postgres container on the VPS (docs/ops/playtest.md). The VPS dumps it every night, keeps 7 days on
its own disk and, once set up, sends an encrypted copy to Cloudflare R2, so the data survives the loss of the VPS.
GitHub checks every day that a fresh copy arrived and proves every month that the newest one restores.

## What runs

| Job | When | What it does |
| --- | --- | --- |
| `rollisle-backup.timer` → `deploy/playtest/rollisle-backup` (on the VPS) | daily 03:30 UTC (+ up to 15 min) | `pg_dump --format=custom` in the db container to `/var/backups/rollisle/` (7 days), encrypt with `age` to `BACKUP_AGE_RECIPIENT`, upload to `s3://<bucket>/backups/YYYY/MM/DD/rollisle-<utc>.dump.age` (on the 1st of a month also to `monthly/YYYY/MM/`). Settings in `/opt/rollisle/backup.env` (root only), written by every deploy from GitHub (`rollisle-deploy env`); the game server never sees them |
| `.github/workflows/backup.yml` → `CHECK_ONLY=1 scripts/backup.sh` | daily 06:00 UTC + manual | fails if the newest object under `backups/` is older than 25 hours or R2 keeps anything longer than the rule |
| `.github/workflows/restore-test.yml` → `scripts/restore-test.sh` | 2nd of each month 04:00 UTC + manual | download the newest dump (fails if it is older than 2 days), decrypt, `pg_restore` into a fresh `postgres:17` container, then `packages/server/scripts/verify-restore.ts`: migrations are a no-op, game and Better Auth tables exist, journal rows exist when finished matches do, `replay(journal)` equals the snapshot for 5 random finished matches |
| Pull requests that touch the backup path | on the PR | `scripts/backup-roundtrip.sh`: seeds a scratch Postgres with finished sample matches, backs up with a throwaway key into a local folder, restores and verifies |

A failed scheduled run opens (or comments on) a GitHub issue labelled `ops:alert`: «Daily backup failed» or
«Monthly restore test failed». Until the setup below is done, both scheduled jobs run the dry round trip; once
`ops/backup-recipient.txt` is committed, a missing secret fails the job (and alerts) instead.

The restore test replays only finished matches of the current `ENGINE_VERSION` (an older engine's journal need not
replay on the new rules, D164); with no such match it reports 0 replays and still checks tables and migrations.

Logs carry no secret: the scripts never use `set -x`, connection strings come only from secrets (GitHub masks them),
the key file is written with `umask 077` and removed, and on the VPS the R2 secret goes to `curl` on stdin.

## Retention

R2 lifecycle (set once in the R2 console): prefix `backups/` 35 days; prefix `monthly/` (the dump of the 1st of each
month, copied there by the job) 365 days. The daily job lists both prefixes and fails if anything under `backups/`
is older than 37 days or under `monthly/` older than 368 days (two days of slack for the lifecycle run).

## RPO / RTO

- **RPO 24 h** for the loss of the VPS (the R2 copy); a bad migration or a mistake can go back to any of the last
  7 nightly dumps on the VPS.
- **RTO 2 h**: a new VPS with `install.sh`, the dump restored into its db container, a deploy.
- Matches live at the moment the database is lost are lost; finished ones survive up to the last dump.

## Manual restore runbook

From the VPS's own disk (a bad migration, a mistake): docs/ops/playtest.md, «Restore a dump». After the loss of the VPS:

1. Take the newest dump from R2 (`aws s3 ls --endpoint-url https://<account>.r2.cloudflarestorage.com s3://<bucket>/backups/ --recursive | tail`) and download it.
2. Decrypt with the private key from the password manager: `age --decrypt --identity key.txt --output db.dump <file>.dump.age`.
3. Set up the new VPS with `deploy/playtest/install.sh` (docs/ops/playtest.md), let one deploy run, then restore as in «Restore a dump» there, with `db.dump` copied to the VPS.
4. Delete `db.dump` and `key.txt` everywhere.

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
| Monthly restore test | авто | `restore-test.yml` |
| Failure noticed | авто | `ops:alert` issue → GitHub notification |
| R2 lifecycle rule, key custody, secrets | вручну, один раз | setup above |
