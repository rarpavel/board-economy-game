#!/usr/bin/env bash
# Opens (or comments on) one GitHub issue labelled `ops:alert` for a failed scheduled ops job (#75; #73 uses the same
# label). Usage: GH_TOKEN=… REPO=owner/name bash scripts/ops-alert.sh "<title>" "<body>"
set -euo pipefail
title="$1"
body="$2"
: "${REPO:?}"
num=$(gh api "repos/$REPO/issues?state=open&labels=ops:alert&per_page=100" \
  --jq "[.[] | select(.title == \"$title\") | .number][0] // empty")
if [ -n "$num" ]; then
  gh api "repos/$REPO/issues/$num/comments" -f body="$body" > /dev/null
  echo "ops alert: commented on #$num"
else
  gh api "repos/$REPO/issues" -f title="$title" -f body="$body" -f 'labels[]=ops:alert' --jq '"ops alert: opened #\(.number)"'
fi
