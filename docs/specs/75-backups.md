# 75 · Daily pg_dump to R2, monthly automated restore test, RPO/RTO documented

> **Since ADR 0009 (22.12.2026)** the database is the Postgres container on the VPS, not Neon: the VPS dumps it and uploads to R2 itself (`deploy/playtest/rollisle-backup`), and `backup.yml` only checks freshness and retention. Decisions below that name Neon, `DATABASE_URL_BACKUP` or a GitHub-side dump are historical; [docs/ops/backups.md](../ops/backups.md) is current.

Issue #75 (stage B). Spec status: agent-ready, 17.12.2026; the live part needs Pasha's Neon and Cloudflare R2 accounts. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation.

## Goal
The Neon database is dumped every day to Cloudflare R2, a restore is proven every month by a job that restores the latest dump and checks it, and RPO/RTO are written down.

## Context
- Spec §16 «Експлуатація» (D92: daily pg_dump to R2 with a monthly restore test; RPO/RTO documented), D93 (full journal 30 days, then a summary; retention itself is #122), D212.
- Schema of #62 (`matches`, `match_seats`, `journal`, `snapshots`) and Better Auth tables of #69.
- Neon also has its own point-in-time restore (history retention depends on the plan); the dump is the independent copy off Neon (vendor failure, account loss).

## Decisions
1. **Where it runs** (прийнято за дорученням Pasha): GitHub Actions, not the game machine: `.github/workflows/backup.yml`, `schedule` daily 03:15 UTC + `workflow_dispatch`. The job installs the PostgreSQL client matching Neon's major version, runs `pg_dump --format=custom --no-owner --no-privileges` with `DATABASE_URL_BACKUP` (a read-only Neon role, direct not pooled connection), compresses, and uploads to R2 with the S3 API (`aws s3 cp --endpoint-url https://<account>.r2.cloudflarestorage.com`) as `backups/YYYY/MM/DD/rollisle-<utc>.dump`.
2. **Encryption**: the dump holds user ids, nicks and session rows: it is encrypted before upload with `age` to a public key in the repo (`ops/backup-recipient.txt`); the private key is a GitHub secret used only by the restore job and kept by Pasha offline (written in the doc). 
3. **Retention**: R2 lifecycle rule: daily dumps 35 days, the dump of the 1st of each month 12 months. Retention is configured once in the R2 console (manual, D212) and checked by the job (it lists the bucket and fails if anything older than the rule exists).
4. **Monthly restore test**: `.github/workflows/restore-test.yml` on the 2nd of each month + `workflow_dispatch`: downloads the newest dump, decrypts, restores into a `postgres:<same major>` service container, runs `db:migrate` (must be a no-op), then checks: row counts > 0 in `matches`/`journal` when production has matches; for 5 random finished matches, `replay(journal)` equals `snapshots.state` (uses the server's own replay code); Better Auth tables present. Failure → an `ops:alert` issue (same mechanism as #73).
5. **RPO/RTO** (прийнято за дорученням Pasha): RPO 24 h for the dump path (Neon PITR covers shorter windows while Neon works); RTO 2 h: create a new Neon project or branch, `pg_restore`, point `DATABASE_URL` at it, redeploy (#72). Live matches at the moment of a database loss are lost; finished ones survive up to the last dump. Written in `docs/ops/backups.md` with the step-by-step restore.

## Acceptance criteria
- [ ] `backup.yml` and `restore-test.yml` with `DRY_RUN` paths that run in the PR's CI against a local Postgres seeded by the #62 test fixtures (dump → encrypt → «upload» to a local folder → download → decrypt → restore → checks).
- [ ] The replay check of decision 4 as a script `packages/server/scripts/verify-restore.ts` with a test.
- [ ] No secret in logs: the workflow masks URLs; `set -x` is not used.
- [ ] `docs/ops/backups.md`: schedule, encryption, retention, RPO/RTO, manual restore runbook, who holds the private key; listed in the D212 table of #74 (daily dump — авто, monthly test — авто, R2 lifecycle and key custody — вручну, один раз).

## Must not change
- Game code and schema; the backup role is read-only and never writes to Neon.

## How to verify
```
pnpm lint && pnpm typecheck && pnpm test
DRY_RUN=1 DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test bash scripts/backup.sh
DRY_RUN=1 bash scripts/restore-test.sh
```

## Risks
- pg_dump client older than the server refuses to dump: pin the client major to Neon's and check it in the job.
- Losing the age private key makes every dump useless: the doc requires a second offline copy (Pasha's password manager).

## Depends on
#72; #62 and #69 for the tables.
