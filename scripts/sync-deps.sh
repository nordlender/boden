#!/usr/bin/env bash
# Keep node_modules matching the committed package-lock.json on every machine.
# Called from the husky post-merge / post-rewrite / post-checkout hooks with
# the two refs to compare; runs `npm ci` only when the lockfile changed between
# them, so ordinary pulls and branch switches stay fast.
#
#   scripts/sync-deps.sh <old-ref> <new-ref>
#
# Set SKIP_DEPS_SYNC=1 to opt out for one command.
set -euo pipefail

[ "${SKIP_DEPS_SYNC:-}" = 1 ] && exit 0

old="${1:-ORIG_HEAD}"
new="${2:-HEAD}"

git rev-parse --verify --quiet "$old^{commit}" >/dev/null || exit 0

if git diff --quiet "$old" "$new" -- package-lock.json; then
  exit 0
fi

echo "package-lock.json changed ($old -> $new): running npm ci"
npm ci --no-audit --no-fund
