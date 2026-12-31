#!/usr/bin/env bash
set -euo pipefail

version=0.1.18
root=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
checkout="$root/t3code"

if [ -e "$checkout" ]; then
  echo "$checkout already exists. Move it away to start again." >&2
  exit 1
fi

git clone --depth 1 --branch "v$version" https://github.com/pingdotgg/t3code.git "$checkout"
cp -R "$root/overlay/." "$checkout/"
git -C "$checkout" apply "$root/changes.patch"

if [ -n "${HOME_NAME:-}" ]; then
  printf 'VITE_HOME_NAME=%s\n' "$HOME_NAME" >> "$checkout/apps/web/.env.local"
fi
if [ -n "${SPACES_ON:-}" ]; then
  printf 'VITE_HOME_SPACES_ON=%s\n' "$SPACES_ON" >> "$checkout/apps/web/.env.local"
fi

cd "$checkout"
npx --yes pnpm@12.26.0 install --frozen-lockfile
cd apps/web
APP_VERSION="$version" ../../node_modules/.bin/vp build

echo
echo "Done. In T3 Code, open View > Use Custom Frontend and choose:"
echo "$checkout/apps/web/dist"
