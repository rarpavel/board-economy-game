#!/usr/bin/env bash
# Load test of the game's VPS (#127, docs/ops/load-test.md): the generator's side. It asks the VPS for a throwaway
# copy of the game stack (rollisle-loadtest: own database, own port, the running release's image and limits),
# drives it from here with the load client, and always has the stack and its data removed at the end. The live
# stack and cloudalert are only watched, never changed.
#   deploy/loadtest/run.sh <ssh host> <VPS address> steps [load:steps options: --max 200 --seconds 600]
#   deploy/loadtest/run.sh <ssh host> <VPS address> release       the whole release run, about 3 h 15 min
#   deploy/loadtest/run.sh <ssh host> --down                      remove what an interrupted run left
# Needs this repo with `pnpm install` done (Node 22). Two ways to reach the VPS:
#   - an admin's SSH (default): the scripts next to this file are copied there for the run and started with sudo;
#   - LOAD_VIA=deploy-key (the Load test workflow): `<ssh host>` is the deploy user, whose key may only call the
#     installed /usr/local/sbin/rollisle-loadtest (deploy/playtest/rollisle-deploy-ssh). LOAD_SSH_OPTS = ssh options.
# CLOUDALERT_UNIT, LOAD_PORT, LOAD_MAX_SEC: see rollisle-loadtest (admin SSH only; the installed one keeps its own).
# The release run (LOAD_* in seconds from the soak's start): LOAD_MATCHES 100, LOAD_SOAK_SEC 7200, LOAD_SPIKE 50,
# LOAD_SPIKE_AT 1200, LOAD_DEPLOY_AT 2400, LOAD_RESTART_AT 6300, LOAD_STEP_SEC 420, LOAD_STEP_MAX 100, and
# LOAD_SOAK_CPUS 2: the CPU quota of a server slot in the second half (the first half measures the live quota, 1).
set -euo pipefail
ssh_host=$1 vps=$2
shift 2
via=${LOAD_VIA:-admin}
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
# shellcheck disable=SC2206 # options, split on purpose
ssh_opts=(${LOAD_SSH_OPTS:-})
tmp=''
unit=${CLOUDALERT_UNIT:-cloudalert} port=${LOAD_PORT:-8081} max_sec=${LOAD_MAX_SEC:-14400}
[[ "$unit" =~ ^[A-Za-z0-9@._-]+$ && "$port" =~ ^[0-9]+$ && "$max_sec" =~ ^[0-9]+$ ]] || { echo 'bad settings' >&2; exit 2; }

# One verb of rollisle-loadtest on the VPS.
remote() {
  if [ "$via" = deploy-key ]; then
    ssh "${ssh_opts[@]}" "$ssh_host" "loadtest $*"
    return
  fi
  if [ -z "$tmp" ]; then
    tmp=$(ssh "${ssh_opts[@]}" "$ssh_host" mktemp -d)
    scp -q "${ssh_opts[@]}" "$here/compose.yml" "$here/Caddyfile" "$here/monitor.sh" "$here/rollisle-loadtest" "$ssh_host:$tmp/"
  fi
  # shellcheck disable=SC2029 # expanded here on purpose; the settings are checked below
  ssh "${ssh_opts[@]}" "$ssh_host" "sudo env CLOUDALERT_UNIT='$unit' LOAD_PORT='$port' LOAD_MAX_SEC='$max_sec' bash '$tmp/rollisle-loadtest' $*"
}
forget() {
  [ -z "$tmp" ] || ssh "${ssh_opts[@]}" "$ssh_host" "rm -rf '$tmp'" || true
  tmp=''
}

if [ "$vps" = --down ]; then
  remote down
  forget
  exit
fi
[[ "$vps" =~ ^[A-Za-z0-9.-]+$ ]] || { echo 'bad VPS address' >&2; exit 2; }
# The load client's commands for the deploy and the restart in the middle of the release run (below).
if [ "${1:-}" = _remote ] && { [ "${2:-}" = roll ] || [ "${2:-}" = restart ]; }; then
  remote "$2"
  forget
  exit
fi
plan=${1:-}
[ "$plan" = steps ] || [ "$plan" = release ] || { echo 'usage: run.sh <ssh host> <VPS address> steps|release [options]' >&2; exit 2; }
shift

out=$repo/packages/server/load/out/vps-$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$out"
target='' stack=''

# The stack's logs into $out/<name>/, then the stack is removed.
down() {
  local name=$1
  [ -n "$stack" ] || return 0
  mkdir -p "$out/$name"
  remote collect | tar -xzf - -C "$out/$name" 2> /dev/null || echo "no logs collected for $name" >&2
  [ ! -f "$out/$name/stopped.txt" ] || echo "the watchdog stopped the test: $(cat "$out/$name/stopped.txt")" >&2
  stack=''
  if ! remote down | tee "$out/$name/removed.txt"; then
    echo "THE LOAD STACK WAS NOT REMOVED: run $0 $ssh_host --down" >&2
    return 1
  fi
}

finish() {
  code=$?
  trap '' INT TERM HUP # a second Ctrl-C must not leave the stack behind
  set +e
  if [ -n "$stack" ]; then
    echo '== collecting logs and removing the load stack'
    down "$stack" || code=1
  fi
  forget
  echo "results: $out"
  exit "$code"
}
trap finish EXIT
trap 'exit 130' INT TERM HUP

# Starts the stack with this CPU quota per server slot; sets `target`.
up() {
  local name=$1 cpus=$2 answer token
  echo "== starting the load stack ($name: $cpus CPU per server slot)"
  mkdir -p "$out/$name"
  stack=$name # from here on there may be something to remove
  answer=$(remote up "$cpus") || {
    code=$?
    # 3 = the checks refused and nothing was started; what is there belongs to another run and stays.
    [ "$code" -ne 3 ] || stack=''
    exit "$code"
  }
  token=$(printf '%s\n' "$answer" | sed -n 's/^token: //p')
  [[ "$token" =~ ^[0-9a-f]{32}$ ]] || { echo 'the VPS did not answer with a path token' >&2; exit 1; }
  # The path is the stack's only lock: it stays out of the logs.
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::$token"
  printf '%s\n' "$answer" | grep -v '^token: ' | tee "$out/$name/host.txt"
  target=http://$vps:$port/$token
  for _ in $(seq 30); do
    curl -fsS -o /dev/null "$target/healthz" && break
    sleep 1
  done
  curl -fsS -o /dev/null "$target/healthz" || { echo "the load stack does not answer on $vps:$port (firewall?)" >&2; exit 1; }
  curl -fsS -o /dev/null "$target/metrics/server-a" || { echo 'no metrics from the load stack' >&2; exit 1; }
}

steps() {
  local name=$1
  shift
  echo "== steps ($name)"
  rm -f "$repo"/packages/server/load/out/steps/report.* # an interrupted run must not hand over an older report
  (cd "$repo" && LOAD_TARGET=$target LOAD_ORIGIN=http://$vps:$port LOAD_METRICS=$target/metrics/server-a \
    pnpm --filter @rollisle/server load:steps --scenario release --vm-mb 1024 "$@") || true
  cp "$repo"/packages/server/load/out/steps/report.* "$out/$name/" 2> /dev/null || echo "no report of the steps ($name)" >&2
}

if [ "$plan" = steps ]; then
  up steps 1
  steps steps "$@"
  down steps
  exit
fi

step_opts=(--max "${LOAD_STEP_MAX:-100}" --seconds "${LOAD_STEP_SEC:-420}" --keep-going)
soak_cpus=${LOAD_SOAK_CPUS:-2}
# 1. The live quota: one core per slot. Its throttling counters are in quota-1/monitor.tsv.
up quota-1 1
steps quota-1 "${step_opts[@]}"
down quota-1
# 2. The wider quota: the same steps, then the soak with the spike, the deploy and the restart on the same stack.
up "quota-$soak_cpus" "$soak_cpus"
steps "quota-$soak_cpus" "${step_opts[@]}"
echo '== release run: soak, spike, deploy, restart'
rm -rf "$repo/packages/server/load/out/release"
code=0
(cd "$repo" && LOAD_TARGET=$target LOAD_ORIGIN=http://$vps:$port \
  LOAD_METRICS=$target/metrics/server-a,$target/metrics/server-b \
  LOAD_DEPLOY_CMD="$(printf '%q ' "$0" "$ssh_host" "$vps") _remote roll" \
  LOAD_RESTART_CMD="$(printf '%q ' "$0" "$ssh_host" "$vps") _remote restart" \
  pnpm --filter @rollisle/server load:release --vm-mb 1024 --matches "${LOAD_MATCHES:-100}" \
  --seconds "${LOAD_SOAK_SEC:-7200}" --spike "${LOAD_SPIKE:-50}" --spike-at "${LOAD_SPIKE_AT:-1200}" \
  --deploy-at "${LOAD_DEPLOY_AT:-2400}" --restart-at "${LOAD_RESTART_AT:-6300}") || code=$?
mkdir -p "$out/release"
cp "$repo"/packages/server/load/out/release/* "$out/release/" 2> /dev/null || echo 'no report of the release run' >&2
down "quota-$soak_cpus" || code=1
exit "$code"
