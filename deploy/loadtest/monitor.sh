#!/usr/bin/env bash
# Watchdog of the load test (#127). rollisle-loadtest starts it as root on the VPS, next to the stack. Every 5 s it writes one
# line of numbers to monitor.tsv and stops the load stack (reason in `stopped`) when the machine's other tenants
# need it: cloudalert is not active, memory or disk runs low, or somebody starts to play on the playtest. After
# MAX_SEC it removes the stack with its data, so a lost admin session leaves nothing running.
#   monitor.sh <stack dir> <cloudalert unit> <max seconds>
set -uo pipefail
dir=$1 unit=$2 max_sec=$3
log=$dir/monitor.tsv
compose() { docker compose -p rollisle-load --env-file "$dir/env" -f "$dir/compose.yml" "$@"; }

# Open sockets to the playtest's game servers (port 2567 = 0A07), as rollisle-deploy counts them.
playtest_sockets() {
  local id n total=0
  for id in $(docker ps --filter label=com.docker.compose.project=rollisle --filter status=running \
    --format '{{.ID}} {{.Label "com.docker.compose.service"}}' | awk '$2 ~ /^server/ { print $1 }'); do
    n=$(docker exec "$id" sh -c 'cat /proc/net/tcp /proc/net/tcp6 2>/dev/null' |
      awk '$2 ~ /:0A07$/ && $4 == "01" && $3 !~ /0100007F:/ { n++ } END { print n + 0 }') || n=0
    total=$((total + n))
  done
  echo "$total"
}

# CPU quota throttling of the load stack's containers since they started: `name=periods throttled/ms throttled`.
# A process far under its limit on average can still be paused for the rest of a 100 ms period when its threads
# use the period's quota at once; that shows as event-loop lag (docs/ops/release-capacity.md).
throttling() {
  local id name f
  for id in $(docker ps -q --no-trunc --filter label=com.docker.compose.project=rollisle-load); do
    name=$(docker inspect -f '{{.Name}}' "$id" | tr -d /)
    for f in "/sys/fs/cgroup/system.slice/docker-$id.scope/cpu.stat" "/sys/fs/cgroup/docker/$id/cpu.stat" \
      "/sys/fs/cgroup/cpu/docker/$id/cpu.stat" "/sys/fs/cgroup/cpu,cpuacct/docker/$id/cpu.stat"; do
      [ -r "$f" ] || continue
      awk -v n="$name" '$1 == "nr_throttled" { c = $2 } $1 == "throttled_usec" { t = $2 / 1000 } $1 == "throttled_time" { t = $2 / 1000000 }
        END { printf "%s=%d/%d ", n, c, t }' "$f"
      break
    done
  done
}

stop_stack() {
  [ -f "$dir/stopped" ] && return 0
  echo "$1" > "$dir/stopped"
  compose stop -t 5 > /dev/null 2>&1 || true
}

mem_total=$(awk '/^MemTotal:/ { print $2 }' /proc/meminfo)
mem_floor=$((mem_total / 10))
[ "$mem_floor" -ge 307200 ] || mem_floor=307200 # kB: 10% of the machine, at least 300 MB
printf 'time\tload1\tmem_available_mb\tdisk_free_mb\tcloudalert\tplaytest_sockets\tplaytest_started\tcontainers(name=cpu,mem)\tthrottled(name=periods/ms)\n' > "$log"
start=$(date +%s)
busy=0
while :; do
  now=$(date +%s)
  if [ $((now - start)) -ge "$max_sec" ]; then
    stop_stack "time limit of ${max_sec} s"
    compose down -v --remove-orphans > /dev/null 2>&1 || true
    rm -f "$dir/env"
    exit 0
  fi
  load1=$(cut -d' ' -f1 /proc/loadavg)
  mem=$(awk '/^MemAvailable:/ { print $2 }' /proc/meminfo)
  disk=$(df -Pk /var/lib/docker | awk 'NR == 2 { print $4 }')
  state=$(systemctl is-active "$unit" 2> /dev/null || true)
  sockets=$(playtest_sockets)
  # When the playtest's containers last started: a deploy in the middle of a step spoils that step's numbers.
  started=$(docker ps -q --filter label=com.docker.compose.project=rollisle | xargs -r docker inspect -f '{{.State.StartedAt}}' 2> /dev/null | sort | tail -1 | cut -c1-19)
  stats=$(docker stats --no-stream --format '{{.Name}}={{.CPUPerc}},{{.MemUsage}}' 2> /dev/null | tr -d ' ' | tr '\n' ' ')
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(date -u +%H:%M:%S)" "$load1" $((mem / 1024)) $((disk / 1024)) \
    "$state" "$sockets" "${started:--}" "$stats" "$(throttling)" >> "$log"
  [ "$state" = active ] || stop_stack "cloudalert is $state"
  [ "$mem" -ge "$mem_floor" ] || stop_stack "memory: $((mem / 1024)) MB available"
  [ "$disk" -ge 1048576 ] || stop_stack "disk: $((disk / 1024)) MB free"
  # Three samples in a row: one health probe or a page reload is not a player.
  if [ "$sockets" -gt 0 ]; then busy=$((busy + 1)); else busy=0; fi
  [ "$busy" -lt 3 ] || stop_stack "someone is playing on the playtest ($sockets connections)"
  sleep 3
done
