#!/usr/bin/env bash
# Monthly restore test (#75 decision 4, docs/ops/backups.md): the newest dump is downloaded, decrypted with the age
# private key, restored into an empty database, and checked by packages/server/scripts/verify-restore.ts
# (migrations are a no-op, tables present, replay(journal) = snapshot for 5 random finished matches).
#
# Env: RESTORE_DATABASE_URL (an empty scratch database, never production), AGE_IDENTITY_FILE (private key file),
# PG_MAJOR (default 17). Live: R2_ACCOUNT_ID, R2_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY.
# DRY_RUN=1: the newest dump is taken from $BACKUP_DIR (default /tmp/rollisle-backups) instead of R2.
set -euo pipefail

DRY_RUN="${DRY_RUN:-}"
PG_MAJOR="${PG_MAJOR:-17}"
BACKUP_DIR="${BACKUP_DIR:-/tmp/rollisle-backups}"
: "${RESTORE_DATABASE_URL:?RESTORE_DATABASE_URL is not set}"
: "${AGE_IDENTITY_FILE:?AGE_IDENTITY_FILE is not set}"
if [ -x "/usr/lib/postgresql/$PG_MAJOR/bin/pg_restore" ]; then PATH="/usr/lib/postgresql/$PG_MAJOR/bin:$PATH"; fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ -n "$DRY_RUN" ]; then
  key=$(cd "$BACKUP_DIR" && find backups -type f -name '*.dump.age' | sort | tail -n 1)
  [ -n "$key" ] || { echo "error: no dump in $BACKUP_DIR" >&2; exit 1; }
  cp "$BACKUP_DIR/$key" "$work/db.dump.age"
else
  : "${R2_ACCOUNT_ID:?}" "${R2_BUCKET:?}"
  # A secret pasted with a trailing newline or space signs every request wrong (SignatureDoesNotMatch); the VPS reads
  # the same values line by line and never sees it. Keys and ids hold no whitespace, so drop it.
  for name in R2_ACCOUNT_ID R2_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
    value=${!name:-}
    export "$name=${value//[[:space:]]/}"
  done
  endpoint="https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com"
  export AWS_DEFAULT_REGION=auto
  # Keys sort by date and time (backups/YYYY/MM/DD/rollisle-<utc>), so the last one is the newest.
  raw=$(aws s3api list-objects-v2 --endpoint-url "$endpoint" --bucket "$R2_BUCKET" --prefix backups/ \
    --query 'Contents[].Key' --output text)
  key=$(printf '%s\n' "$raw" | tr '\t' '\n' | { grep '\.dump\.age$' || true; } | sort | tail -n 1)
  [ -n "$key" ] || { echo "error: no dump in s3://$R2_BUCKET/backups/" >&2; exit 1; }
  aws s3 cp --only-show-errors --endpoint-url "$endpoint" "s3://$R2_BUCKET/$key" "$work/db.dump.age"
  # The secrets a new machine needs (deploy/playtest/rollisle-backup): they must decrypt with the same key. Their
  # lines are only counted, never printed.
  aws s3 cp --only-show-errors --endpoint-url "$endpoint" "s3://$R2_BUCKET/${key%.dump.age}.env.age" "$work/env.age"
  secrets=$(age --decrypt --identity "$AGE_IDENTITY_FILE" "$work/env.age" | cut -d= -f1 | sort -u)
  names=$(age --decrypt --identity "$AGE_IDENTITY_FILE" "$work/env.age" | grep -cE '^(AUTH_SECRET|ANALYTICS_SECRET)=.{32,}$' || true)
  rm -f "$work/env.age"
  [ "$names" -eq 2 ] || { echo "error: the secrets copy next to $key lacks AUTH_SECRET or ANALYTICS_SECRET" >&2; exit 1; }
  # After a rotation the derived keys hang on KEYS_SECRET (install.sh writes both): one without the other is a bad copy.
  if grep -qx AUTH_SECRET_PREVIOUS <<< "$secrets" && ! grep -qx KEYS_SECRET <<< "$secrets"; then
    echo "error: the secrets copy next to $key has AUTH_SECRET_PREVIOUS but no KEYS_SECRET" >&2
    exit 1
  fi
  echo "restore test: the secrets copy decrypts"
  # The newest list of deleted players (З830) must decrypt and be whole. backup.sh checks that there is one.
  list=$(printf '%s\n' "$raw" | tr '\t' '\n' | { grep '\.deletions\.age$' || true; } | sort | tail -n 1)
  if [ -n "$list" ]; then
    aws s3 cp --only-show-errors --endpoint-url "$endpoint" "s3://$R2_BUCKET/$list" "$work/deletions.age"
    age --decrypt --identity "$AGE_IDENTITY_FILE" "$work/deletions.age" | node packages/server/scripts/restore-deletions.ts --check
  fi
fi
echo "restore test: $key"

dump_day=$(printf '%s\n' "$key" | sed -nE 's#^backups/([0-9]{4})/([0-9]{2})/([0-9]{2})/.*#\1-\2-\3#p')
if [ -n "$dump_day" ] && [ $(( ($(date -u +%s) - $(date -u -d "$dump_day" +%s)) / 86400 )) -gt 2 ]; then
  echo "error: the newest dump is from $dump_day: the daily backup is not running" >&2
  exit 1
fi

age --decrypt --identity "$AGE_IDENTITY_FILE" --output "$work/db.dump" "$work/db.dump.age"
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$RESTORE_DATABASE_URL" "$work/db.dump"
# The name carries the time of the dump (rollisle-20261228T142554Z): how long before it the retention last ran.
taken=$(printf '%s\n' "$key" | sed -nE 's#.*-([0-9]{4})([0-9]{2})([0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})Z\.dump\.age$#\1-\2-\3T\4:\5:\6Z#p')
# A migration merged after the dump was taken applies here as it would on the VPS; the dump must still carry its own
# migration history.
status=0
report=$(DUMP_TAKEN_AT="$taken" DATABASE_URL="$RESTORE_DATABASE_URL" VERIFY_ALLOW_MIGRATIONS=1 node packages/server/scripts/verify-restore.ts) || status=$?
printf '%s\n' "$report"
[ "$status" -eq 0 ] || exit "$status"
# Rows alone do not prove the journals replay: say so when no finished match of the current engine was in the dump.
if grep -q ' 0 replays compared' <<< "$report"; then
  echo "::warning::restore test: no match of the current engine version was replayed; the journals were not checked this time"
fi
sed -n 's/^warning: /::warning::restore test: /p' <<< "$report"
