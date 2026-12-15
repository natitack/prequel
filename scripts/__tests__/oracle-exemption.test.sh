#!/usr/bin/env bash
# Tests the exemption mechanism in check-oracle-wiring.mjs (O1).
# Both split on blank lines to find paragraphs, and a markdown table has none: the whole table
# read as one paragraph, so one row could exempt every oracle in it.
#
# Every case is a mutation, and each has a paired case that real justifications still pass.
set -uo pipefail

# Matches use `[[ ... ]]`, not `grep -q`: under pipefail, a `SIGPIPE` turns a match into status 141.

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/oracle-exemption-test.XXXXXX")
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

# Lists the `scripts/lib` files the copied oracle imports, rather than copying the directory.
copy_lib() {
  mkdir -p "$1/scripts/lib" || return 1
  for f in ci-oracles.mjs; do
    cp "$ROOT/scripts/lib/$f" "$1/scripts/lib/" || return 1
  done
}

#
# The fixture holds one derived oracle that no gate invokes; `.husky` and `.github` are empty of it.
o1_fixture() {
  local dir="$TMPROOT/o1-$1"
  rm -rf "$dir"
  mkdir -p "$dir/scripts" "$dir/.husky" "$dir/.github/workflows" "$dir/docs"
  mkdir -p "$dir/scripts/oracles" && cp "$ROOT/scripts/oracles/check-oracle-wiring.mjs" "$dir/scripts/oracles/" || return 1
  copy_lib "$dir" || return 1
  # The catalogue must exist and parse, or every case would exit 2 before reaching O1.
  printf '# t\n\n### Demo\n\nAn account of `demo:check`.\n' > "$dir/docs/oracles.md"
  printf '{"name":"t","scripts":{"demo:check":"node scripts/check-demo.mjs"}}\n' > "$dir/package.json"
  printf 'echo nothing\n' > "$dir/.husky/pre-push"
  # A gate is a thing that runs: prose under `.github/` is not a gate.
  printf 'name: ci\n' > "$dir/.github/workflows/ci.yml"
  printf '%s\n' "$2" > "$dir/AGENTS.md"
  (
    cd "$dir" || exit 1
    git init -q . && git add -A && git -c user.email=t@t -c user.name=t commit -qm f
  ) || return 1
  printf '%s\n' "$dir"
}

o1_run() {
  (cd "$1" && node scripts/oracles/check-oracle-wiring.mjs 2>&1)
}

echo "── O1 · an exemption must be prose, not a table cell ───────────────────"

table_doc='# t

| Oracle | Catches | Command |
| --- | --- | --- |
| Demo | something | `pnpm run demo:check` |
| Oracle wiring | an oracle that runs nowhere, or is exempt by a paragraph saying "NOT an oracle" | `pnpm run oracles:check` |
'
d=$(o1_fixture table "$table_doc") || {
  echo "NOT OK — fixture could not be built"
  exit 1
}
out=$(o1_run "$d")
status=$?
if [ "$status" -eq 0 ]; then
  no "a table cell cannot exempt an unwired oracle" "O1 did not fire — the table still grants a blanket"
elif [[ "$out" == *"[O1]"* ]] && [[ "$out" == *"demo:check"* ]]; then
  ok "a table cell cannot exempt an unwired oracle"
else
  no "a table cell cannot exempt an unwired oracle" "failed, but not with O1 on demo:check: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
fi

# The paired case: if this fails, the fix broke the mechanism and the real exemptions re-arm.
prose_doc='# t

| Oracle | Catches | Command |
| --- | --- | --- |
| Demo | something | `pnpm run demo:check` |

**`demo:check` is NOT an oracle**, and is deliberately wired into no gate: it
reaches the network, so it is neither offline nor deterministic.
'
d=$(o1_fixture prose "$prose_doc") || exit 1
if o1_run "$d" > /dev/null 2>&1; then
  ok "a real prose paragraph still exempts — the mechanism is narrowed, not broken"
else
  no "prose still exempts" "O1 fired on an oracle a prose paragraph disclaims: $(o1_run "$d" | head -3 | tr '\n' ' ')"
fi

split_doc='# t

**`demo:check` is a hard gate** and must run somewhere.

| Oracle | Catches | Command |
| --- | --- | --- |
| Demo | something | `pnpm run demo:check` |

Some unrelated paragraph that happens to say NOT an oracle about something else.
'
d=$(o1_fixture split "$split_doc") || exit 1
out=$(o1_run "$d")
if [[ "$out" == *"[O1]"* ]]; then
  ok "removing a table does not splice the paragraphs on either side of it together"
else
  no "table splice" "O1 did not fire — dropping rows joined two paragraphs into one"
fi

echo "── O4 · an index row must have an account behind it ───────────────────"

# AGENTS.md's row stays one line, since that file is inlined; O4 keeps it pointing at a reason.
o4_doc='# t

| Oracle | Catches | Command |
| --- | --- | --- |
| Demo | something | `pnpm run demo:check` |
'
d=$(o1_fixture o4 "$o4_doc") || exit 1
printf 'jobs:\n  a:\n    steps:\n      - run: pnpm run demo:check\n' > "$d/.github/workflows/ci.yml"
printf '# t\n\n### Something Else\n\nUnrelated.\n' > "$d/docs/oracles.md"
(cd "$d" && git add -A && git -c user.email=t@t -c user.name=t commit -qm o4) || exit 1
out=$(o1_run "$d")
if [[ "$out" == *"[O4]"* ]] && [[ "$out" == *"demo:check"* ]]; then
  ok "an indexed, wired oracle with no catalogue section fails O4"
else
  no "O4" "no O4 finding for an oracle the catalogue does not name: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
fi

# The paired case: with an account it passes, so an O4 that fires on everything fails here.
printf '# t\n\n### Demo\n\nAn account of `demo:check`.\n' > "$d/docs/oracles.md"
(cd "$d" && git add -A && git -c user.email=t@t -c user.name=t commit -qm o4b) || exit 1
if o1_run "$d" > /dev/null 2>&1; then
  ok "the same oracle passes once the catalogue names it"
else
  no "O4 paired" "still failing with an account present: $(o1_run "$d" | head -3 | tr '\n' ' ')"
fi

# A catalogue that stops parsing must exit 2, not assert nothing.
printf 'no sections here at all\n' > "$d/docs/oracles.md"
(cd "$d" && git add -A && git -c user.email=t@t -c user.name=t commit -qm o4c) || exit 1
out=$(o1_run "$d")
status=$?
if [ "$status" -eq 2 ] && [[ "$out" == *"no \"### \" sections"* ]]; then
  ok "a catalogue with no sections exits 2 instead of passing vacuously"
else
  no "O4 vacuity" "expected exit 2 and a shape complaint, got $status: $(printf '%s' "$out" | head -2 | tr '\n' ' ')"
fi

echo "── O1 · wiring is an INVOCATION, not a mention ─────────────────"

# The wiring check matches whole raw files, so a comment or prose can count as wiring.
#
# `wired_fixture <slug> <ci.yml body>` — one derived oracle, one workflow.
wired_fixture() {
  local dir
  dir=$(o1_fixture "$1" '# t

| Oracle | Catches | Command |
| --- | --- | --- |
| Demo | something | `pnpm run demo:check` |
') || return 1
  printf '%s\n' "$2" > "$dir/.github/workflows/ci.yml"
  ( cd "$dir" && git add -A && git -c user.email=t@t -c user.name=t commit -qm w ) || return 1
  printf '%s\n' "$dir"
}

d=$(wired_fixture real 'jobs:
  a:
    steps:
      - run: pnpm run demo:check') || exit 1
if o1_run "$d" > /dev/null 2>&1; then
  ok "a run: invocation is wiring"
else
  no "a run: invocation is wiring" "$(o1_run "$d" | head -3 | tr '\n' ' ')"
fi

# A list no step runs wires nothing, so the oracle must be named in a run step.
for case in 'run: pnpm run oracles:run' 'name: nothing runs the list'; do
  d=$(wired_fixture "wall-${case%%:*}" "jobs:
  a:
    steps:
      - $case") || exit 1
  printf '{"scripts":["demo:check"]}\n' > "$d/.github/ci-oracles.json"
  ( cd "$d" && git add -A && git -c user.email=t@t -c user.name=t commit -qm l ) || exit 1
  if [ "${case%%:*}" = run ]; then
    if o1_run "$d" > /dev/null 2>&1; then ok "a listed oracle is wired by the step that runs the list"
    else no "a listed oracle is wired by the step that runs the list" "$(o1_run "$d" | head -3 | tr '\n' ' ')"; fi
  else
    out=$(o1_run "$d")
    if [[ "$out" == *"[O1]"* ]]; then ok "a list no step runs is not wiring"
    else no "a list no step runs is not wiring" "O1 did not fire"; fi
  fi
done

# The acceptance case: delete the step but keep a comment naming it; O1 must fire.
d=$(wired_fixture comment 'jobs:
  a:
    steps:
      - run: echo nothing') || exit 1
out=$(o1_run "$d")
if [[ "$out" == *"[O1]"* ]] && [[ "$out" == *"demo:check"* ]]; then
  ok "deleting the step but leaving a comment naming it fails O1"
else
  no "comment is not wiring" "O1 did not fire: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
fi

d=$(wired_fixture namefield 'jobs:
  a:
    steps:
      - name: pnpm run demo:check
        run: echo nothing') || exit 1
out=$(o1_run "$d")
if [[ "$out" == *"[O1]"* ]]; then
  ok "a name: field is not wiring"
else
  no "name: is not wiring" "O1 did not fire: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
fi

d=$(wired_fixture prosefile 'jobs:
  a:
    steps:
      - run: echo nothing') || exit 1
printf 'Run `pnpm run demo:check` before pushing.\n' > "$d/.github/copilot-instructions.md"
( cd "$d" && git add -A && git -c user.email=t@t -c user.name=t commit -qm prose ) || exit 1
out=$(o1_run "$d")
if [[ "$out" == *"[O1]"* ]]; then
  ok "a prose file under .github/ is not a gate"
else
  no "prose is not a gate" "O1 did not fire: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
fi

# The paired direction: a block scalar still counts, and a comment inside one is still prose.
d=$(wired_fixture blockscalar 'jobs:
  a:
    steps:
      - run: |
          set -e
          pnpm run demo:check') || exit 1
if o1_run "$d" > /dev/null 2>&1; then
  ok "a run: block scalar is wiring"
else
  no "block scalar is wiring" "$(o1_run "$d" | head -3 | tr '\n' ' ')"
fi

d=$(wired_fixture hookshell 'jobs:
  a:
    steps:
      - run: echo nothing') || exit 1
printf '#!/usr/bin/env bash\n# demo:check used to run here\nnode scripts/check-demo.mjs\n' > "$d/.husky/pre-push"
( cd "$d" && git add -A && git -c user.email=t@t -c user.name=t commit -qm hook ) || exit 1
if o1_run "$d" > /dev/null 2>&1; then
  ok "the hook invoking the backing script directly is wiring"
else
  no "hook script path is wiring" "$(o1_run "$d" | head -3 | tr '\n' ' ')"
fi

echo "── O1 · a match must be the whole name ─────────────────────────"

# `secrets:check` is a prefix of `secrets:check:remote`; the pair is one script behind `--remote`.
exact_fixture() {
  local dir="$TMPROOT/exact-$1"
  rm -rf "$dir"
  mkdir -p "$dir/scripts" "$dir/.husky" "$dir/.github/workflows" "$dir/docs"
  mkdir -p "$dir/scripts/oracles" && cp "$ROOT/scripts/oracles/check-oracle-wiring.mjs" "$dir/scripts/oracles/" || return 1
  copy_lib "$dir" || return 1
  printf '# t\n\n### Demo\n\nAn account of `demo:check`.\n' > "$dir/docs/oracles.md"
  printf '%s\n' "$2" > "$dir/package.json"
  printf 'echo nothing\n' > "$dir/.husky/pre-push"
  printf '%s\n' "$3" > "$dir/.github/workflows/ci.yml"
  printf '# t\n\n| Oracle | Catches | Command |\n| --- | --- | --- |\n| Demo | x | `pnpm run demo:check` |\n' > "$dir/AGENTS.md"
  ( cd "$dir" && git init -q . && git add -A && git -c user.email=t@t -c user.name=t commit -qm f ) || return 1
  printf '%s\n' "$dir"
}

# A longer, unrelated alias must not credit the shorter one.
d=$(exact_fixture prefix \
  '{"name":"t","scripts":{"demo:check":"node scripts/check-demo.mjs","demo:checkpoint":"node scripts/checkpoint.mjs"}}' \
  'jobs:
  a:
    steps:
      - run: pnpm run demo:checkpoint') || exit 1
out=$(o1_run "$d")
if [[ "$out" == *"[O1]"* ]] && [[ "$out" == *"demo:check "* || "$out" == *"demo:check —"* ]]; then
  ok "an unrelated longer alias does not credit the shorter one"
else
  no "prefix collision" "O1 did not fire on demo:check: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
fi

# A documented `<alias>:<suffix>` pair running the same script is one oracle behind two doors.
d=$(exact_fixture sibling \
  '{"name":"t","scripts":{"demo:check":"node scripts/check-demo.mjs","demo:check:remote":"node scripts/check-demo.mjs --remote"}}' \
  'jobs:
  a:
    steps:
      - run: pnpm run demo:check:remote') || exit 1
if o1_run "$d" > /dev/null 2>&1; then
  ok "an <alias>:<suffix> sibling running the same script is wiring"
else
  no "sibling wiring" "$(o1_run "$d" | head -3 | tr '\n' ' ')"
fi

# Sharing a script is not enough: a shorter sibling that provisions is a different verb.
d=$(exact_fixture doer \
  '{"name":"t","scripts":{"demo:check":"node scripts/check-demo.mjs --check","demo":"node scripts/check-demo.mjs"}}' \
  'jobs:
  a:
    steps:
      - run: pnpm run demo') || exit 1
out=$(o1_run "$d")
if [[ "$out" == *"[O1]"* ]]; then
  ok "a shorter sibling that DOES the thing is not proof the check runs"
else
  no "doer is not the checker" "O1 did not fire: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
fi

echo "── O3 · the documented command must be the one that runs ───────"

# A `bash scripts/x.sh` named only by a comment under .github/ is not wiring.
d=$(wired_fixture o3 'jobs:
  a:
    steps:
      - run: pnpm run demo:check') || exit 1
printf '# t\n\n| Oracle | Catches | Command |\n| --- | --- | --- |\n| Demo | x | `bash scripts/demo-gate.sh` |\n' > "$d/AGENTS.md"
( cd "$d" && git add -A && git -c user.email=t@t -c user.name=t commit -qm o3 ) || exit 1
out=$(o1_run "$d")
if [[ "$out" == *"[O3]"* ]] && [[ "$out" == *"demo-gate.sh"* ]]; then
  ok "a documented .sh named only in a comment fails O3"
else
  no "O3 comment" "O3 did not fire: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
fi

if node scripts/oracles/check-oracle-wiring.mjs > /dev/null 2>&1; then
  ok "oracles:check still passes on the real tree"
else
  no "oracles real tree" "the fix changed the verdict on the real tree"
fi

echo "── content tripwire on AGENTS.md ──────────────────────────────────────"

# Measures the doc's raw figure, which climbs back toward 39 if a table names every oracle again.
blanket=$(node -e '
  const fs = require("fs");
  const P = /NOT an oracle|not an oracle|are NOT oracles|not oracles/;
  const t = fs.readFileSync("AGENTS.md", "utf8");
  const prose = t.split("\n").map((l) => (l.trimStart().startsWith("|") ? "" : l)).join("\n");
  const names = Object.keys(JSON.parse(fs.readFileSync("package.json", "utf8")).scripts)
    .filter((n) => n.endsWith(":check") || n === "check:product-wiring");
  const ex = (n, txt) => txt.split(/\n\s*\n/).some((p) => p.includes(n) && P.test(p));
  console.log(names.filter((n) => ex(n, t)).length + " " + names.filter((n) => ex(n, prose)).length);
' 2>&1)
before=${blanket%% *}
after=${blanket##* }
if [ -z "$after" ] || [ -z "$before" ]; then
  no "content tripwire" "could not measure exemptions ($blanket)"
elif [ "$after" -ge 10 ] 2>/dev/null; then
  no "content tripwire" "prose alone exempts $after oracle(s) — expected fewer than 10 (raw: $before)"
elif [ "$before" -ge 10 ] 2>/dev/null; then
  ok "prose alone exempts $after oracle(s) — the fix holds (a table cell still names $before beside the phrase)"
else
  ok "prose exempts $after oracle(s); no table cell re-supplies the phrase"
fi

echo "────────────────────────────────────────────────────────────────────────"
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
