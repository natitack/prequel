#!/usr/bin/env bash
# Shared changed-file detection, sourced by the git hooks and validate-migrations.sh.
# Functions only, with no side effects; all but `is_docs_only` return 0 under `set -e`.
# `--name-only` prints only a rename's destination, so a guard misses a move out of its prefix.
changed_files_vs() {
  local base="${1:-origin/main}"
  # A base that shares no history with HEAD, such as a first push's empty tree, is diffed directly.
  git diff --name-only --diff-filter=ACMR "${base}...HEAD" 2>/dev/null \
    || git diff --name-only --diff-filter=ACMR "$base" HEAD 2>/dev/null \
    || git diff --name-only --diff-filter=ACMR HEAD~1 2>/dev/null \
    || echo ""
}

changed_files_staged() {
  git diff --cached --name-only --diff-filter=ACMR 2>/dev/null || echo ""
}

changed_ts_files() {
  grep -E '\.(ts|tsx)$' \
    | grep -vE '(^|/)(scripts|dist|coverage|node_modules|playwright-report|test-results)/' \
    | grep -vE '(^|/)\.wrangler/' \
    | grep -vE '\.d\.ts$' \
    || true
}

is_docs_only() {
  local input
  input=$(cat)
  [ -n "$input" ] || return 1
  ! echo "$input" | grep -vE '(\.(md|mdx)$|(^|/)(LICENSE|CHANGELOG)[^/]*$|(^|/)docs/)' >/dev/null
}
