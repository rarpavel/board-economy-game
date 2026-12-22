#!/usr/bin/env bash
# Prepares the playtest VPS (docs/ops/playtest.md). Safe to run again; does not touch cloudalert.
# Usage: deploy/playtest/install.sh <ssh host> <site host> <deploy public key file> [other hosts, comma-separated]
# The other hosts redirect to the site, e.g. the previous playtest address after a move. Left out, a run keeps the
# hosts of the previous one (the first run: www.<site host>).
set -euo pipefail
ssh_host=$1 site=$2 key=$(cat "$3") aliases=${4:-}
[[ "$site" =~ ^[a-z0-9.-]+$ ]] || { echo 'bad site host' >&2; exit 2; }
[[ -z "$aliases" || "$aliases" =~ ^[a-z0-9.-]+(,[a-z0-9.-]+)*$ ]] || { echo 'bad other hosts' >&2; exit 2; }
[[ "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ [A-Za-z0-9._@-]+)?$ ]] || { echo 'bad public key' >&2; exit 2; }
cd "$(dirname "$0")"

tmp=$(ssh "$ssh_host" mktemp -d)
scp -q compose.yml rollisle-deploy rollisle-deploy-ssh rollisle-deploy.service rollisle-deploy.timer \
  rollisle-backup rollisle-backup.service rollisle-backup.timer ../../scripts/install-age.sh "$ssh_host:$tmp/"
# The load test's side of the VPS (#127, docs/ops/load-test.md), for the Load test workflow.
# shellcheck disable=SC2029 # expanded here on purpose: the directory made above
ssh "$ssh_host" "mkdir '$tmp/loadtest'"
scp -q ../loadtest/rollisle-loadtest ../loadtest/monitor.sh ../loadtest/compose.yml ../loadtest/Caddyfile "$ssh_host:$tmp/loadtest/"
# shellcheck disable=SC2029 # expanded here on purpose; all four values are checked above
ssh "$ssh_host" "sudo bash -s -- '$tmp' '$site' '$key' '$aliases'" <<'REMOTE'
set -euo pipefail
tmp=$1 site=$2 key=$3 aliases=$4
cd "$tmp"

if ss -ltnH '( sport = :80 or sport = :443 )' | grep -q . && [ ! -f /opt/rollisle/compose.yml ]; then
  echo 'ports 80/443 are in use by another service; nothing was changed' >&2
  exit 1
fi

# Ubuntu's own packages: unattended-upgrades keeps them patched.
if ! command -v docker > /dev/null; then
  apt-get update -q < /dev/null
  # needrestart would restart other services (cloudalert) after an install; only list them.
  DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get install -y -q --no-install-recommends docker.io docker-compose-v2 < /dev/null
fi
systemctl enable --now docker
# age (pinned release, >= 1.3 for the post-quantum key) encrypts the off-site copy of the nightly dump.
bash install-age.sh

install -d -m 755 /opt/rollisle
install -d -m 700 /var/lib/rollisle /var/backups/rollisle
# The client and the Caddyfile of each release (rollisle-deploy), read by the Caddy container.
install -d -m 755 /var/lib/rollisle/site
# No download in the middle of an update; both images are pinned in compose.yml.
docker pull -q postgres:17.12-alpine > /dev/null
docker pull -q caddy:2.11-alpine > /dev/null
# The same lock as rollisle-deploy: its timer must not start containers while the files change.
exec 9> /var/lib/rollisle/lock
flock -w 300 9
# The database password, the guest session secret (#69), the drain token (ADR 0009) and the analytics key (#100) are
# made here once and never leave the machine; the data volume keeps the first password, and a new secret would sign
# every guest out.
keep() { sed -n "s/^$1=//p" /opt/rollisle/env 2>/dev/null || true; }
db_password=$(keep DB_PASSWORD)
[ -n "$db_password" ] || db_password=$(openssl rand -hex 32)
auth_secret=$(keep AUTH_SECRET)
[ -n "$auth_secret" ] || auth_secret=$(openssl rand -hex 32)
internal_token=$(keep INTERNAL_TOKEN)
[ -n "$internal_token" ] || internal_token=$(openssl rand -hex 32)
# Never made again: a new key would give every player a new analytics pseudonym (#100).
analytics_secret=$(keep ANALYTICS_SECRET)
[ -n "$analytics_secret" ] || analytics_secret=$(openssl rand -hex 32)
aliases=${aliases//,/, }
[ -n "$aliases" ] || aliases=$(keep SITE_ALIASES)
[ -n "$aliases" ] || aliases=www.$site
(umask 077; printf 'SITE_ADDRESS=%s\nSITE_ALIASES=%s\nDB_PASSWORD=%s\nAUTH_SECRET=%s\nINTERNAL_TOKEN=%s\nANALYTICS_SECRET=%s\n' \
  "$site" "$aliases" "$db_password" "$auth_secret" "$internal_token" "$analytics_secret" > /opt/rollisle/env.new)
mv /opt/rollisle/env.new /opt/rollisle/env
# The game server's settings from the deploy (`rollisle-deploy env`: logins, email, Sentry); kept as they are.
[ -f /opt/rollisle/server.env ] || install -m 600 /dev/null /opt/rollisle/server.env
# A changed compose file restarts the game, so it waits for an empty server like an update (rollisle-deploy apply),
# which goes back to compose.yml.prev if the new file does not start.
current=$(cat /var/lib/rollisle/current 2>/dev/null || true)
if [ -f /opt/rollisle/compose.yml ] && ! cmp -s compose.yml /opt/rollisle/compose.yml; then
  cp /opt/rollisle/compose.yml /opt/rollisle/compose.yml.prev
  install -m 644 compose.yml /opt/rollisle/compose.yml
  if [ -n "$current" ]; then
    [ -s /var/lib/rollisle/pending ] || echo "$current" > /var/lib/rollisle/pending
    [ -f /var/lib/rollisle/pending-since ] || date +%s > /var/lib/rollisle/pending-since
    touch /var/lib/rollisle/reconfigure
  fi
else
  install -m 644 compose.yml /opt/rollisle/compose.yml
fi
install -m 755 rollisle-deploy /usr/local/sbin/rollisle-deploy
install -m 755 rollisle-deploy-ssh /usr/local/bin/rollisle-deploy-ssh
install -m 755 rollisle-backup /usr/local/sbin/rollisle-backup
# rollisle-loadtest reads its stack's files from the directory it is in; the deploy key calls it by the link.
install -d -m 755 /usr/local/lib/rollisle-loadtest
install -m 755 loadtest/rollisle-loadtest loadtest/monitor.sh /usr/local/lib/rollisle-loadtest/
install -m 644 loadtest/compose.yml loadtest/Caddyfile /usr/local/lib/rollisle-loadtest/
ln -sfn /usr/local/lib/rollisle-loadtest/rollisle-loadtest /usr/local/sbin/rollisle-loadtest
install -m 644 rollisle-deploy.service rollisle-deploy.timer rollisle-backup.service rollisle-backup.timer \
  /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now rollisle-deploy.timer rollisle-backup.timer

id rollisle-deploy > /dev/null 2>&1 || useradd --system --create-home --shell /bin/sh rollisle-deploy
home=$(getent passwd rollisle-deploy | cut -d: -f6)
# Root owns the home directory and the key file, so the deploy user cannot change its own restrictions.
chown root:root "$home"
chmod 755 "$home"
install -d -m 755 -o root -g root "$home/.ssh"
echo "restrict,command=\"/usr/local/bin/rollisle-deploy-ssh\" $key" > "$home/.ssh/authorized_keys"
chmod 644 "$home/.ssh/authorized_keys"

sudoers=$(mktemp)
printf '%s\n' 'rollisle-deploy ALL=(root) NOPASSWD: /usr/local/sbin/rollisle-deploy deploy *' \
  'rollisle-deploy ALL=(root) NOPASSWD: /usr/local/sbin/rollisle-deploy env' \
  'rollisle-deploy ALL=(root) NOPASSWD: /usr/local/sbin/rollisle-loadtest up [1-9], /usr/local/sbin/rollisle-loadtest up [1-9].[0-9]' \
  'rollisle-deploy ALL=(root) NOPASSWD: /usr/local/sbin/rollisle-loadtest roll, /usr/local/sbin/rollisle-loadtest restart' \
  'rollisle-deploy ALL=(root) NOPASSWD: /usr/local/sbin/rollisle-loadtest collect, /usr/local/sbin/rollisle-loadtest down' > "$sudoers"
visudo -cqf "$sudoers"
install -m 440 "$sudoers" /etc/sudoers.d/rollisle-deploy

# AllowUsers lines of all files add up; the existing files stay as they are.
conf=/etc/ssh/sshd_config.d/30-rollisle.conf
echo 'AllowUsers rollisle-deploy' > "$conf"
if ! sshd -t || [ "$(sshd -T | grep -c '^allowusers ')" -lt 2 ]; then
  rm -f "$conf"
  echo 'sshd config check failed; SSH left as it was' >&2
  exit 1
fi
systemctl reload ssh

ufw allow 80/tcp comment 'rollisle http'
ufw allow 443/tcp comment 'rollisle https'
rm -rf "$tmp" "$sudoers"
REMOTE
