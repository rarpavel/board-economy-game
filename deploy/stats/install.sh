#!/usr/bin/env bash
# Installs or updates the analytics dashboards (Grafana at https://stats.<site>, docs/ops/stats.md) on the VPS of the
# game (deploy/playtest). Safe to run again; touches neither the game's containers nor cloudalert.
# Usage: deploy/stats/install.sh <ssh host>
set -euo pipefail
[ $# -eq 1 ] || { echo 'usage: deploy/stats/install.sh <ssh host>' >&2; exit 2; }
ssh_host=$1
cd "$(dirname "$0")"

tmp=$(ssh "$ssh_host" mktemp -d)
# shellcheck disable=SC2029 # expanded here on purpose: a path made by mktemp
trap 'ssh "$ssh_host" "rm -rf $tmp"' EXIT
scp -q -r compose.yml provisioning "$ssh_host:$tmp/"
ssh "$ssh_host" "sudo bash -s -- '$tmp'" <<'REMOTE'
set -euo pipefail
tmp=$1
cd "$tmp"
[ -f /opt/rollisle/env ] || { echo 'the game is not installed here (deploy/playtest/install.sh)' >&2; exit 1; }
site=$(sed -n 's/^SITE_ADDRESS=//p' /opt/rollisle/env)
[[ "$site" =~ ^[a-z0-9.-]+$ ]] || { echo 'bad SITE_ADDRESS in /opt/rollisle/env' >&2; exit 1; }
db=$(docker ps -q -f label=com.docker.compose.project=rollisle -f label=com.docker.compose.service=db)
[ -n "$db" ] || { echo 'the game database is not running' >&2; exit 1; }
docker pull -q grafana/grafana:13.4.1 > /dev/null

# Both passwords are made here once and never leave the machine. The admin password is used by Grafana's first
# start only; read it with `sudo cat /opt/rollisle-stats/env` and change it in Grafana after the first sign-in.
install -d -m 700 /opt/rollisle-stats
keep() { sed -n "s/^$1=//p" /opt/rollisle-stats/env 2>/dev/null || true; }
admin_password=$(keep GRAFANA_ADMIN_PASSWORD)
[ -n "$admin_password" ] || admin_password=$(openssl rand -hex 24)
db_password=$(keep STATS_DB_PASSWORD)
[ -n "$db_password" ] || db_password=$(openssl rand -hex 32)
(umask 077; printf 'SITE_ADDRESS=%s\nGRAFANA_ADMIN_PASSWORD=%s\nSTATS_DB_PASSWORD=%s\n' \
  "$site" "$admin_password" "$db_password" > /opt/rollisle-stats/env.new)
mv /opt/rollisle-stats/env.new /opt/rollisle-stats/env

# The read-only role: analytics tables and the dashboard views (v_*) only, never the rows of users, sessions or
# matches (some views count them). A new
# dashboard view needs this script run again (or its own GRANT in the migration). The password goes on stdin.
{
  printf '\\set ON_ERROR_STOP on\n\\set pw %s\n' "$db_password"
  cat <<'SQL'
SELECT format('CREATE ROLE rollisle_stats LOGIN PASSWORD %L', :'pw')
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'rollisle_stats') \gexec
SELECT format('ALTER ROLE rollisle_stats LOGIN PASSWORD %L CONNECTION LIMIT 5', :'pw') \gexec
ALTER ROLE rollisle_stats SET default_transaction_read_only = on;
ALTER ROLE rollisle_stats SET statement_timeout = '30s';
GRANT CONNECT ON DATABASE rollisle TO rollisle_stats;
GRANT USAGE ON SCHEMA public TO rollisle_stats;
GRANT SELECT ON analytics_events, analytics_counters TO rollisle_stats;
SELECT format('GRANT SELECT ON %I TO rollisle_stats', viewname)
  FROM pg_views WHERE schemaname = 'public' AND viewname LIKE 'v\_%' \gexec
SQL
} | docker exec -i "$db" psql -q -U rollisle -d rollisle > /dev/null

rm -rf /opt/rollisle-stats/provisioning
cp -r provisioning /opt/rollisle-stats/provisioning
find /opt/rollisle-stats/provisioning -type d -exec chmod 755 {} + -o -type f -exec chmod 644 {} +
install -m 644 compose.yml /opt/rollisle-stats/compose.yml
cd /opt/rollisle-stats
# Provisioning files are read on start only, so Grafana starts again on every run.
docker compose --env-file env up -d --force-recreate --wait --wait-timeout 120
echo "Grafana: https://stats.$site/ (user admin, password: sudo cat /opt/rollisle-stats/env)"
REMOTE
