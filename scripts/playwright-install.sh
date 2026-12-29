#!/usr/bin/env bash
# Installs Playwright browsers and their system packages in CI: playwright install --with-deps <browsers>.
# Tech-lead audit r3 M1: a stalled download (CDN, apt mirror) used to hang until the job timeout, which ends as
# `cancelled`. The system packages and the browser downloads now go separately, each try within PW_INSTALL_SEC
# (default 150 s), and a failed or stalled try is retried up to three times.
set -euo pipefail
budget=${PW_INSTALL_SEC:-150}
pw=(pnpm --filter @rollisle/client exec playwright)
try() { # try <what> <command…>
  local what=$1 n rc
  shift
  for n in 1 2 3 4; do
    rc=0
    timeout -k 20 "$budget" "$@" || rc=$?
    [ "$rc" -ne 0 ] || return 0
    echo "playwright $what: try $n failed (exit $rc$([ "$rc" -eq 124 ] && echo ', timed out'))" >&2
    [ "$n" -eq 4 ] && return 1
    # `timeout` cannot signal apt-get, which runs as root: it goes on and holds the dpkg lock, so the retry would
    # fail at once (PR 955). Still downloading (no dpkg yet): stop it, for a slow mirror can take over 6 min (29.12);
    # the retry opens a new connection and goes on from what is already in the apt cache. Installing: let it finish.
    for _ in $(seq $((budget / 5))); do
      pgrep -x apt-get > /dev/null || break
      pgrep -x dpkg > /dev/null || sudo pkill -x apt-get || true
      sleep 5
    done
    # An apt run cut off mid-install leaves dpkg half done; the retry would stop on it at once.
    sudo dpkg --configure -a || true
    sleep 10
  done
}
try install-deps "${pw[@]}" install-deps "$@"
try install "${pw[@]}" install "$@"
