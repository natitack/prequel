#!/usr/bin/env bash
# Scoped ESLint over the TS/TSX files changed vs a base ref. typescript-eslint's projectService
# loads only the tsconfigs those files resolve to, which is far faster than `eslint .` in the
# devcontainer. CI still runs the full `pnpm run lint`.
# Usage: bash scripts/dev/lint-changed.sh [base-ref]     (default base: origin/main)
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
# shellcheck source=scripts/lib/changed.sh
. scripts/lib/changed.sh

BASE="${1:-origin/main}"

FILES=$(changed_files_vs "$BASE" | changed_ts_files)
if [ -z "$FILES" ]; then
  echo "lint:changed — no changed TS/TSX files vs $BASE (nothing to lint)"
  exit 0
fi

COUNT=$(printf '%s\n' "$FILES" | grep -c . || true)
echo "lint:changed — linting $COUNT changed file(s) vs $BASE (full lint runs in CI):"
printf '%s\n' "$FILES" | sed 's/^/   /'

# shellcheck disable=SC2086 -- word-splitting the newline list into argv is intended
exec npx eslint $FILES --no-warn-ignored \
  --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content
