#!/usr/bin/env bash
# Installs age from its official release into /usr/local/bin, pinned by version and sha256 (docs/ops/backups.md).
# The backup key is post-quantum (age1pq1…), which needs age >= 1.3; Ubuntu's package is older. Run as root.
# Used by deploy/playtest/install.sh on the VPS and by the backup and restore-test workflows. Safe to run again.
set -euo pipefail
VERSION=v1.4.0
case "$(uname -m)" in
  x86_64) arch=amd64 sha=63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd ;;
  aarch64) arch=arm64 sha=2d6f8a8c3eb30f365103993601a71fce71e57eeccf6a4c43c42192f899eab436 ;;
  *) echo "age: no pinned release for $(uname -m)" >&2; exit 1 ;;
esac
if [ "$(/usr/local/bin/age --version 2> /dev/null || true)" = "$VERSION" ]; then
  echo "age $VERSION already installed"
  exit 0
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsSL --retry 3 -o "$work/age.tar.gz" \
  "https://github.com/FiloSottile/age/releases/download/$VERSION/age-$VERSION-linux-$arch.tar.gz"
echo "$sha  $work/age.tar.gz" | sha256sum -c --quiet
tar -xzf "$work/age.tar.gz" -C "$work"
install -m 755 "$work/age/age" "$work/age/age-keygen" /usr/local/bin/
echo "age $(/usr/local/bin/age --version) installed"
