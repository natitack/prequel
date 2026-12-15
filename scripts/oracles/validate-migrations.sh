#!/bin/bash
# Migration safety gate: the one definition pre-push and ci.yml's `migrations` job both call.
# Checks filenames (NNNN_snake_case.sql, *.down.sql) and destructive SQL lacking `-- DESTRUCTIVE:`.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1

BASE="${1:-origin/main}"

# shellcheck source=scripts/lib/changed.sh
. scripts/lib/changed.sh

CHANGED=$(changed_files_vs "$BASE")
# Also matches workers/*/scripts/*.sql: check-migration-safety.sh scans that directory too.
if ! printf '%s\n' "$CHANGED" | grep -qE '^workers/[a-z0-9-]+/(migrations/|scripts/.*\.sql$)'; then
  echo "   No migration or maintenance-SQL changes — skipping."
  exit 0
fi

echo "   Migration or maintenance SQL changed — validating..."

# Filename convention for every worker's migrations/ directory.
shopt -s nullglob
bad=0
for dir in workers/*/migrations; do
  for path in "$dir"/*.sql; do
    file=$(basename "$path")
    if [[ ! "$file" =~ ^[0-9]{4}_[a-z0-9_]+\.sql$ ]] && [[ ! "$file" =~ ^[0-9]{4}_[a-z0-9_]+\.down\.sql$ ]]; then
      echo "   ❌ Invalid migration filename: $dir/$file"
      echo "      Expected NNNN_description.sql (e.g. 0001_initial.sql) or NNNN_description.down.sql"
      bad=1
    fi
  done
done
[ "$bad" -eq 0 ] || exit 1

bash scripts/oracles/check-migration-safety.sh || exit 1

echo "   ✅ Migration validation passed"
