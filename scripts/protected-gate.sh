#!/usr/bin/env bash
# protected-gate.sh: exits 0 when PR $PR of $REPO changes no committed protected file (.claude/hooks/protected-paths.mjs),
# or when $APPROVER approved its head commit; else prints why and exits 1. $SHA, when given, must be the PR's head (the
# commit about to be merged). Needs gh (GH_TOKEN), jq and node.
# Used by «Protected changes» and by auto-merge, both from main.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
info=$(gh api "repos/$REPO/pulls/$PR")
sha=$(jq -r .head.sha <<<"$info"); author=$(jq -r .user.login <<<"$info")
if [ -n "${SHA:-}" ] && [ "$SHA" != "$sha" ]; then
  echo "The PR's head moved ($sha, expected $SHA)."
  exit 1
fi
tmp=$(mktemp -d)
# Pages of 100 (GitHub lists up to 3000 files); a failed page read fails the gate rather than stopping early.
echo '[]' > "$tmp/files.json"
for page in $(seq 1 30); do
  gh api "repos/$REPO/pulls/$PR/files?per_page=100&page=$page" > "$tmp/page.json"
  jq -s 'add' "$tmp/files.json" "$tmp/page.json" > "$tmp/all.json" && mv "$tmp/all.json" "$tmp/files.json"
  [ "$(jq length "$tmp/page.json")" -eq 100 ] || break
  # GitHub lists 3000 files at most: a full last page may hide more, so such a PR is held.
  if [ "$page" -eq 30 ]; then
    echo "The PR changes 3000 files or more; GitHub does not list them all, so it needs the approver's review."
    files_capped=1
  fi
done
changes=$(node "$here/protected-changes.mjs" < "$tmp/files.json")
[ -z "${files_capped:-}" ] || changes="${changes:+$changes
}more than 3000 files (not all listed)"
if [ -z "$changes" ]; then
  echo "No committed test, snapshot, golden replay or migration changed."
  exit 0
fi
echo "Changes that need the approver's consent:"
echo "$changes"
if [ -z "${APPROVER:-}" ]; then
  echo "Repository variable PROTECTED_APPROVER is not set: nobody can approve these changes."
  exit 1
fi
if [ "$APPROVER" = "$author" ]; then
  echo "PROTECTED_APPROVER ($APPROVER) is the PR author; the approval must come from another account."
  exit 1
fi
# The approver's latest review that is not a plain comment must approve the current head commit.
state=$(gh api --paginate "repos/$REPO/pulls/$PR/reviews?per_page=100" | jq -s -r --arg who "$APPROVER" \
  '[.[][] | select(.user.login == $who and .state != "COMMENTED")] | last | "\(.state // "none") \(.commit_id // "")"')
if [ "$state" = "APPROVED $sha" ]; then
  echo "Approved by $APPROVER on $sha."
  exit 0
fi
echo "Needs an approving review by $APPROVER on $sha (latest: $state)."
exit 1
