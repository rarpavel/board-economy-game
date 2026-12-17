#!/usr/bin/env bash
# Dry run of the whole backup path (#75): seed a scratch database with finished sample matches, back it up with a
# throwaway age key into a local folder, restore it into a second empty database and verify it. Used by the
# pull-request and no-secrets runs of backup.yml and restore-test.yml, and locally:
#   SOURCE_DATABASE_URL=postgres://…/rollisle_test RESTORE_DATABASE_URL=postgres://…/rollisle_restore bash scripts/backup-roundtrip.sh
set -euo pipefail

: "${SOURCE_DATABASE_URL:?}" "${RESTORE_DATABASE_URL:?}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
age-keygen -o "$work/key.txt" 2> /dev/null
age-keygen -y -o "$work/recipient.txt" "$work/key.txt"

DATABASE_URL="$SOURCE_DATABASE_URL" node packages/server/scripts/seed-sample.ts 3
DRY_RUN=1 BACKUP_DIR="$work/r2" BACKUP_RECIPIENT_FILE="$work/recipient.txt" \
  DATABASE_URL_BACKUP="$SOURCE_DATABASE_URL" bash scripts/backup.sh
DRY_RUN=1 BACKUP_DIR="$work/r2" AGE_IDENTITY_FILE="$work/key.txt" bash scripts/restore-test.sh
