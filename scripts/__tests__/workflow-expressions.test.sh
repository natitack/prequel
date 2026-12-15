#!/usr/bin/env bash
# Tests for scripts/oracles/check-workflow-expressions.mjs — the expression oracle.
#
#
#
#
# The rule turns on `# ${{ }}`: fatal inside a `run:` body, harmless as a YAML comment. Both must be
# asserted, or the check would miss the defect or condemn a correct comment.
#
# Matches use `[[ ... ]]`, not `grep -q`: under pipefail, a `SIGPIPE` turns a match into status 141.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"
ORACLE="$ROOT/scripts/oracles/check-workflow-expressions.mjs"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/workflow-expr-test.XXXXXX")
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

# A throwaway tree with one workflow, or with `AS_ACTION=1` one composite action.
run_on() {
  local dir
  dir=$(mktemp -d "$TMPROOT/case.XXXXXX")
  mkdir -p "$dir/.github/workflows"
  if [ "${AS_ACTION:-0}" = 1 ]; then
    mkdir -p "$dir/.github/actions/probe"
    cat >"$dir/.github/actions/probe/action.yml"
  else
    cat >"$dir/.github/workflows/probe.yml"
  fi
  (cd "$dir" && node "$ORACLE" 2>&1)
}

expect_fail() {
  local label="$1" rule="$2" out status
  out=$(run_on)
  status=$?
  if [ "$status" -eq 0 ]; then
    no "$label" "the oracle passed; it must fail"
  elif [[ $out != *"[$rule]"* ]]; then
    no "$label" "failed without a [$rule] finding: ${out:0:200}"
  else
    ok "$label"
  fi
}

expect_pass() {
  local label="$1" out status
  out=$(run_on)
  status=$?
  if [ "$status" -ne 0 ]; then
    no "$label" "the oracle failed; it must pass: ${out:0:220}"
  else
    ok "$label"
  fi
}

echo "── the real tree ───────────────────────────────────────────────────────"
out=$(cd "$ROOT" && node "$ORACLE" 2>&1)
if [ $? -eq 0 ]; then
  ok "the repository's own workflows pass"
else
  no "the repository's own workflows pass" "${out:0:300}"
fi

echo "── X1: the case that shipped ───────────────────────────────────────────"

# Prose about an expression inside a `run:` body is a defect, the shape that broke a real run.
expect_fail "an empty expression inside a run: block" X1 <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - name: Push the branch
        run: |
          # The default branch comes from $GITHUB_EVENT_PATH, not from a `${{ }}`
          # expression.
          echo hello
YML

expect_fail "an empty expression in an if:" X1 <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    if: ${{ }}
    steps:
      - run: echo hello
YML

expect_fail "an empty expression with inner whitespace" X1 <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - run: |
          echo "${{    }}"
YML

echo "── X2: a brace nothing closes ──────────────────────────────────────────"

expect_fail "an unclosed expression" X2 <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - run: echo ${{ github.sha
YML

echo "── what it must NOT fire on ────────────────────────────────────────────"

# A YAML comment is harmless: YAML drops it, so GitHub never sees the text.
expect_pass "the same four characters in a YAML comment" <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      # `mend-report-script.test.mjs` had to build a textual `${{ }}` expander
      # in order to run this code at all.
      - run: echo hello
YML

expect_pass "ordinary expressions" <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ${{ vars.CI_RUNNER || 'ubuntu-latest' }}
    steps:
      - run: echo "${{ github.sha }} ${{ needs.a.outputs.b }}"
YML

# Expressions may span lines, so a per-line balance test would wrongly flag `if: >-` blocks.
expect_pass "an expression spanning lines" <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    if: >-
      ${{ github.event_name == 'push' &&
          github.ref == 'refs/heads/main' }}
    steps:
      - run: echo hello
YML

expect_pass "shell parameter expansion" <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - run: |
          echo "${BRANCH}" "${REWOUND_FROM:-}"
          if [ -n "${X:-}" ]; then echo "${X}"; fi
YML

echo "── X3: the shape that cannot produce its own operand ───────────────────"

# `true && ''` is `''`, and `'' || 'pnpm'` is `'pnpm'`, since the empty string is falsy.
# The fixture lives here: the tree has one instance, fixed, so the suite must carry the shape.
#
expect_fail "a falsy value in the && position, as setup-node shipped it" X3 <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v6
        with:
          cache: ${{ runner.environment == 'self-hosted' && '' || 'pnpm' }}
YML

# `false` and `0` are falsy to GitHub too, so the rule is about falsiness, not quoting.
expect_fail "a literal false in the && position" X3 <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - run: echo hello
        if: ${{ inputs.skip && false || true }}
YML

# The fix moves the reachable value into the `&&` position and inverts the condition.
expect_pass "the same decision written so both operands are reachable" <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v6
        with:
          cache: ${{ runner.environment == 'github-hosted' && 'pnpm' || '' }}
YML

# Two non-falsy operands are an ordinary GitHub idiom and must stay clean.
expect_pass "a choice between two reachable values" <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - run: echo hello
        if: ${{ github.event_name == 'push' && 'main' || 'pr' }}
YML

# `&&` and `||` are shell operators in a `run:` body, not expressions.
expect_pass "shell && and || in a run: body" <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - run: |
          test -f missing && echo yes || echo no
          [ -n "${X:-}" ] && printf '' || true
YML

echo "── X4: a context a composite action cannot read ──────────────────────────"

# `secrets` in an action input's description is still expanded, so the action fails to load.
AS_ACTION=1 expect_fail "secrets in a composite action's input description" X4 <<'YML'
name: probe
inputs:
  token:
    description: 'Pass ${{ toJSON(secrets.X) }} from the caller'
runs:
  using: composite
  steps:
    - run: echo hi
      shell: bash
YML

AS_ACTION=1 expect_fail "vars in a composite step's env" X4 <<'YML'
name: probe
runs:
  using: composite
  steps:
    - run: echo "$V"
      shell: bash
      env:
        V: ${{ vars.SOMETHING }}
YML

AS_ACTION=1 expect_fail "needs in a composite step's if" X4 <<'YML'
name: probe
runs:
  using: composite
  steps:
    - run: echo hi
      shell: bash
      if: ${{ needs.build.result == 'success' }}
YML

AS_ACTION=1 expect_pass "the contexts a composite action has, and the words inside a string" <<'YML'
name: probe
inputs:
  token:
    description: Pass the token in; an action reads no secrets of its own.
runs:
  using: composite
  steps:
    - run: echo "${{ inputs.token }} ${{ github.sha }} ${{ runner.os }} ${{ env.X }}"
      shell: bash
      if: ${{ steps.x.outputs.secrets != 'secrets.Y' && job.status == 'success' }}
YML

# The same expression is fine in a workflow, which does have the context.
expect_pass "secrets in a workflow" <<'YML'
name: probe
on: workflow_dispatch
jobs:
  go:
    runs-on: ubuntu-latest
    steps:
      - run: echo hi
        env:
          T: ${{ secrets.X }}
YML

echo
echo "── ${PASS} passed, ${FAIL} failed ──"
[ "$FAIL" -eq 0 ]
