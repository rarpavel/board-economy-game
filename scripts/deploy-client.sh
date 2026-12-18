#!/usr/bin/env bash
# Web client to Cloudflare Pages (spec #72 decision 5). DRY_RUN=1 builds and prints the upload instead of running it.
# Each deploy also publishes the same build at /b/<build>/ (Vite base), where a tab whose match runs on an older
# server finishes it (#72 decision 5, packages/client/src/net/bundle.ts).
set -euo pipefail

PROJECT="${PAGES_PROJECT:-rollisle-web}"
SERVER_URL="${VITE_SERVER_URL:-https://rollisle-server.fly.dev}"
DRY_RUN="${DRY_RUN:-}"
WRANGLER="wrangler@4.176.0"

run() {
  if [ -n "$DRY_RUN" ]; then
    printf '+ %s\n' "$*"
  else
    "$@"
  fi
}

if [ -z "$DRY_RUN" ]; then
  : "${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN is not set}"
  : "${CLOUDFLARE_ACCOUNT_ID:?CLOUDFLARE_ACCOUNT_ID is not set}"
fi

# #74: VITE_SENTRY_DSN (public DSN of the browser project) switches client reporting on; without it the build ships no
# SDK. The release is the commit, as on the server; it is also the build the client compares in a 426 (#72).
BUILD="${GITHUB_SHA:-$(git rev-parse HEAD)}"
DIST=packages/client/dist
COPY="$(mktemp -d)"
VITE_SERVER_URL="$SERVER_URL" VITE_RELEASE="$BUILD" VITE_BASE="/b/$BUILD/" \
  pnpm --filter @rollisle/client exec vite build --outDir "$COPY"
VITE_SERVER_URL="$SERVER_URL" VITE_RELEASE="$BUILD" pnpm --filter @rollisle/client build
mkdir -p "$DIST/b"
mv "$COPY" "$DIST/b/$BUILD"
# Wrangler uploads the `functions` folder of the directory it runs in (#99: OG tags of invite links).
cd packages/client
run npx --yes "$WRANGLER" pages deploy dist --project-name "$PROJECT" --branch main \
  --commit-hash "$BUILD"
