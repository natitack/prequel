#!/bin/bash
# Rejects destructive SQL in changed migrations and maintenance SQL unless the file carries a
# `-- DESTRUCTIVE: <reason>` line. Scans workers/*/migrations and workers/*/scripts, the
# hand-run SQL that nothing applies automatically.

set -euo pipefail

SQL_GLOBS=('^workers/[a-z0-9-]+/migrations/.*\.sql$' '^workers/[a-z0-9-]+/scripts/.*\.sql$')

CHANGED_FILES=$(git diff --name-only origin/main...HEAD 2>/dev/null || true)
CHANGED_MIGRATIONS=''
for glob in "${SQL_GLOBS[@]}"; do
  found=$(printf '%s\n' "$CHANGED_FILES" | grep -E "$glob" || true)
  [ -n "$found" ] && CHANGED_MIGRATIONS="${CHANGED_MIGRATIONS}${found}"$'\n'
done
CHANGED_MIGRATIONS=$(printf '%s' "$CHANGED_MIGRATIONS" | grep -v '^$' || true)

if [ -z "$CHANGED_MIGRATIONS" ]; then
  echo "✅ No SQL changes to check"
  exit 0
fi

# `\bTRUNCATE\b` is bounded: unbounded, a column named `truncated` reads as destructive.
DESTRUCTIVE_PATTERN='DROP TABLE|DROP COLUMN|DELETE FROM|\bTRUNCATE\b|DROP INDEX'
SAFETY_COMMENT='-- DESTRUCTIVE:'
FAILED=false

for file in $CHANGED_MIGRATIONS; do
  if [ ! -f "$file" ]; then
    continue
  fi

  # Comment lines are dropped first, so prose that says "truncates" cannot fire the gate.
  DESTRUCTIVE_LINES=$(grep -nvE '^[[:space:]]*--' "$file" | grep -iE "$DESTRUCTIVE_PATTERN" || true)

  if [ -z "$DESTRUCTIVE_LINES" ]; then
    continue
  fi

  if ! grep -qF -e "$SAFETY_COMMENT" "$file"; then
    echo "❌ $file contains destructive SQL without safety comment:"
    echo "$DESTRUCTIVE_LINES" | sed 's/^/   /'
    echo ""
    echo "   Add a comment to the migration file to confirm this is intentional:"
    echo "   -- DESTRUCTIVE: <reason why this is needed>"
    echo ""
    FAILED=true
  else
    echo "✅ $file: destructive operations acknowledged with safety comment"
  fi
done

if [ "$FAILED" = true ]; then
  echo "Migration safety check failed."
  echo "Add '-- DESTRUCTIVE: <reason>' to each migration with destructive operations."
  exit 1
else
  echo "✅ All migration destructive operations properly documented"
fi
