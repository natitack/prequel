#!/usr/bin/env bash
# Tests for D13 in scripts/oracles/check-doc-rot.mjs, the always-loaded size budget.
#
#
#
# D13 must fail when an always-loaded file outgrows its budget, so each branch needs a killing
# mutation.
# Exemptions get cases proving they do not fire, or the check gets switched off.
# The diagnostic names the widest cell: prettier pads columns, so a byte count alone misdirects.
set -uo pipefail

# Matches use `[[ ... ]]`, not `grep -q`: under pipefail, a `SIGPIPE` turns a match into status 141.

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/doc-rot-size-test.XXXXXX")
trap 'rm -rf "$TMPROOT"' EXIT

PASS=0
FAIL=0
ok() {
  echo "ok   [$1]"
  PASS=$((PASS + 1))
}
no() {
  echo "NOT OK [$1] — $2"
  FAIL=$((FAIL + 1))
}

# D13 reads `git ls-files`, so each case is a minimal real repo with what loadGroundTruth()
# requires.
# The workspace glob matches nothing: every other ground-truth source is guarded by exists().
fixture() {
  local dir="$TMPROOT/case-$1"
  rm -rf "$dir"
  mkdir -p "$dir/scripts/lib" "$dir/config" "$dir/.github"
  mkdir -p "$dir/scripts/oracles" && cp "$ROOT/scripts/oracles/check-doc-rot.mjs" "$dir/scripts/oracles/" || return 1
  # Copies all of `lib/`: a fixture copying one file breaks when the subject gains an import.
  cp "$ROOT"/scripts/lib/*.mjs "$dir/scripts/lib/" 2>/dev/null || true
  cp "$ROOT/config/doc-oracle.json" "$dir/config/" || return 1
  printf '{"name":"t","packageManager":"pnpm@12.9.1","scripts":{}}\n' > "$dir/package.json"
  printf '{"tasks":{}}\n' > "$dir/turbo.json"
  printf 'packages:\n  - "no-such-workspace/*"\n' > "$dir/pnpm-workspace.yaml"
  printf '# t\n' > "$dir/AGENTS.md"
  printf '# t\n' > "$dir/CLAUDE.md"
  printf '# t\n' > "$dir/.github/copilot-instructions.md"
  (
    cd "$dir" || exit 1
    git init -q . && git add -A && git -c user.email=t@t -c user.name=t commit -qm f
  ) || return 1
  printf '%s\n' "$dir"
}

run_in() {
  (cd "$1" && node scripts/oracles/check-doc-rot.mjs --only D13 2>&1)
}

# grow <dir> <file> <bytes>: prose lines rather than one long line, so padding is realistic.
grow() {
  node -e '
    const { appendFileSync } = require("node:fs");
    const [p, n] = [process.argv[1], Number(process.argv[2])];
    appendFileSync(p, ("word ".repeat(15) + "\n").repeat(Math.ceil(n / 76)));
  ' "$1/$2" "$3" || return 1
}

# set_budget <dir> <file> <bytes>; a miss is an error, not a silent pass.
set_budget() {
  node -e '
    const { readFileSync, writeFileSync } = require("node:fs");
    const [p, file, max] = process.argv.slice(1);
    const d = JSON.parse(readFileSync(p, "utf8"));
    const e = (d.alwaysLoaded ?? []).find((x) => x.file === file);
    if (!e) { console.error("no alwaysLoaded entry for " + file); process.exit(3); }
    e.maxBytes = Number(max);
    writeFileSync(p, JSON.stringify(d, null, 2) + "\n");
  ' "$1/config/doc-oracle.json" "$2" "$3" || return 1
}

expect_fail() {
  local dir="$1" needle="$2" what="$3"
  local out status
  out=$(run_in "$dir")
  status=$?
  if [ "$status" -eq 0 ]; then
    no "$what" "D13 PASSED on a tree it should have refused"
  elif [[ "$out" != *"[D13]"* ]]; then
    no "$what" "failed, but not with D13: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
  elif [ -n "$needle" ] && [[ "$out" != *"$needle"* ]]; then
    no "$what" "fired D13 but without '$needle'"
  else
    ok "$what"
  fi
}

expect_pass() {
  local dir="$1" what="$2"
  local out
  if out=$(run_in "$dir"); then
    ok "$what"
  else
    no "$what" "D13 refused a tree it should have accepted: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
  fi
}

echo "── baseline ────────────────────────────────────────────────────────────"

d=$(fixture baseline) || {
  echo "NOT OK — fixture could not be built"
  exit 1
}
expect_pass "$d" "a doc under its budget passes"

echo "── the budget bites, for every listed file ─────────────────────────────"

d=$(fixture over) || exit 1
set_budget "$d" AGENTS.md 500 || exit 1
grow "$d" AGENTS.md 4000 || exit 1
expect_fail "$d" "over its 500-byte budget" "a doc over budget fails, naming the budget it broke"

d=$(fixture claude) || exit 1
set_budget "$d" CLAUDE.md 100 || exit 1
grow "$d" CLAUDE.md 2000 || exit 1
expect_fail "$d" "CLAUDE.md" "the pointer file has a budget too, and it is enforced"

d=$(fixture copilot) || exit 1
set_budget "$d" .github/copilot-instructions.md 100 || exit 1
grow "$d" .github/copilot-instructions.md 2000 || exit 1
expect_fail "$d" "copilot-instructions.md" "Copilot's always-loaded file is covered"

echo "── the diagnostic, not just the verdict ────────────────────────────────"

d=$(fixture padded) || exit 1
set_budget "$d" AGENTS.md 500 || exit 1
node -e '
  const { writeFileSync } = require("node:fs");
  const rows = ["| a | b |", "| --- | --- |"];
  for (let i = 0; i < 12; i++) rows.push("| r" + i + " ".repeat(590) + "| " + "w".repeat(600) + " |");
  writeFileSync(process.argv[1], "# t\n\n" + rows.join("\n") + "\n");
' "$d/AGENTS.md" || exit 1
padded_out=$(run_in "$d")
if [[ "$padded_out" == *"table-alignment padding"* ]] && [[ "$padded_out" != *"0% is table-alignment padding"* ]]; then
  ok "a padding-heavy file is reported as padding-heavy, with a non-zero share"
else
  no "padding share" "no non-zero padding share: $(printf '%s' "$padded_out" | head -4 | tr '\n' ' ')"
fi

# A nested `@path` import would re-inline the moved file, so the fix must avoid one.
if [[ "$padded_out" == *"NOT an @path import"* ]]; then
  ok "the fix hint warns against the @path import that would undo the move"
else
  no "fix hint" "message does not warn about @path imports"
fi

echo "── ledger honesty ──────────────────────────────────────────────────────"

# A budget on a missing file gates nothing, so the ledger may name only existing files.
d=$(fixture stale) || exit 1
node -e '
  const { readFileSync, writeFileSync } = require("node:fs");
  const p = process.argv[1];
  const d = JSON.parse(readFileSync(p, "utf8"));
  d.alwaysLoaded.push({ file: "NOPE.md", maxBytes: 10, measured: "2026-01-01", why: "test" });
  writeFileSync(p, JSON.stringify(d, null, 2) + "\n");
' "$d/config/doc-oracle.json" || exit 1
expect_fail "$d" "NOPE.md" "an entry naming an untracked file fails rather than skipping"

echo "── the exemptions do NOT fire ──────────────────────────────────────────"

d=$(fixture unlisted) || exit 1
printf '# big\n' > "$d/not-in-the-ledger.md"
grow "$d" not-in-the-ledger.md 40000 || exit 1
(cd "$d" && git add -A && git -c user.email=t@t -c user.name=t commit -qm big) || exit 1
expect_pass "$d" "a huge doc absent from the ledger is ignored — this is not a length linter"

d=$(fixture selected) || exit 1
set_budget "$d" AGENTS.md 500 || exit 1
grow "$d" AGENTS.md 4000 || exit 1
only_out=$(cd "$d" && node scripts/oracles/check-doc-rot.mjs --only D5 2>&1)
if [[ "$only_out" != *"[D13]"* ]]; then
  ok "--only D5 does not run D13"
else
  no "--only selection" "D13 ran under --only D5"
fi

echo "── argv ────────────────────────────────────────────────────────────────"

# `docs:check -- --only D13` must reach the script: pnpm forwards the `--`.
d=$(fixture argv) || exit 1
argv_out=$(cd "$d" && node scripts/oracles/check-doc-rot.mjs -- --only D13 2>&1)
argv_status=$?
if [ "$argv_status" -eq 0 ] && [[ "$argv_out" != *"Unknown argument"* ]]; then
  ok "a bare -- is tolerated, so the documented pnpm form works"
else
  no "bare --" "rejected the separator pnpm forwards: $(printf '%s' "$argv_out" | head -2 | tr '\n' ' ')"
fi

echo "── vacuity guard ───────────────────────────────────────────────────────"

# Every case asserts against this fixture; an unreadable one would make them all pass.
d=$(fixture vacuity) || exit 1
rm -f "$d/package.json"
vac_out=$(run_in "$d")
vac_status=$?
if [ "$vac_status" -ne 0 ] && [[ "$vac_out" != *"[D13]"* ]]; then
  ok "an unreadable tree fails without a D13 id — the cases above are not vacuous"
else
  no "vacuity" "a tree with no package.json did not fail the way a broken fixture should"
fi

echo "────────────────────────────────────────────────────────────────────────"
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
