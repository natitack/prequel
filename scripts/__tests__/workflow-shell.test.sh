#!/usr/bin/env bash
# Tests for scripts/oracles/check-workflow-shell.mjs — the shell-quoting oracle.
#
# A clean tree proves only today's state, so the defect class is a fixture.
# Every stated non-scope also gets a case, since an over-eager quoting check gets switched off.
#
# Matches use `[[ ... ]]`, not `grep -q`: under pipefail, a `SIGPIPE` turns a match into status 141.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"
ORACLE="$ROOT/scripts/oracles/check-workflow-shell.mjs"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/workflow-shell-test.XXXXXX")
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

# Runs the oracle on a throwaway tree with one workflow; `$1` is its body, and the output is echoed.
run_on() {
  local dir
  dir=$(mktemp -d "$TMPROOT/case.XXXXXX")
  mkdir -p "$dir/.github/workflows"
  cat >"$dir/.github/workflows/probe.yml"
  (cd "$dir" && node "$ORACLE" 2>&1)
}

expect_fail() {
  local label="$1" out status
  out=$(run_on)
  status=$?
  if [ "$status" -eq 0 ]; then
    no "$label" "the oracle passed; it must fail"
  elif [[ $out != *"[S1]"* ]]; then
    no "$label" "failed without an [S1] finding: ${out:0:160}"
  else
    ok "$label"
  fi
}

expect_pass() {
  local label="$1" out status
  out=$(run_on)
  status=$?
  if [ "$status" -ne 0 ]; then
    no "$label" "the oracle failed; it must pass: ${out:0:200}"
  else
    ok "$label"
  fi
}

echo "── the real tree ───────────────────────────────────────────────────────"

out=$(cd "$ROOT" && node "$ORACLE" 2>&1)
if [ $? -eq 0 ]; then
  ok "this repository's own workflows pass"
else
  no "this repository's own workflows pass" "${out:0:300}"
fi

# The success line's count is load-bearing: at zero the oracle has stopped matching, not the tree.
#
# The leading space stops `0` matching the `0` of `10`; `%d` bounded by spaces is the count alone.
if [[ $out == *" 0 multi-line single-quoted script(s)"* ]]; then
  no "it reports how many regions it actually inspected" "it inspected none"
else
  ok "it reports how many regions it actually inspected"
fi

echo "── the defect class ────────────────────────────────────────────────"

# An apostrophe in a JavaScript comment ends a single-quoted `node -e` script early, so the step
# runs half a program. The finding quotes the offending line back.
dir=$(mktemp -d "$TMPROOT/quote.XXXXXX")
mkdir -p "$dir/.github/workflows"
cat >"$dir/.github/workflows/probe.yml" <<'YAML'
jobs:
  probe:
    steps:
      - name: Bundle the branch
        run: |
          node -e '
            // run only when the gate's `if:` went false
            console.log(1);
          '
YAML
quoted=$( (cd "$dir" && node "$ORACLE" 2>&1) )
if [[ $quoted == *"[S1]"* && $quoted == *"went false"* ]]; then
  ok "it catches the defect and quotes the offending line back"
else
  no "it catches the defect and quotes the offending line back" "${quoted:0:200}"
fi

echo "── what must fail ──────────────────────────────────────────────────────"

expect_fail "an apostrophe in a comment inside node -e" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          node -e '
            // the agent's report — this apostrophe ends the script
            const x = 1;
          '
YAML

expect_fail "an apostrophe in a quoted shell literal inside node -e" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          node -e '
            const x = 1;
            // compared against '0' which is not what you think
          '
YAML

expect_fail "sh -c, not just node -e" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          sh -c '
            echo it's broken
          '
YAML

expect_fail "an opener nothing closes is reported, not skipped" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          node -e '
            const x = 1;
      - run: echo next
YAML

# Not a list of commands: a multi-line `awk '` is matched too.
expect_fail "awk, which is in no list of commands" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          got=$(awk '
            # the field's name
            { print $1 }
          ' file.txt)
YAML

expect_fail "jq, likewise" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          jq '
            .items[] | select(.name == "it's here")
          ' data.json
YAML

#
# A `run:` body in a composite action is checked too; it does not become safe by moving.
#
adir=$(mktemp -d "$TMPROOT/action.XXXXXX")
mkdir -p "$adir/.github/workflows" "$adir/.github/actions/rig"
cat >"$adir/.github/workflows/probe.yml" <<'YAML'
jobs:
  probe:
    steps:
      - uses: ./.github/actions/rig
YAML
cat >"$adir/.github/actions/rig/action.yml" <<'YAML'
name: rig
description: brings something up
runs:
  using: composite
  steps:
    - shell: bash
      run: |
        node -e '
          // the agent's report — this apostrophe ends the script
          const x = 1;
        '
YAML
aout=$( (cd "$adir" && node "$ORACLE" 2>&1) )
astatus=$?
if [ "$astatus" -eq 0 ]; then
  no "a broken script inside a composite action is caught" "the oracle passed; it must fail"
elif [[ $aout != *"[S1]"* ]]; then
  no "a broken script inside a composite action is caught" "failed without an [S1] finding: ${aout:0:160}"
elif [[ $aout != *".github/actions/rig/action.yml"* ]]; then
  no "a broken script inside a composite action is caught" "it did not name the action: ${aout:0:200}"
else
  ok "a broken script inside a composite action is caught"
fi

echo "── what must NOT fail ──────────────────────────────────────────────────"

expect_pass "a one-line single-quoted argument is out of scope" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          grep -q 'it is fine here' file.txt
          node -e 'console.log("one line")'
YAML

expect_pass "an apostrophe outside every quoted region" <<'YAML'
jobs:
  probe:
    steps:
      # the runner's own comment, in YAML, is not inside anything
      - run: |
          echo "the agent's branch"
          node -e '
            const x = 1;
          '
YAML

expect_pass "an apostrophe after the region closes" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          node -e '
            const x = 1;
          '
          echo "now we're outside it"
YAML

expect_pass "a double-quoted script containing apostrophes" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          node -e "
            // the agent's report is fine in double quotes
            const x = 1;
          "
YAML

expect_pass "a workflow with no inline scripts at all" <<'YAML'
jobs:
  probe:
    steps:
      - run: echo hello
YAML

# A shell comment ending in a possessive apostrophe opens no quote: bash does no processing there.
expect_pass "a possessive apostrophe ending a shell comment" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          set -uo pipefail
          # Deliberately not `-c workers/<dir>/wrangler.toml`: two workers'
          # wrangler name differs from their directory.
          echo done
YAML

# A line with an even number of apostrophes closes what it opens, even when it ends in one.
expect_pass "a line ending in a closed single-quoted pair" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          printf '%s\n' "$changed" | sed 's/^/    /'
          echo "${x:-'refused'}"
YAML

echo "── S2: a turbo run names its concurrency ────────────────────────────────"

# `$2` is the finding the failure must carry; the body is on stdin.
expect_finding() {
  local label="$1" rule="$2" out status
  out=$(run_on)
  status=$?
  if [ "$status" -eq 0 ]; then
    no "$label" "the oracle passed; it must fail"
  elif [[ $out != *"[$rule]"* ]]; then
    no "$label" "failed without an [$rule] finding: ${out:0:160}"
  else
    ok "$label"
  fi
}

expect_finding "a bare turbo run" S2 <<'YAML'
jobs:
  probe:
    steps:
      - run: pnpm exec turbo run build --filter=@workers/shared
YAML

expect_finding "a bare turbo run inside a subshell, in a block scalar" S2 <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          ( cd "$ROOT" && pnpm exec turbo run build --continue )
YAML

expect_pass "a turbo run that names its concurrency" <<'YAML'
jobs:
  probe:
    steps:
      - run: pnpm exec turbo run build --filter=@workers/shared --concurrency 2
YAML

expect_pass "a turbo run whose concurrency is on a continuation line" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          pnpm exec turbo run build \
            --concurrency=2
YAML

# `turbo ls` runs no task, and prose about turbo is not a command.
expect_pass "turbo ls, and a comment naming turbo run" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          # `turbo run typecheck` builds every dist-emitting package itself
          pnpm exec turbo ls --affected
YAML

echo "── S3: a | tee runs under pipefail ─────────────────────────────────────"

# A failing audit step must not report success.
expect_finding "a one-line run piping into tee, no shell" S3 <<'YAML'
jobs:
  probe:
    steps:
      - name: Dependency vulnerability audit
        id: audit
        continue-on-error: true
        run: bash scripts/oracles/check-vulnerabilities.sh 2>&1 | tee /tmp/audit.log
YAML

expect_finding "a tee on a continuation line of a block scalar, no shell" S3 <<'YAML'
jobs:
  probe:
    steps:
      - name: Tested?
        run: |
          bash scripts/ci/ci-tree-already-tested.sh \
            | tee -a "$GITHUB_OUTPUT"
YAML

expect_finding "shell: sh does not turn pipefail on" S3 <<'YAML'
jobs:
  probe:
    steps:
      - shell: sh
        run: make | tee build.log
YAML

expect_pass "shell: bash, before or after run:" <<'YAML'
jobs:
  probe:
    steps:
      - name: before
        shell: bash
        run: make | tee build.log
      - name: after
        run: make | tee build.log
        shell: bash
YAML

expect_pass "a script that sets pipefail itself" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          set -euo pipefail
          make | tee build.log
YAML

# A neighbouring step's shell is not this step's, and prose is not a pipe.
expect_finding "another step's shell: bash does not cover this one" S3 <<'YAML'
jobs:
  probe:
    steps:
      - name: covered
        shell: bash
        run: make | tee a.log
      - name: not covered
        run: make | tee b.log
YAML

expect_pass "a comment naming | tee" <<'YAML'
jobs:
  probe:
    steps:
      - run: |
          # `vitest … | tee` reported tee's exit once
          echo done
YAML

echo
echo "─────────────────────────────────────────"
echo "  ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ] || exit 1
