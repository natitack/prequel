#!/usr/bin/env bash
# Tests for scripts/oracles/check-workflow-size.mjs. Exit 1 when a case is wrong.
#
# Both bounds are empirical: GitHub documents no step limit. The cases pin the boundaries: a file
# or scalar at exactly the accepted size passes, and one byte over fails.
set -uo pipefail

# `[[ $x == *y* ]]`, not `… | grep -q y`: under pipefail a `grep -q` SIGPIPEs its producer.

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/workflow-size-test.XXXXXX")
trap 'rm -rf "$TMPROOT"' EXIT

PASS=0
FAIL=0
ok() { echo "ok   [$1]"; PASS=$((PASS + 1)); }
no() { echo "NOT OK [$1] — $2"; FAIL=$((FAIL + 1)); }

# Whole directories are copied: Z2 follows a block scalar into an action through `scripts/lib/`.
fixture() {
  local dir="$TMPROOT/case-$1"
  rm -rf "$dir"
  mkdir -p "$dir/scripts/lib" "$dir/.github/workflows" "$dir/.github/actions"
  mkdir -p "$dir/scripts/oracles" && cp "$ROOT/scripts/oracles/check-workflow-size.mjs" "$dir/scripts/oracles/" || return 1
  cp -r "$ROOT/scripts/lib/." "$dir/scripts/lib/" || return 1
  cp -r "$ROOT/.github/workflows/." "$dir/.github/workflows/" || return 1
  cp -r "$ROOT/.github/actions/." "$dir/.github/actions/" || return 1
  echo "$dir"
}

run_in() { ( cd "$1" && node scripts/oracles/check-workflow-size.mjs 2>&1 ); }

expect_fail() {
  local dir="$1" rule="$2" needle="$3" what="$4" out status
  out=$(run_in "$dir"); status=$?
  if [ "$status" -eq 0 ]; then
    no "$what" "oracle PASSED on a tree it should have refused"
  elif [[ "$out" != *"[$rule]"* ]]; then
    no "$what" "failed, but not with $rule: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"
  elif [ -n "$needle" ] && [[ "$out" != *"$needle"* ]]; then
    no "$what" "fired $rule but without naming '$needle'"
  else
    ok "$what"
  fi
}

expect_pass() {
  local dir="$1" what="$2" out
  if out=$(run_in "$dir"); then ok "$what"
  else no "$what" "oracle REFUSED a tree it should have accepted: $(printf '%s' "$out" | head -3 | tr '\n' ' ')"; fi
}

d=$(fixture real) || { echo "NOT OK — fixture failed"; exit 1; }
expect_pass "$d" "the committed tree is under both bounds"

# An oversize workflow whose bulk is one comment-heavy `run:` scalar trips both rules, and the
# diagnostic names the cause: a byte count cannot tell an added step from an essay.
d=$(fixture oversize) || exit 1
{
  printf 'name: oversize\non: workflow_dispatch\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: |\n'
  for _ in $(seq 1 3000); do printf '          # xxxxxx\n'; done
  for _ in $(seq 1 6000); do printf '# a top-level comment line of padding\n'; done
} > "$d/.github/workflows/zz-oversize.yml"
expect_fail "$d" Z1 "zz-oversize.yml" "an oversize workflow file trips Z1"
expect_fail "$d" Z2 "block scalar" "an oversize scalar in it trips Z2"

out=$(run_in "$d")
[[ "$out" == *"are comments"* ]] \
  && ok "Z1 names the comment share, so the reader knows which fix applies" \
  || no "Z1 diagnostic" "does not report the comment share"
[[ "$out" == *"three-line pointer"* ]] \
  && ok "Z1 names the way to move prose out" \
  || no "Z1 diagnostic" "does not name the way to move prose out"
[[ "$out" == *"empirical"* ]] \
  && ok "the diagnostic says the bound is empirical, not published" \
  || no "diagnostic" "does not say the bound is empirical"
[[ "$out" == *"Do not raise"* ]] \
  && ok "the diagnostic forbids raising the constant without a proving push" \
  || no "diagnostic" "does not warn against raising the constant"

# `>` not `>=`: a file at exactly the accepted size is one GitHub accepted.
d=$(fixture at-file-bound) || exit 1
node -e '
  const fs = require("node:fs");
  const p = process.argv[1];
  fs.writeFileSync(p, "name: pad\non: workflow_dispatch\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo hi\n");
  const want = Number(process.argv[2]);
  let s = fs.readFileSync(p, "utf8");
  s += "#".repeat(want - Buffer.byteLength(s, "utf8") - 1) + "\n";
  fs.writeFileSync(p, s);
  if (Buffer.byteLength(fs.readFileSync(p), "utf8") !== want) { console.error("pad failed"); process.exit(3); }
' "$d/.github/workflows/zz-pad.yml" 122650 || exit 1
expect_pass "$d" "a file at exactly the accepted size passes"

node -e '
  const fs = require("node:fs");
  const p = process.argv[1];
  fs.appendFileSync(p, "#\n");
' "$d/.github/workflows/zz-pad.yml" || exit 1
expect_fail "$d" Z1 "zz-pad.yml" "one byte over the accepted file size fails"

d=$(fixture at-scalar-bound) || exit 1
# The padding is measured, not computed: a hand-computed pad landed two bytes out.
( cd "$d" && node --input-type=module -e '
  import { writeFileSync, readFileSync } from "node:fs";
  import { blockScalars } from "./scripts/oracles/check-workflow-size.mjs";
  const p = ".github/workflows/zz-scalar.yml";
  const want = 18758;
  const head = "name: pad\non: workflow_dispatch\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - name: big\n        run: |\n";
  const measure = () => Math.max(...blockScalars(readFileSync(p, "utf8")).map((x) => x.bytes));
  const write = (body) => writeFileSync(p, head + body);
  let n = 1;
  write("          # x\n".repeat(n));
  while (measure() < want) { n += 1; write("          # x\n".repeat(n)); }
  n -= 1;
  const body = "          # x\n".repeat(n);
  let tail = "          #";
  write(body + tail + "\n");
  while (measure() < want) { tail += "#"; write(body + tail + "\n"); }
  if (measure() !== want) { console.error("could not hit " + want + ", got " + measure()); process.exit(3); }
' ) || exit 1
measured=$( cd "$d" && node --input-type=module -e '
  import { readFileSync } from "node:fs";
  import { blockScalars } from "./scripts/oracles/check-workflow-size.mjs";
  console.log(Math.max(...blockScalars(readFileSync(".github/workflows/zz-scalar.yml", "utf8")).map((x) => x.bytes)));
' )
if [ "$measured" != "18758" ]; then
  no "scalar boundary fixture" "built a scalar of $measured bytes, wanted exactly 18758"
else
  expect_pass "$d" "a block scalar at exactly the accepted size passes"
  printf '          # yyyy\n' >> "$d/.github/workflows/zz-scalar.yml"
  expect_fail "$d" Z2 "zz-scalar.yml" "a block scalar over the accepted size fails"
fi

# Z2 follows a scalar into a composite action and Z1 does not; the runner reads both alike.
d=$(fixture in-action) || exit 1
mkdir -p "$d/.github/actions/oversize"
{
  printf 'name: oversize\ndescription: a fixture\nruns:\n  using: composite\n  steps:\n    - shell: bash\n      run: |\n'
  # Dedented before measuring, so 3000 lines is ~27,000 bytes, past the rejected 24,443.
  for _ in $(seq 1 3000); do printf '        # xxxxxx\n'; done
} > "$d/.github/actions/oversize/action.yml"
expect_fail "$d" Z2 "actions/oversize/action.yml" "an oversize scalar inside a composite action fails"

# Action manifests have no measured bound, so the file bound does not apply to them.
d=$(fixture big-action) || exit 1
mkdir -p "$d/.github/actions/huge"
{
  printf 'name: huge\ndescription: a fixture\nruns:\n  using: composite\n  steps:\n'
  for _ in $(seq 1 8000); do printf '    - shell: bash\n      run: echo xxxxxxxxxxxxxxxxxxxx\n'; done
} > "$d/.github/actions/huge/action.yml"
out=$(run_in "$d"); status=$?
if [[ $out == *"[Z1]"* ]]; then
  no "the file bound is not borrowed for an action" "Z1 fired on an action manifest"
elif [ "$status" -ne 0 ]; then
  no "the file bound is not borrowed for an action" "the oracle failed: ${out:0:200}"
else
  ok "the file bound is not borrowed for an action"
fi

# A notice prints without failing, so a quantity nearing an undocumented limit stays visible.
#
# The fixture pads top-level comments: the file nears its bound and no scalar does.
d=$(fixture notice) || exit 1
( cd "$d" && node --input-type=module -e '
  import { writeFileSync, statSync } from "node:fs";
  const p = ".github/workflows/zz-notice.yml";
  const want = Math.ceil(122650 * 0.95);
  const head = "name: pad\non: workflow_dispatch\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n";
  let n = 1;
  const write = () => writeFileSync(p, head + "# x\n".repeat(n));
  write();
  while (statSync(p).size < want) { n += 1000; write(); }
  while (statSync(p).size > 122650) { n -= 1; write(); }
' ) || exit 1
out=$(run_in "$d"); status=$?
if [ "$status" -ne 0 ]; then
  no "notice does not fail" "a tree at 95% of the file bound failed instead of noticing"
elif [[ "$out" != *"headroom"* ]]; then
  no "notice is printed" "no headroom notice on a file at 95% of the bound"
elif [[ "$out" != *"zz-notice.yml"* ]]; then
  no "notice names the file" "a headroom notice that does not say WHICH file is not actionable"
else
  ok "a quantity near the bound is PRINTED, never failed"
fi

# A tree well under the bound must print no notice, or the notice means nothing.
d=$(fixture quiet) || exit 1
rm -f "$d"/.github/workflows/*
printf 'name: small\non: workflow_dispatch\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n' \
  > "$d/.github/workflows/zz-small.yml"
out=$(run_in "$d"); status=$?
if [ "$status" -ne 0 ]; then
  no "a small tree passes" "a one-workflow tree failed"
elif [[ "$out" == *"headroom"* ]]; then
  no "no notice when there is headroom" "printed a headroom notice for a 150-byte workflow"
else
  ok "a quantity nowhere near the bound is not announced"
fi

# An absent workflow is what this oracle exists to catch, so an empty corpus must fail.
d=$(fixture empty) || exit 1
rm -f "$d"/.github/workflows/*
out=$(run_in "$d"); status=$?
if [ "$status" -eq 0 ]; then
  no "empty corpus refuses" "passed over zero workflow files"
else
  ok "an empty workflow directory is refused, not passed vacuously"
fi

echo
echo "workflow-size: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
