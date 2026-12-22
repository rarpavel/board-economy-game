#!/usr/bin/env bash
# Load test of the playtest VPS (#127, docs/ops/load-test.md). Run from a machine with admin SSH access and this
# repo (Node 22, pnpm install done). It starts a throwaway copy of the game stack on the VPS (deploy/loadtest/
# compose.yml: own database, own port, same images and limits), drives it from here with the load client, and
# always removes the stack and its data at the end. The playtest and cloudalert are only watched, never changed.
#   deploy/loadtest/run.sh <ssh host> <VPS address> [load:steps options: --max 200 --seconds 600]
#   deploy/loadtest/run.sh <ssh host> --down        remove what an interrupted run left
# CLOUDALERT_UNIT (default cloudalert), LOAD_PORT (8081), LOAD_MAX_SEC (10800: the stack removes itself after it).
set -euo pipefail
ssh_host=$1 vps=$2
shift 2
unit=${CLOUDALERT_UNIT:-cloudalert} port=${LOAD_PORT:-8081} max_sec=${LOAD_MAX_SEC:-10800}
[[ "$unit" =~ ^[A-Za-z0-9@._-]+$ && "$port" =~ ^[0-9]+$ && "$max_sec" =~ ^[0-9]+$ ]] || { echo 'bad settings' >&2; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
remote=/opt/rollisle-load

remove() {
  ssh "$ssh_host" "sudo bash -s -- '$remote' '$unit'" <<'REMOTE'
set -uo pipefail
dir=$1 unit=$2
systemctl stop rollisle-load-watch 2> /dev/null || true
# An `up` that outlived an interrupted session must not start containers after the `down`.
pkill -f 'compose -p rollisle-load .* up' 2> /dev/null || true
if [ -f "$dir/compose.yml" ]; then
  [ -f "$dir/env" ] || printf 'IMAGE_TAG=x\nDB_PASSWORD=x\nAUTH_SECRET=x\nLOAD_PATH_TOKEN=x\n' > "$dir/env"
  docker compose -p rollisle-load --env-file "$dir/env" -f "$dir/compose.yml" down -v --remove-orphans
fi
# Whatever is left without the files: by the project label.
ids=$(docker ps -aq --filter label=com.docker.compose.project=rollisle-load)
[ -z "$ids" ] || docker rm -f $ids > /dev/null
vols=$(docker volume ls -q --filter label=com.docker.compose.project=rollisle-load)
[ -z "$vols" ] || docker volume rm $vols > /dev/null
nets=$(docker network ls -q --filter label=com.docker.compose.project=rollisle-load)
[ -z "$nets" ] || docker network rm $nets > /dev/null
rm -rf "$dir"
left=$(docker ps -aq --filter label=com.docker.compose.project=rollisle-load | wc -l)
volumes=$(docker volume ls -q --filter label=com.docker.compose.project=rollisle-load | wc -l)
echo "load stack left: $left containers, $volumes volumes"
echo "cloudalert: $(systemctl is-active "$unit" 2> /dev/null || true)"
docker ps --filter label=com.docker.compose.project=rollisle --format 'playtest: {{.Names}} {{.Status}}'
[ "$left" -eq 0 ] && [ "$volumes" -eq 0 ]
REMOTE
}

if [ "$vps" = --down ]; then
  remove
  exit
fi
[[ "$vps" =~ ^[A-Za-z0-9.-]+$ ]] || { echo 'bad VPS address' >&2; exit 2; }

out=$repo/packages/server/load/out/vps-$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$out"
token=$(openssl rand -hex 16)
sock=$(mktemp -u "${TMPDIR:-/tmp}/rollisle-load-ssh.XXXXXX")

echo '== checks on the VPS'
ssh "$ssh_host" "sudo bash -s -- '$remote' '$unit' '$port'" <<'REMOTE' | tee "$out/host.txt"
set -euo pipefail
dir=$1 unit=$2 port=$3
fail() { echo "not started: $1" >&2; exit 1; }
[ ! -e "$dir" ] || fail "$dir exists: an earlier run is still there (run.sh <ssh host> --down removes it)"
[ "$(systemctl is-active "$unit" 2> /dev/null || true)" = active ] || fail "unit $unit is not active (CLOUDALERT_UNIT=<name>?)"
tag=$(cat /var/lib/rollisle/current 2> /dev/null || true)
[ -n "$tag" ] || fail 'no /var/lib/rollisle/current: which version runs?'
for image in "ghcr.io/rarpavel/rollisle-server:$tag" "ghcr.io/rarpavel/rollisle-web:$tag" postgres:17.12-alpine; do
  docker image inspect "$image" > /dev/null 2>&1 || fail "image $image is not on the machine"
done
for p in "$port" 9091; do
  listening=$(ss -ltnH "sport = :$p") || fail 'cannot list the listening ports'
  [ -z "$listening" ] || fail "port $p is in use"
done
sockets=0
for id in $(docker ps --filter label=com.docker.compose.project=rollisle --filter status=running \
  --format '{{.ID}} {{.Label "com.docker.compose.service"}}' | awk '$2 ~ /^server/ { print $1 }'); do
  n=$(docker exec "$id" sh -c 'cat /proc/net/tcp /proc/net/tcp6 2>/dev/null' |
    awk '$2 ~ /:0A07$/ && $4 == "01" && $3 !~ /0100007F:/ { n++ } END { print n + 0 }')
  sockets=$((sockets + n))
done
[ "$sockets" -eq 0 ] || fail "$sockets open game connections on the playtest: somebody is playing"
free_mb=$(df -Pm /var/lib/docker | awk 'NR == 2 { print $4 }')
[ "$free_mb" -ge 3072 ] || fail "only $free_mb MB of disk free"
# The stack's limits add up to 1.75 GB; the watchdog keeps 10% of the machine (at least 300 MB) free on top.
total_mb=$(awk '/^MemTotal:/ { print int($2 / 1024) }' /proc/meminfo)
avail_mb=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo)
floor_mb=$((total_mb / 10))
[ "$floor_mb" -ge 300 ] || floor_mb=300
[ "$avail_mb" -ge $((1792 + floor_mb)) ] || fail "only $avail_mb MB of memory available; the stack may take 1792 MB and $floor_mb MB must stay free"
echo "version: $tag"
echo "cpu: $(nproc) x $(awk -F': ' '/^model name/ { print $2; exit }' /proc/cpuinfo)"
awk '/^MemTotal:|^MemAvailable:/ { printf "%s %d MB\n", $1, $2 / 1024 }' /proc/meminfo
echo "disk free: $free_mb MB"
echo "load: $(cat /proc/loadavg)"
systemctl show "$unit" -p MemoryCurrent -p CPUUsageNSec | tr '\n' ' '
echo
REMOTE

finish() {
  code=$?
  trap '' INT TERM HUP # a second Ctrl-C must not leave the stack behind
  set +e
  echo '== collecting logs and removing the load stack'
  ssh -S "$sock" -O exit "$ssh_host" 2> /dev/null
  ssh "$ssh_host" "sudo cat $remote/monitor.tsv" > "$out/monitor.tsv" 2> /dev/null
  ssh "$ssh_host" "sudo cat $remote/stopped" > "$out/stopped.txt" 2> /dev/null || rm -f "$out/stopped.txt"
  ssh "$ssh_host" "sudo docker compose -p rollisle-load --env-file $remote/env -f $remote/compose.yml logs --no-color --tail 3000 server db" > "$out/containers.log" 2>&1
  ssh "$ssh_host" "sudo systemctl show $unit -p MemoryCurrent -p CPUUsageNSec" > "$out/cloudalert-after.txt" 2> /dev/null
  remove | tee "$out/removed.txt"
  if [ "${PIPESTATUS[0]}" -ne 0 ]; then
    echo "THE LOAD STACK WAS NOT REMOVED: run $0 $ssh_host --down" >&2
    code=1
  fi
  [ ! -f "$out/stopped.txt" ] || echo "the watchdog stopped the test: $(cat "$out/stopped.txt")" >&2
  cp "$repo"/packages/server/load/out/steps/report.* "$out/" 2> /dev/null
  echo "results: $out"
  exit "$code"
}
trap finish EXIT
trap 'exit 130' INT TERM HUP

echo '== starting the load stack'
tmp=$(ssh "$ssh_host" mktemp -d)
scp -q "$here/compose.yml" "$here/Caddyfile" "$here/monitor.sh" "$ssh_host:$tmp/"
ssh "$ssh_host" "sudo bash -s -- '$remote' '$unit' '$port' '$tmp' '$token' '$max_sec'" <<'REMOTE'
set -euo pipefail
dir=$1 unit=$2 port=$3 tmp=$4 token=$5 max_sec=$6
install -d -m 700 "$dir"
install -m 644 "$tmp/compose.yml" "$tmp/Caddyfile" "$dir/"
install -m 755 "$tmp/monitor.sh" "$dir/"
rm -rf "$tmp"
(umask 077; printf 'IMAGE_TAG=%s\nDB_PASSWORD=%s\nAUTH_SECRET=%s\nLOAD_PATH_TOKEN=%s\nLOAD_PORT=%s\n' \
  "$(cat /var/lib/rollisle/current)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$token" "$port" > "$dir/env")
# The watchdog first: it also removes the stack after max_sec if this session is lost.
systemd-run --quiet --collect --unit=rollisle-load-watch "$dir/monitor.sh" "$dir" "$unit" "$max_sec"
docker compose -p rollisle-load --env-file "$dir/env" -f "$dir/compose.yml" up -d --wait --wait-timeout 120
REMOTE

ssh -f -N -M -S "$sock" -o ExitOnForwardFailure=yes -L 127.0.0.1:19091:127.0.0.1:9091 "$ssh_host"
target=http://$vps:$port/$token
for _ in $(seq 30); do
  curl -fsS -o /dev/null "$target/healthz" && break
  sleep 1
done
curl -fsS -o /dev/null "$target/healthz" || { echo "the load stack does not answer on $vps:$port (firewall?)" >&2; exit 1; }
curl -fsS -o /dev/null http://127.0.0.1:19091/metrics || { echo 'no metrics through the SSH tunnel' >&2; exit 1; }

echo '== load'
cd "$repo"
rm -f packages/server/load/out/steps/report.* # an interrupted run must not hand over an older report
LOAD_TARGET=$target LOAD_ORIGIN=http://$vps:$port LOAD_METRICS=http://127.0.0.1:19091/metrics \
  pnpm --filter @rollisle/server load:steps --scenario release --vm-mb 1024 "$@"
