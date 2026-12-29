#!/usr/bin/env bash
# Installs Playwright browsers and their system packages in CI: playwright install --with-deps <browsers>.
# Tech-lead audit r3 M1: a stalled download (CDN, apt mirror) used to hang until the job timeout, which ends as
# `cancelled`. The system packages and the browser downloads now go separately, each try within PW_INSTALL_SEC
# (default 150 s), and a failed or stalled try is retried once.
set -euo pipefail
budget=${PW_INSTALL_SEC:-150}
pw=(pnpm --filter @rollisle/client exec playwright)
try() { # try <what> <command…>
  local what=$1 n rc
  shift
  for n in 1 2; do
    rc=0
    timeout -k 20 "$budget" "$@" || rc=$?
    [ "$rc" -ne 0 ] || return 0
    echo "playwright $what: try $n failed (exit $rc$([ "$rc" -eq 124 ] && echo ', timed out'))" >&2
    [ "$n" -eq 2 ] && return 1
    # `timeout` cannot signal apt-get, which runs as root: it goes on and holds the dpkg lock, so the retry would
    # fail at once (PR 955). Let it finish, up to 1.5 of the budget: on 29.12 a slow mirror was still sending packages
    # after 2 min, and the retry met the lock.
    for _ in $(seq $((budget * 3 / 10))); do
      pgrep -x apt-get > /dev/null || break
      sleep 5
    done
    # An apt run cut off mid-install leaves dpkg half done; the retry would stop on it at once.
    sudo dpkg --configure -a || true
    sleep 10
  done
}
try install-deps "${pw[@]}" install-deps "$@"
try install "${pw[@]}" install "$@"
