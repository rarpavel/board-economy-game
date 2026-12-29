#!/usr/bin/env bash
# Daily database dump (#75, D92, docs/ops/backups.md): pg_dump (custom format, compressed) → age-encrypted to the
# public key in ops/backup-recipient.txt → R2 at backups/YYYY/MM/DD/rollisle-<utc>.dump.age (on the 1st of a month
# also monthly/YYYY/MM/…), then a check that the R2 lifecycle rules keep the bucket within the retention of
# decision 3: backups/ 35 days, monthly/ 12 months.
#
# Env: DATABASE_URL_BACKUP (read-only role, direct connection), PG_MAJOR (client major = Neon's, default 17).
# Live: R2_ACCOUNT_ID, R2_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY (an R2 API token).
# DRY_RUN=1: the encrypted dump is copied to $BACKUP_DIR (default /tmp/rollisle-backups) instead of R2.
# CHECK_ONLY=1: no dump; the database lives on the VPS, which uploads its own nightly dump (deploy/playtest/
# rollisle-backup). Checks that the newest backups/ object is at most MAX_AGE_HOURS (default 25) old, at least
# MIN_DUMP_BYTES (default 10000) and not under half of the dump before it, that the copy of the secrets
# (rollisle-<utc>.env.age) sits next to it, then retention.
# Never `set -x`: the connection string holds a password.
set -euo pipefail

DRY_RUN="${DRY_RUN:-}"
CHECK_ONLY="${CHECK_ONLY:-}"
PG_MAJOR="${PG_MAJOR:-17}"
BACKUP_DIR="${BACKUP_DIR:-/tmp/rollisle-backups}"
RECIPIENT_FILE="${BACKUP_RECIPIENT_FILE:-ops/backup-recipient.txt}"
if [ -z "$CHECK_ONLY" ]; then
  : "${DATABASE_URL_BACKUP:?DATABASE_URL_BACKUP is not set}"
  [ -s "$RECIPIENT_FILE" ] || { echo "error: $RECIPIENT_FILE is missing: see docs/ops/backups.md, one-time setup" >&2; exit 1; }

  # The Debian/Ubuntu client packages install each major under /usr/lib/postgresql/<major>/bin.
  if [ -x "/usr/lib/postgresql/$PG_MAJOR/bin/pg_dump" ]; then PATH="/usr/lib/postgresql/$PG_MAJOR/bin:$PATH"; fi
  client_major=$(pg_dump --version | sed -E 's/[^0-9]*([0-9]+).*/\1/')
  server_major=$(psql "$DATABASE_URL_BACKUP" -XAtc 'show server_version_num' | cut -c1-2)
  if [ "$client_major" != "$server_major" ]; then
    echo "error: pg_dump $client_major, server $server_major: set PG_MAJOR=$server_major" >&2
    exit 1
  fi

  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  key="backups/$(date -u +%Y/%m/%d)/rollisle-$stamp.dump.age"
  monthly=""
  [ "$(date -u +%d)" = "01" ] && monthly="monthly/$(date -u +%Y/%m)/rollisle-$stamp.dump.age"

  pg_dump --format=custom --no-owner --no-privileges --file="$work/db.dump" "$DATABASE_URL_BACKUP"
  age --encrypt --recipients-file "$RECIPIENT_FILE" --output "$work/db.dump.age" "$work/db.dump"
  rm -f "$work/db.dump"
  size=$(wc -c < "$work/db.dump.age" | tr -d ' ')
fi

if [ -n "$DRY_RUN" ]; then
  if [ -z "$CHECK_ONLY" ]; then
    mkdir -p "$BACKUP_DIR/$(dirname "$key")"
    cp "$work/db.dump.age" "$BACKUP_DIR/$key"
    if [ -n "$monthly" ]; then
      mkdir -p "$BACKUP_DIR/$(dirname "$monthly")"
      cp "$work/db.dump.age" "$BACKUP_DIR/$monthly"
    fi
    echo "backup (dry run): $BACKUP_DIR/$key, $size bytes"
  fi
  listing=$(cd "$BACKUP_DIR" && find backups monthly -type f -name '*.dump.age' 2> /dev/null | sort || true)
  sizes=$(cd "$BACKUP_DIR" && find backups -type f -name '*.age' -printf '%p\t%s\n' 2> /dev/null | sort || true)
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
  if [ -z "$CHECK_ONLY" ]; then
    aws s3 cp --only-show-errors --endpoint-url "$endpoint" "$work/db.dump.age" "s3://$R2_BUCKET/$key"
    [ -z "$monthly" ] || aws s3 cp --only-show-errors --endpoint-url "$endpoint" "$work/db.dump.age" "s3://$R2_BUCKET/$monthly"
    echo "backup: s3://$R2_BUCKET/$key, $size bytes"
  fi
  # A failed listing must fail the job, not look like an empty bucket.
  raw=""
  for prefix in backups/ monthly/; do
    raw+=$(aws s3api list-objects-v2 --endpoint-url "$endpoint" --bucket "$R2_BUCKET" --prefix "$prefix" \
      --query 'Contents[].Key' --output text)
    raw+=$'\n'
  done
  listing=$(printf '%s' "$raw" | tr '\t' '\n' | { grep -v -e '^None$' -e '^$' || true; } | sort)
  sizes=""
  if [ -n "$CHECK_ONLY" ]; then
    sizes=$(aws s3api list-objects-v2 --endpoint-url "$endpoint" --bucket "$R2_BUCKET" --prefix backups/ \
      --query 'Contents[].[Key,Size]' --output text | { grep -v '^None$' || true; } | sort)
  fi
fi

# Decision 3: backups/ live 35 days, monthly/ 12 months. Two days of slack for the lifecycle rules, which R2 runs
# about once a day.
today=$(date -u +%s)
stale=0
while IFS= read -r k; do
  [ -n "$k" ] || continue
  case "$k" in
    backups/*)
      d=$(printf '%s\n' "$k" | sed -nE 's#^backups/([0-9]{4})/([0-9]{2})/([0-9]{2})/.*#\1-\2-\3#p')
      limit=37
      ;;
    monthly/*)
      d=$(printf '%s\n' "$k" | sed -nE 's#^monthly/([0-9]{4})/([0-9]{2})/.*#\1-\2-01#p')
      limit=368
      ;;
    *) continue ;;
  esac
  [ -n "$d" ] || continue
  age_days=$(( (today - $(date -u -d "$d" +%s)) / 86400 ))
  if [ "$age_days" -gt "$limit" ]; then
    echo "retention: $k is $age_days days old (limit $limit)" >&2
    stale=$((stale + 1))
  fi
done <<< "$listing"
if [ "$stale" -gt 0 ]; then
  echo "error: $stale backups outlived the retention rule: check the R2 lifecycle rule (docs/ops/backups.md)" >&2
  exit 1
fi
echo "retention: ok ($(printf '%s\n' "$listing" | grep -c . || true) backups)"

if [ -n "$CHECK_ONLY" ]; then
  # Keys end in rollisle-YYYYmmddTHHMMSSZ.dump.age (deploy/playtest/rollisle-backup).
  newest=$(printf '%s\n' "$listing" | { grep '^backups/' || true; } | sed -nE 's#.*/rollisle-([0-9]{8})T([0-9]{2})([0-9]{2})([0-9]{2})Z\.dump\.age$#\1 \2:\3:\4#p' | sort | tail -n 1)
  [ -n "$newest" ] || { echo "error: no backup in backups/ (rollisle-backup on the VPS, docs/ops/backups.md)" >&2; exit 1; }
  seconds=$((today - $(date -u -d "$newest" +%s)))
  hours=$((seconds / 3600))
  if [ "$seconds" -gt $((${MAX_AGE_HOURS:-25} * 3600)) ]; then
    echo "error: the newest backup is $hours hours old ($newest UTC): check rollisle-backup on the VPS" >&2
    exit 1
  fi
  echo "freshness: ok (newest $newest UTC, $hours hours old)"
  # Size: an empty or cut dump must not look like a good one (the restore test reads it only once a week).
  dumps=$(printf '%s\n' "$sizes" | awk -F '\t' '$1 ~ /\.dump\.age$/' | sort)
  newest_size=$(printf '%s\n' "$dumps" | tail -n 1 | cut -f 2)
  before_size=$(printf '%s\n' "$dumps" | tail -n 2 | head -n 1 | cut -f 2)
  newest_key=$(printf '%s\n' "$dumps" | tail -n 1 | cut -f 1)
  if [ "${newest_size:-0}" -lt "${MIN_DUMP_BYTES:-10000}" ]; then
    echo "error: the newest backup $newest_key has ${newest_size:-0} bytes: check rollisle-backup on the VPS" >&2
    exit 1
  fi
  if [ $((newest_size * 2)) -lt "${before_size:-0}" ]; then
    echo "error: the newest backup ($newest_size bytes) is under half of the one before ($before_size bytes)" >&2
    exit 1
  fi
  echo "size: ok ($newest_size bytes, before it $before_size)"
  # The secrets a new machine needs (deploy/playtest/rollisle-backup) go up next to every dump.
  if ! grep -qxF "${newest_key%.dump.age}.env.age" <<< "$(printf '%s\n' "$sizes" | cut -f 1)"; then
    echo "error: no ${newest_key%.dump.age}.env.age next to the newest dump: run install.sh on the VPS" >&2
    exit 1
  fi
  echo "secrets copy: ok"
  # The list of deleted players goes up next to every dump (З830), once the VPS has the script that does it: a restore
  # without it brings them back.
  names=$(printf '%s\n' "$sizes" | cut -f 1)
  if grep -q '\.deletions\.age$' <<< "$names"; then
    if ! grep -qxF "${newest_key%.dump.age}.deletions.age" <<< "$names"; then
      echo "error: no ${newest_key%.dump.age}.deletions.age next to the newest dump: sudo rollisle-backup on the VPS" >&2
      exit 1
    fi
    echo "list of deletions: ok"
  else
    echo "::warning::no list of deletions in backups/ yet: nobody was deleted so far, or install.sh was not run on the VPS (docs/ops/backups.md)"
  fi
fi
