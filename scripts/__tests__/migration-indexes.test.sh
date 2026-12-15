#!/usr/bin/env bash
# Tests for scripts/oracles/check-migration-indexes.mjs, the index-set gate.
#
# The defect is replayed: a rebuild that recreates only the indexes its own file created, and
# loses those later migrations added.
#
# Three migrations drop a table and correctly lose its indexes, so the gate must stay silent for
# them.
# Only a rebuild, or a rename back into the dropped name, is a defect.
#
# Matches use `[[ ... ]]`, not `grep -q`: under pipefail, a `SIGPIPE` turns a match into status 141.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"
ORACLE="$ROOT/scripts/oracles/check-migration-indexes.mjs"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/migration-index-test.XXXXXX")
trap 'rm -rf "$TMPROOT"' EXIT

PASS=0
FAIL=0

ok() {
  PASS=$((PASS + 1))
  echo "ok   — $1"
}
no() {
  FAIL=$((FAIL + 1))
  echo "NOT OK — $1"
  [ $# -gt 1 ] && echo "         $2"
}

# Each `== NNNN_name.sql` line in the heredoc starts a file in a throwaway tree.
run_on() {
  local dir file probe=workers/probe-worker
  dir=$(mktemp -d "$TMPROOT/case.XXXXXX")
  mkdir -p "$dir/$probe/migrations"
  file=""
  while IFS= read -r line; do
    case "$line" in
      '== '*)
        file="$dir/$probe/migrations/${line#== }"
        : >"$file"
        ;;
      *) [ -n "$file" ] && printf '%s\n' "$line" >>"$file" ;;
    esac
  done
  (cd "$dir" && node "$ORACLE" 2>&1)
}

expect_fail() {
  local label="$1" out status
  out=$(run_on)
  status=$?
  if [ "$status" -eq 0 ]; then
    no "$label" "the oracle passed; it must fail"
  elif [[ $out != *"[M1]"* ]]; then
    no "$label" "failed without an [M1] finding: ${out:0:200}"
  else
    ok "$label"
  fi
}

expect_pass() {
  local label="$1" out status
  out=$(run_on)
  status=$?
  if [ "$status" -ne 0 ]; then
    no "$label" "the oracle failed; it must pass: ${out:0:260}"
  else
    ok "$label"
  fi
}

echo "── the real tree ───────────────────────────────────────────────────────"
out=$(cd "$ROOT" && node "$ORACLE" 2>&1)
if [ $? -eq 0 ]; then
  ok "the repository's own migrations pass"
else
  no "the repository's own migrations pass" "${out:0:400}"
fi

echo "── a rebuild that loses later indexes ──────────────────────────────────"

# Three of the table's four indexes come from later migrations, so the rebuild loses them.
expect_fail "a rebuild that recreates only the index its own file's author saw" <<'SQL'
== 0001_create.sql
CREATE TABLE runs (id INTEGER PRIMARY KEY, env TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX idx_runs_ts ON runs (env, ts DESC);
== 0002_facts.sql
CREATE INDEX idx_runs_facts_pending ON runs (env, ts DESC);
== 0003_outcome.sql
CREATE INDEX idx_runs_outcome_pending ON runs (env, ts DESC);
CREATE INDEX idx_runs_outcome_issue ON runs (env, ts DESC);
== 0004_rebuild.sql
-- DESTRUCTIVE: create-copy-drop-rename.
CREATE TABLE runs_new (id INTEGER PRIMARY KEY, env TEXT NOT NULL, ts INTEGER);
INSERT INTO runs_new SELECT id, env, ts FROM runs;
DROP TABLE runs;
ALTER TABLE runs_new RENAME TO runs;
CREATE INDEX IF NOT EXISTS idx_runs_ts ON runs (env, ts DESC);
SQL

echo "── what must stay silent ───────────────────────────────────────────────"

expect_pass "a rebuild that recreates every index, including later files'" <<'SQL'
== 0001_create.sql
CREATE TABLE runs (id INTEGER PRIMARY KEY, env TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX idx_runs_ts ON runs (env, ts DESC);
== 0002_more.sql
CREATE INDEX idx_runs_facts ON runs (env, ts DESC);
== 0003_rebuild.sql
-- DESTRUCTIVE: create-copy-drop-rename.
CREATE TABLE runs_new (id INTEGER PRIMARY KEY, env TEXT NOT NULL, ts INTEGER);
INSERT INTO runs_new SELECT id, env, ts FROM runs;
DROP TABLE runs;
ALTER TABLE runs_new RENAME TO runs;
CREATE INDEX IF NOT EXISTS idx_runs_ts ON runs (env, ts DESC);
CREATE INDEX IF NOT EXISTS idx_runs_facts ON runs (env, ts DESC);
SQL

# A deleted table's indexes go with it, which is correct.
expect_pass "a plain DROP TABLE with no rename — a deletion, not a rebuild" <<'SQL'
== 0001_create.sql
CREATE TABLE spans (id INTEGER PRIMARY KEY, run INTEGER NOT NULL);
CREATE INDEX idx_spans_run ON spans (run);
== 0002_drop.sql
-- DESTRUCTIVE: the table is gone for good.
DROP TABLE spans;
SQL

# The gate reads SQL, and a comment is not SQL: a file that mentions a drop is not one.
expect_pass "a DROP TABLE that is only mentioned in a comment" <<'SQL'
== 0001_create.sql
CREATE TABLE runs (id INTEGER PRIMARY KEY);
CREATE INDEX idx_runs_id ON runs (id);
== 0002_note.sql
-- We considered DROP TABLE runs; ALTER TABLE x RENAME TO runs; and decided not to.
ALTER TABLE runs ADD COLUMN note TEXT;
SQL

# An index dropped explicitly before a rebuild is not owed.
expect_pass "an index dropped on purpose before the rebuild is not demanded back" <<'SQL'
== 0001_create.sql
CREATE TABLE runs (id INTEGER PRIMARY KEY, env TEXT NOT NULL);
CREATE INDEX idx_runs_env ON runs (env);
CREATE INDEX idx_runs_id ON runs (id);
== 0002_retire.sql
DROP INDEX idx_runs_env;
== 0003_rebuild.sql
-- DESTRUCTIVE: create-copy-drop-rename.
CREATE TABLE runs_new (id INTEGER PRIMARY KEY, env TEXT);
INSERT INTO runs_new SELECT id, env FROM runs;
DROP TABLE runs;
ALTER TABLE runs_new RENAME TO runs;
CREATE INDEX IF NOT EXISTS idx_runs_id ON runs (id);
SQL

# A table with no indexes cannot lose one.
expect_pass "a rebuild of a table that never had an index" <<'SQL'
== 0001_create.sql
CREATE TABLE runs (id INTEGER PRIMARY KEY, env TEXT NOT NULL);
== 0002_rebuild.sql
-- DESTRUCTIVE: create-copy-drop-rename.
CREATE TABLE runs_new (id INTEGER PRIMARY KEY, env TEXT);
INSERT INTO runs_new SELECT id, env FROM runs;
DROP TABLE runs;
ALTER TABLE runs_new RENAME TO runs;
SQL

echo "── two tables rebuilt in one file, as 0014 does ────────────────────────"

expect_fail "one of two rebuilds in a file losing an index is still a finding" <<'SQL'
== 0001_create.sql
CREATE TABLE datasets (id INTEGER PRIMARY KEY, tenant TEXT NOT NULL);
CREATE INDEX idx_datasets_tenant ON datasets (tenant);
CREATE TABLE saved_queries (id INTEGER PRIMARY KEY, tenant TEXT NOT NULL);
CREATE INDEX idx_saved_queries_tenant ON saved_queries (tenant);
== 0002_rebuild.sql
-- DESTRUCTIVE: create-copy-drop-rename, twice.
CREATE TABLE datasets_new (id INTEGER PRIMARY KEY, tenant TEXT);
INSERT INTO datasets_new SELECT id, tenant FROM datasets;
DROP TABLE datasets;
ALTER TABLE datasets_new RENAME TO datasets;
CREATE INDEX IF NOT EXISTS idx_datasets_tenant ON datasets (tenant);
CREATE TABLE saved_queries_new (id INTEGER PRIMARY KEY, tenant TEXT);
INSERT INTO saved_queries_new SELECT id, tenant FROM saved_queries;
DROP TABLE saved_queries;
ALTER TABLE saved_queries_new RENAME TO saved_queries;
SQL

echo
echo "── ${PASS} passed, ${FAIL} failed ──"
[ "$FAIL" -eq 0 ]
