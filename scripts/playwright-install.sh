#!/usr/bin/env bash
# Installs Playwright browsers and their system packages in CI: playwright install --with-deps <browsers>.
# Tech-lead audit r3 M1: a stalled download (CDN, apt mirror) used to hang until the job timeout, which ends as
# `cancelled`; each try now has PW_INSTALL_SEC (4 minutes), and a failed one is retried once.
set -euo pipefail
for try in 1 2; do
  if timeout "${PW_INSTALL_SEC:-240}" pnpm --filter @rollisle/client exec playwright install --with-deps "$@"; then exit 0; fi
  echo "playwright install failed (try $try)" >&2
  sleep 10
done
exit 1
