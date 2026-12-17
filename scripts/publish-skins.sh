#!/usr/bin/env bash
# Builds, verifies and uploads skin packs to R2 (#77 decision 7, docs/specs/77-skin-manifest.md).
# DRY_RUN=1: build with a throwaway key, verify, print the upload plan; no network, no secrets.
# Live: SKIN_SIGNING_KEY, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY; SKINS_BUCKET (default rollisle-skins).
# A published <skinId>/<version>/ is immutable: the same build is skipped, a different one fails (bump the version).
set -euo pipefail
cd "$(dirname "$0")/.."

DRY_RUN="${DRY_RUN:-0}"
BUCKET="${SKINS_BUCKET:-rollisle-skins}"
DIST=packages/skins/dist
CACHE='public, max-age=31536000, immutable'

if [ "$DRY_RUN" = 1 ]; then
  unset SKIN_SIGNING_KEY
else
  : "${SKIN_SIGNING_KEY:?SKIN_SIGNING_KEY is required for a live publish}"
  : "${R2_ACCOUNT_ID:?R2_ACCOUNT_ID is required}"
  : "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID is required}"
  : "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY is required}"
fi

pnpm --filter @rollisle/skins build

if [ "$DRY_RUN" = 1 ]; then
  SKIN_VERIFY_PUBLIC_KEY="$(cat "$DIST/signing-public-key.txt")"
  export SKIN_VERIFY_PUBLIC_KEY
else
  # Live packs must verify with the release key in packages/skins/src/public-key.ts.
  unset SKIN_VERIFY_PUBLIC_KEY
fi
packs="$(node packages/skins/scripts/verify.ts)"

content_type() {
  case "$1" in
    *.webp) echo image/webp ;;
    *.svg) echo image/svg+xml ;;
    *.json) echo application/json ;;
    *) echo "unexpected file type: $1" >&2; return 1 ;;
  esac
}

if [ "$DRY_RUN" != 1 ]; then
  export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
  ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for pack in $packs; do
  dir="$DIST/$pack"
  local_sha="$(jq -r .integrity.sha256 "$dir/manifest.json")"
  if [ "$DRY_RUN" = 1 ]; then
    echo "DRY_RUN: would upload $pack ($local_sha) to s3://$BUCKET/$pack/ with Cache-Control: $CACHE"
    (cd "$dir" && find . -type f | sort | sed 's|^\./|  |')
    continue
  fi
  err="$tmp/$(echo "$pack" | tr / _)"
  if aws s3 cp "s3://$BUCKET/$pack/manifest.json" "$err.remote" --endpoint-url "$ENDPOINT" --only-show-errors 2>"$err"; then
    remote_sha="$(jq -r .integrity.sha256 "$err.remote")"
    if [ "$remote_sha" = "$local_sha" ]; then
      echo "$pack is already published; skipping"
      continue
    fi
    echo "::error::$pack is already published with different content ($remote_sha); bump the pack version" >&2
    exit 1
  elif ! grep -qE '404|NoSuchKey|Not Found' "$err"; then
    cat "$err" >&2
    exit 1
  fi
  # Files first, manifest last: a reader never sees a manifest whose files are not there yet.
  while IFS= read -r file; do
    rel="${file#"$dir"/}"
    [ "$rel" = manifest.json ] && continue
    aws s3 cp "$file" "s3://$BUCKET/$pack/$rel" --endpoint-url "$ENDPOINT" --only-show-errors \
      --cache-control "$CACHE" --content-type "$(content_type "$rel")"
  done < <(find "$dir" -type f | sort)
  aws s3 cp "$dir/manifest.json" "s3://$BUCKET/$pack/manifest.json" --endpoint-url "$ENDPOINT" \
    --only-show-errors --cache-control "$CACHE" --content-type application/json
  echo "published $pack ($local_sha)"
done
