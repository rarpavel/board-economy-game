#!/usr/bin/env bash
# Drain deploy of the game server to Fly.io (spec #72 decision 2, D164): build the image, migrate, start one new
# machine on it, ask every old machine to drain. Old machines finish their matches and stop by themselves; stopped
# machines of old images are destroyed later (#73). DRY_RUN=1 prints every call instead of running it (PR CI).
# Rollback: IMAGE=registry.fly.io/<app>:<earlier sha> scripts/deploy-server.sh (skips the build).
set -euo pipefail

APP="${FLY_APP:-rollisle-server}"
REGION="${FLY_REGION:-fra}"
# The build the machines report (stored with every match): on a rollback, the image's own label, not this checkout.
if [ -n "${IMAGE:-}" ]; then
  SHA="${SERVER_BUILD:-${IMAGE##*:}}"
else
  SHA="${SERVER_BUILD:-${GITHUB_SHA:-$(git rev-parse HEAD)}}"
fi
DRY_RUN="${DRY_RUN:-}"

run() {
  if [ -n "$DRY_RUN" ]; then
    printf '+ %s\n' "$*"
  else
    "$@"
  fi
}

if [ -z "$DRY_RUN" ]; then
  : "${FLY_API_TOKEN:?FLY_API_TOKEN is not set}"
  : "${DATABASE_URL:?DATABASE_URL is not set (migrations run before the new machine)}"
fi

# 1. Image, labelled with the commit (rollback by label).
if [ -z "${IMAGE:-}" ]; then
  run flyctl deploy --app "$APP" --config fly.toml --build-only --push --image-label "$SHA"
  IMAGE="registry.fly.io/$APP:$SHA"
fi

# 2. Migrations before any new code runs; they must be backward compatible with the running release.
run pnpm --filter @rollisle/server db:migrate

# 3. Machines running now (the ones to drain).
if [ -n "$DRY_RUN" ]; then
  old="OLD_MACHINE_ID"
else
  old=$(flyctl machines list --app "$APP" --json | jq -r '.[] | select(.state == "started") | .id')
fi

if [ -z "$old" ]; then
  # First deploy, or nothing running: a plain deploy creates the machine from fly.toml.
  run flyctl deploy --app "$APP" --config fly.toml --image "$IMAGE" --env "SERVER_BUILD=$SHA" \
    --ha=false --strategy immediate
  exit 0
fi

# 4. One new machine with the app's services and checks: clone an old one, keep it out of routing until it runs the
#    new image and passes /healthz, then let traffic in.
first=$(printf '%s\n' "$old" | head -n 1)
if [ -n "$DRY_RUN" ]; then
  new="NEW_MACHINE_ID"
  run flyctl machine clone "$first" --app "$APP" --region "$REGION"
else
  before=$(flyctl machines list --app "$APP" --json | jq -r '.[].id' | sort)
  flyctl machine clone "$first" --app "$APP" --region "$REGION"
  after=$(flyctl machines list --app "$APP" --json | jq -r '.[].id' | sort)
  new=$(comm -13 <(printf '%s\n' "$before") <(printf '%s\n' "$after") | head -n 1)
  [ -n "$new" ] || { echo "could not find the cloned machine" >&2; exit 1; }
fi
run flyctl machine cordon "$new" --app "$APP"
# Waits for the machine's checks (/healthz) unless --detach.
run flyctl machine update "$new" --app "$APP" --image "$IMAGE" --env "SERVER_BUILD=$SHA" --yes
run flyctl machine uncordon "$new" --app "$APP"

# 5. Every old machine stops taking new matches; its live matches finish there (D164).
for id in $old; do
  run flyctl ssh console --app "$APP" --machine "$id" --command "node /app/packages/server/src/deploy/drain-cli.ts"
done
echo "deployed $SHA on $new; draining: $(printf '%s ' $old)"
