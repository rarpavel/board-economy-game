#!/usr/bin/env bash
# Prepares the playtest VPS (docs/ops/playtest.md). Safe to run again; does not touch cloudalert.
# Usage: deploy/playtest/install.sh <ssh host> <site host> <deploy public key file> [other hosts, comma-separated]
# The other hosts redirect to the site, e.g. the previous playtest address after a move. Left out, a run keeps the
# hosts of the previous one (the first run: www.<site host>).
# RESTORE_ENV=<file>: on a new machine after the loss of the old one, the decrypted rollisle-<utc>.env.age from R2
#   (docs/ops/disaster-recovery.md): its session secrets and analytics key are used instead of new ones, so guests
#   stay signed in. A machine that already has different values refuses it.
# ROTATE_AUTH_SECRET=1: a new session secret (docs/ops/secrets.md). The current one stays accepted as the previous one
#   and the server signs tokens again with the new one as players come back; nobody is signed out.
set -euo pipefail
ssh_host=$1 site=$2 key=$(cat "$3") aliases=${4:-}
restore_env=${RESTORE_ENV:-} rotate=${ROTATE_AUTH_SECRET:-}
[[ -z "$rotate" || "$rotate" = 1 ]] || { echo 'ROTATE_AUTH_SECRET must be 1 or empty' >&2; exit 2; }
[[ -z "$restore_env" || -z "$rotate" ]] || { echo 'RESTORE_ENV and ROTATE_AUTH_SECRET do not go together' >&2; exit 2; }
if [ -n "$restore_env" ]; then
  [ -s "$restore_env" ] || { echo "RESTORE_ENV: no file at $restore_env" >&2; exit 2; }
  # An absolute path, because the script changes directory below.
  [[ "$restore_env" = /* ]] || restore_env=$PWD/$restore_env
  # Only the names rollisle-backup copies, as plain lines; anything else means a wrong file.
  if grep -qvE '^(AUTH_SECRET|AUTH_SECRET_PREVIOUS|KEYS_SECRET|ANALYTICS_SECRET|SITE_ADDRESS|SITE_ALIASES)=[0-9A-Za-z._:, -]*$' "$restore_env"; then
    echo 'RESTORE_ENV: not a decrypted rollisle-<utc>.env.age' >&2
    exit 2
  fi
fi
[[ "$site" =~ ^[a-z0-9.-]+$ ]] || { echo 'bad site host' >&2; exit 2; }
[[ -z "$aliases" || "$aliases" =~ ^[a-z0-9.-]+(,[a-z0-9.-]+)*$ ]] || { echo 'bad other hosts' >&2; exit 2; }
# Caddy refuses the whole config when one name is there twice («ambiguous site definition»).
[[ ",$aliases," != *",$site,"* ]] || { echo 'the other hosts must not include the site itself' >&2; exit 2; }
[[ "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ [A-Za-z0-9._@-]+)?$ ]] || { echo 'bad public key' >&2; exit 2; }
cd "$(dirname "$0")"

tmp=$(ssh "$ssh_host" mktemp -d)
scp -q compose.yml rollisle-deploy rollisle-deploy-ssh rollisle-deploy.service rollisle-deploy.timer \
  rollisle-backup rollisle-backup.service rollisle-backup.timer rollisle-alert rollisle-hostcheck \
  rollisle-hostcheck.service rollisle-hostcheck.timer rollisle-slo rollisle-slo.service rollisle-slo.timer \
  ../../scripts/install-age.sh "$ssh_host:$tmp/"
# The load test's side of the VPS (#127, docs/ops/load-test.md), for the Load test workflow.
# shellcheck disable=SC2029 # expanded here on purpose: the directory made above
ssh "$ssh_host" "mkdir '$tmp/loadtest'"
# The secrets travel over SSH only and are removed with the directory at the end.
[ -z "$restore_env" ] || scp -q "$restore_env" "$ssh_host:$tmp/restore.env"
scp -q ../loadtest/rollisle-loadtest ../loadtest/monitor.sh ../loadtest/compose.yml ../loadtest/Caddyfile "$ssh_host:$tmp/loadtest/"
# shellcheck disable=SC2029 # expanded here on purpose; all four values are checked above
ssh "$ssh_host" "sudo bash -s -- '$tmp' '$site' '$key' '$aliases' '$rotate'" <<'REMOTE'
set -euo pipefail
tmp=$1 site=$2 key=$3 aliases=$4 rotate=$5
cd "$tmp"
trap 'rm -f "$tmp/restore.env"' EXIT

if ss -ltnH '( sport = :80 or sport = :443 )' | grep -q . && [ ! -f /opt/rollisle/compose.yml ]; then
  echo 'ports 80/443 are in use by another service; nothing was changed' >&2
  exit 1
fi

# Ubuntu's own packages: unattended-upgrades keeps them patched, Docker excepted (below).
if ! command -v docker > /dev/null; then
  apt-get update -q < /dev/null
  # needrestart would restart other services (cloudalert) after an install; only list them.
  DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get install -y -q --no-install-recommends docker.io docker-compose-v2 < /dev/null
fi
systemctl enable --now docker
# An unattended Docker upgrade restarts every container, the database and live matches included, at any hour; the
# rest of Ubuntu stays on unattended-upgrades. Docker is upgraded by hand (docs/ops/playtest.md, «Docker updates»).
printf '%s\n' '// Rollisle: Docker is upgraded by hand (docs/ops/playtest.md).' 'Unattended-Upgrade::Package-Blacklist {' \
  '  "^docker"; "^containerd"; "^runc$";' '};' > /etc/apt/apt.conf.d/51rollisle-docker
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
# made here once; the data volume keeps the first password. The session secrets and the analytics key also go to R2
# next to each nightly dump, encrypted (rollisle-backup), so a new machine can take them back with RESTORE_ENV.
keep() { sed -n "s/^$1=//p" /opt/rollisle/env 2>/dev/null || true; }
restored() { sed -n "s/^$1=//p" "$tmp/restore.env" 2>/dev/null || true; }
# take <name>: the value on this machine, else the one from RESTORE_ENV; both, and different, stop the run.
take() {
  local here there
  here=$(keep "$1") there=$(restored "$1")
  if [ -n "$here" ] && [ -n "$there" ] && [ "$here" != "$there" ]; then
    echo "RESTORE_ENV: this machine already has another $1; nothing was changed" >&2
    exit 1
  fi
  printf '%s' "${here:-$there}"
}
db_password=$(keep DB_PASSWORD)
[ -n "$db_password" ] || db_password=$(openssl rand -hex 32)
auth_secret=$(take AUTH_SECRET)
auth_previous=$(take AUTH_SECRET_PREVIOUS)
# The seed of the keys the server derives (device hashes, weekly goals, web push); empty = the session secret. A
# rotation pins it to the old session secret, so those keys stay as they were.
keys_secret=$(take KEYS_SECRET)
if [ -n "$rotate" ]; then
  [ -n "$auth_secret" ] || { echo 'ROTATE_AUTH_SECRET: there is no session secret yet' >&2; exit 1; }
  # A run that failed after the rotation was written must not rotate again when repeated.
  rotated=$(cat /var/lib/rollisle/rotated-at 2>/dev/null || echo 0)
  if [ $(($(date +%s) - rotated)) -lt 86400 ]; then
    echo 'ROTATE_AUTH_SECRET: the session secret was already rotated in the last 24 hours; run again without it' >&2
    exit 1
  fi
  [ -n "$keys_secret" ] || keys_secret=$auth_secret
  auth_previous=$auth_secret
  auth_secret=$(openssl rand -hex 32)
  echo 'session secret: new one made; the old one is accepted as the previous one'
fi
[ -n "$auth_secret" ] || auth_secret=$(openssl rand -hex 32)
internal_token=$(keep INTERNAL_TOKEN)
[ -n "$internal_token" ] || internal_token=$(openssl rand -hex 32)
# Never made again on purpose: a new key would give every player a new analytics pseudonym (#100).
analytics_secret=$(take ANALYTICS_SECRET)
[ -n "$analytics_secret" ] || analytics_secret=$(openssl rand -hex 32)
aliases=${aliases//,/, }
[ -n "$aliases" ] || aliases=$(take SITE_ALIASES)
[ -n "$aliases" ] || aliases=www.$site
# The same for names kept from the previous run or taken from RESTORE_ENV.
[[ ", $aliases," != *", $site,"* ]] ||
  { echo 'the other hosts include the site itself: pass them as the 4th argument; nothing was changed' >&2; exit 1; }
old_env=$(cat /opt/rollisle/env 2>/dev/null || true)
(umask 077; printf 'SITE_ADDRESS=%s\nSITE_ALIASES=%s\nDB_PASSWORD=%s\nAUTH_SECRET=%s\nINTERNAL_TOKEN=%s\nANALYTICS_SECRET=%s\n' \
  "$site" "$aliases" "$db_password" "$auth_secret" "$internal_token" "$analytics_secret" > /opt/rollisle/env.new
  [ -z "$auth_previous" ] || printf 'AUTH_SECRET_PREVIOUS=%s\n' "$auth_previous" >> /opt/rollisle/env.new
  [ -z "$keys_secret" ] || printf 'KEYS_SECRET=%s\n' "$keys_secret" >> /opt/rollisle/env.new)
mv /opt/rollisle/env.new /opt/rollisle/env
[ -z "$rotate" ] || date +%s > /var/lib/rollisle/rotated-at
# A changed secret reaches the server like a changed server.env: the running version starts again in the other slot.
current=$(cat /var/lib/rollisle/current 2>/dev/null || true)
if [ -n "$old_env" ] && [ -n "$current" ] && [ "$old_env" != "$(cat /opt/rollisle/env)" ]; then
  [ -s /var/lib/rollisle/pending ] || echo "$current" > /var/lib/rollisle/pending
  [ -f /var/lib/rollisle/pending-since ] || date +%s > /var/lib/rollisle/pending-since
  touch /var/lib/rollisle/reroll
fi
# The game server's settings from the deploy (`rollisle-deploy env`: logins, email, Sentry); kept as they are.
[ -f /opt/rollisle/server.env ] || install -m 600 /dev/null /opt/rollisle/server.env
# A changed compose file restarts the game, so it waits for an empty server like an update (rollisle-deploy apply),
# which goes back to compose.yml.prev if the new file does not start.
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
install -m 755 rollisle-alert /usr/local/sbin/rollisle-alert
install -m 755 rollisle-hostcheck /usr/local/sbin/rollisle-hostcheck
install -m 755 rollisle-slo /usr/local/sbin/rollisle-slo
# rollisle-loadtest reads its stack's files from the directory it is in; the deploy key calls it by the link.
install -d -m 755 /usr/local/lib/rollisle-loadtest
install -m 755 loadtest/rollisle-loadtest loadtest/monitor.sh /usr/local/lib/rollisle-loadtest/
install -m 644 loadtest/compose.yml loadtest/Caddyfile /usr/local/lib/rollisle-loadtest/
ln -sfn /usr/local/lib/rollisle-loadtest/rollisle-loadtest /usr/local/sbin/rollisle-loadtest
install -m 644 rollisle-deploy.service rollisle-deploy.timer rollisle-backup.service rollisle-backup.timer \
  rollisle-hostcheck.service rollisle-hostcheck.timer rollisle-slo.service rollisle-slo.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now rollisle-deploy.timer rollisle-backup.timer rollisle-hostcheck.timer rollisle-slo.timer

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
  'rollisle-deploy ALL=(root) NOPASSWD: /usr/local/sbin/rollisle-slo print' \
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
