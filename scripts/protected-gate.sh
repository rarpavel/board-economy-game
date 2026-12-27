#!/usr/bin/env bash
# protected-gate.sh: exits 0 when PR $PR of $REPO changes no committed test, snapshot or golden replay
# (.claude/hooks/protected-paths.mjs), or when its description has a consent line for each such file
# (scripts/protected-changes.mjs) and, if the repository variable PROTECTED_APPROVER is set ($APPROVER), that account
# approved the head commit. Else prints why and exits 1. $SHA, when given, must be the PR's head (the commit about to be
# merged). Needs gh (GH_TOKEN), jq and node. Used by «Protected changes» and by auto-merge, both from main.
# This guards against oversight and a bypassed agent hook, not against a forged line: agents can edit the description.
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
  if [ "$page" -eq 30 ]; then
    echo "The PR changes 3000 files or more; GitHub does not list them all. Split it."
    exit 1
  fi
done
rc=0
printf '%s' "$info" > "$tmp/pr.json"
report=$(jq -n --slurpfile files "$tmp/files.json" --slurpfile pr "$tmp/pr.json" '{files: $files[0], body: $pr[0].body}' \
  | node "$here/protected-changes.mjs") || rc=$?
case $rc in
  20) echo "No committed test, snapshot or golden replay changed."; exit 0 ;;
  10 | 11) echo "$report" ;;
  *) echo "protected-changes.mjs failed ($rc)."; exit 1 ;;
esac
if [ "$rc" = 11 ]; then
  echo
  echo "Each changed committed test, snapshot or golden replay needs the human's consent: ask for a decision card that"
  echo "names these files, then add to the PR description a line with its id and the files it covers, e.g."
  echo "  protected-consent: cmsg_… path/one.test.ts path/two.png"
  echo "(a renamed file by its old path) and toggle the auto-merge label."
  exit 1
fi
[ -n "${APPROVER:-}" ] || exit 0
# Strict mode: the approver's latest review that is not a plain comment must approve the current head commit.
APPROVER=${APPROVER,,}
if [ "$APPROVER" = "${author,,}" ]; then
  echo "PROTECTED_APPROVER ($APPROVER) is the PR author; the approval must come from another account."
  exit 1
fi
state=$(gh api --paginate "repos/$REPO/pulls/$PR/reviews?per_page=100" | jq -s -r --arg who "$APPROVER" \
  '[.[][] | select((.user.login | ascii_downcase) == $who and .state != "COMMENTED")] | last | "\(.state // "none") \(.commit_id // "")"')
if [ "$state" = "APPROVED $sha" ]; then
  echo "Approved by $APPROVER on $sha."
  exit 0
fi
echo "PROTECTED_APPROVER is set: needs an approving review by $APPROVER on $sha (latest: $state), then toggle the auto-merge label."
exit 1
