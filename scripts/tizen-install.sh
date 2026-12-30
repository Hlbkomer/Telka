#!/usr/bin/env bash
set -euo pipefail

TV_IP="${1:-}"
PROFILE="${2:-}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

if [[ -z "$TV_IP" || -z "$PROFILE" ]]; then
  echo "Usage: ./scripts/tizen-install.sh <TV_IP> <CERT_PROFILE_NAME>"
  exit 1
fi

for bin in tizen sdb; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Missing '$bin'. Add Tizen Studio tools to PATH first."
    exit 1
  fi
done

cd "$ROOT_DIR"
rm -rf .buildResult
find "$ROOT_DIR" -maxdepth 3 -name .DS_Store -delete

sdb connect "${TV_IP}:26101" || true
tizen build-web -e ".DS_Store" -e "*/.DS_Store" -e ".git/*" -- .
rm -rf .buildResult/.git .buildResult/.build .buildResult/.buildResult
find .buildResult -name .DS_Store -delete
tizen package -t wgt -s "$PROFILE" -- .buildResult

WGT="$(find .buildResult -type f -name '*.wgt' | head -n 1)"
if [[ -z "$WGT" ]]; then
  echo "No .wgt produced in .buildResult"
  exit 1
fi

tizen install -n "$(basename "$WGT")" -s "${TV_IP}:26101" -- "$(dirname "$WGT")"
