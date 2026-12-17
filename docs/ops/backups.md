# Backups and restore (#75)

Spec §16 «Експлуатація» (D92), feature spec [docs/specs/75-backups.md](../specs/75-backups.md). The Neon database
is dumped every day to Cloudflare R2; a job proves every month that the newest dump restores; RPO/RTO below.
Neon's own point-in-time restore covers short windows while Neon works; the dump is the copy off Neon (vendor
failure, lost account).

## What runs

| Job | When | What it does |
| --- | --- | --- |
| `.github/workflows/backup.yml` → `scripts/backup.sh` | daily 03:15 UTC + manual | `pg_dump --format=custom` (compressed) with the read-only role, encrypt with `age` to `ops/backup-recipient.txt`, upload to `s3://$R2_BACKUP_BUCKET/backups/YYYY/MM/DD/rollisle-<utc>.dump.age` (on the 1st of a month also to `monthly/YYYY/MM/`), then check retention (fails if R2 keeps anything longer than the rule) |
| `.github/workflows/restore-test.yml` → `scripts/restore-test.sh` | 2nd of each month 04:00 UTC + manual | download the newest dump (fails if it is older than 2 days), decrypt, `pg_restore` into a fresh `postgres:17` container, then `packages/server/scripts/verify-restore.ts`: migrations are a no-op, game and Better Auth tables exist, journal rows exist when finished matches do, `replay(journal)` equals the snapshot for 5 random finished matches |
| Pull requests that touch the backup path | on the PR | `scripts/backup-roundtrip.sh`: seeds a scratch Postgres with finished sample matches, backs up with a throwaway key into a local folder, restores and verifies |

A failed scheduled run opens (or comments on) a GitHub issue labelled `ops:alert`: «Daily backup failed» or
«Monthly restore test failed». Until the setup below is done, both scheduled jobs run the dry round trip; once
`ops/backup-recipient.txt` is committed, a missing secret fails the job (and alerts) instead.

The restore test replays only finished matches of the current `ENGINE_VERSION` (an older engine's journal need not
replay on the new rules, D164); with no such match it reports 0 replays and still checks tables and migrations.

Logs carry no secret: the scripts never use `set -x`, connection strings come only from secrets (GitHub masks them),
and the key file is written with `umask 077` and removed.

## Retention

R2 lifecycle (set once in the R2 console): prefix `backups/` 35 days; prefix `monthly/` (the dump of the 1st of each
month, copied there by the job) 365 days. The daily job lists both prefixes and fails if anything under `backups/`
is older than 37 days or under `monthly/` older than 368 days (two days of slack for the lifecycle run).

## RPO / RTO

- **RPO 24 h** on the dump path (Neon PITR gives less while Neon itself is fine).
- **RTO 2 h**: new Neon project or branch, restore, point `DATABASE_URL` at it, redeploy.
- Matches live at the moment the database is lost are lost; finished ones survive up to the last dump.

## Manual restore runbook

1. Take the newest dump from R2 (`aws s3 ls --endpoint-url https://<account>.r2.cloudflarestorage.com s3://<bucket>/backups/ --recursive | tail`) and download it.
2. Decrypt with the private key from the password manager: `age --decrypt --identity key.txt --output db.dump <file>.dump.age`.
3. Create an empty Neon database (new project or branch, same region and major version) and restore with the direct (not pooled) URL: `pg_restore --no-owner --no-privileges --exit-on-error --dbname="$NEW_URL" db.dump`.
4. Check it: `DATABASE_URL="$NEW_URL" node packages/server/scripts/verify-restore.ts` (must print no `problem:`).
5. Put the new URL into the `DATABASE_URL` secret of Fly and GitHub, then redeploy (docs/ops/deploy.md, #72). Delete `db.dump` and `key.txt`.

## One-time setup (Pasha: accounts and keys)

1. **Key pair**: on the Mac, `age-keygen -o rollisle-backup-key.txt`. Commit the printed public key (one line,
   `age1…`) as `ops/backup-recipient.txt`. Store the private key file in the password manager **and** a second
   offline copy: without it every dump is useless. Put its content into the GitHub secret `BACKUP_AGE_IDENTITY`
   (used only by the restore test), then delete the local file.
2. **Neon read-only role** for the dump: `CREATE ROLE rollisle_backup LOGIN PASSWORD '…'; GRANT pg_read_all_data TO rollisle_backup;`
   Its direct connection string (host without `-pooler`) → secret `DATABASE_URL_BACKUP`.
   If Neon's Postgres major is not 17, change `PG_MAJOR` in both workflows (the job refuses a mismatch).
3. **R2**: bucket (e.g. `rollisle-backups`) → secret `R2_BACKUP_BUCKET`; account id → `R2_ACCOUNT_ID`; an R2 API
   token with Object Read & Write on that bucket only → `R2_BACKUP_ACCESS_KEY_ID`, `R2_BACKUP_SECRET_ACCESS_KEY`.
4. **R2 lifecycle rules** on the bucket: «delete after 35 days» for prefix `backups/`, «delete after 365 days» for
   prefix `monthly/`.
5. Run **Backup** and then **Restore test** once by hand (Actions → Run workflow) and check both are green.

## Automatic or manual (D212)

| Promise | Kind | Kept by |
| --- | --- | --- |
| Daily dump off Neon | авто | `backup.yml` |
| Monthly restore test | авто | `restore-test.yml` |
| Failure noticed | авто | `ops:alert` issue → GitHub notification |
| R2 lifecycle rule, key custody, secrets | вручну, один раз | setup above |
