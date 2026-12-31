#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
checkout="$root/t3code"

sunroom_files() {
  (cd "$root/overlay" && find . -type f | sed 's|^\./||')
  sed -n 's|^+++ b/||p' "$root/changes.patch"
}

run_lint() {
  local files=()
  while IFS= read -r file; do files+=("$file"); done < <(sunroom_files | grep -E '\.(ts|tsx|css|json)$' | sort -u)
  cd "$checkout"
  node_modules/.bin/effect-tsgo vp check "${files[@]}"
}

tests_beside() {
  local package=$1 file name
  while IFS= read -r file; do
    if [[ $file == *.test.ts || $file == *.test.tsx ]]; then
      echo "$file"
      continue
    fi
    for name in "${file%.*}".test.ts "${file%.*}".test.tsx "${file%.*}".browser.test.tsx; do
      if [ -f "$checkout/$package/$name" ]; then echo "$name"; fi
    done
  done
}

run_tests() {
  local package=$1 files=()
  while IFS= read -r file; do files+=("$file"); done < <(sunroom_files | sed -n "s|^$package/||p" | tests_beside "$package" | sort -u)
  cd "$checkout/$package"
  ../../node_modules/.bin/vp test run "${files[@]}"
}

case "${1:-}" in
  lint) run_lint ;;
  test-web) run_tests apps/web ;;
  test-client) run_tests packages/client-runtime ;;
  *)
    echo "Usage: $0 lint | test-web | test-client" >&2
    exit 64
    ;;
esac
