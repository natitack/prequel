#!/usr/bin/env bash
# Tests for scripts/oracles/check-workflow-permissions.mjs — the job-permissions oracle.
#
# A clean tree proves only today's state, so every rule gets a synthetic workflow that breaks it,
# and every stated exemption a case proving it does not fire.
set -uo pipefail

# Matches use `[[ ... ]]`, not `grep -q`: under pipefail, a `SIGPIPE` turns a match into status 141.

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/workflow-perms-test.XXXXXX")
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

# A minimal copy of the oracle, its lib and the workflows; whole directories, every copy checked.
fixture() {
  local dir="$TMPROOT/case-$1"
  rm -rf "$dir"
  mkdir -p "$dir/scripts" "$dir/.github/workflows"
  mkdir -p "$dir/scripts/oracles" && cp "$ROOT/scripts/oracles/check-workflow-permissions.mjs" "$dir/scripts/oracles/" || return 1
  cp -r "$ROOT/scripts/lib" "$dir/scripts/lib" || return 1
  cp -r "$ROOT/.github/workflows/." "$dir/.github/workflows/" || return 1
  echo "$dir"
}

# Writes a module under the fixture root.
module() {
  mkdir -p "$(dirname "$1/$2")" && printf '%s\n' "$3" > "$1/$2"
}

run_in() {
  ( cd "$1" && node scripts/oracles/check-workflow-permissions.mjs 2>&1 )
}

# Refuses a no-op mutation, which would otherwise blame the oracle for a typo in the suite.
mutate() {
  local dir="$1" file="$2" expr="$3"
  node -e '
    const { readFileSync, writeFileSync } = require("node:fs");
    const path = process.argv[1];
    const s = readFileSync(path, "utf8");
    const out = (function (s) { return '"$expr"'; })(s);
    if (out === s) { console.error("mutation was a no-op on " + path); process.exit(3); }
    writeFileSync(path, out);
  ' "$dir/$file" || return 1
}

# expect_fail <dir> <rule-id> <needle> <description>
expect_fail() {
  local dir="$1" rule="$2" needle="$3" what="$4"
  local out status
  out=$(run_in "$dir")
  status=$?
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

# expect_pass <dir> <description>
expect_pass() {
  local dir="$1" what="$2"
  local out
  if out=$(run_in "$dir"); then
    ok "$what"
  else
    no "$what" "$(printf '%s' "$out" | head -3 | tr '\n' ' ')"
  fi
}

# Drops a synthetic workflow beside the real ones; the `zz-` prefix keeps it last.
synthetic() {
  printf '%s\n' "$2" > "$1/.github/workflows/zz-synthetic.yml"
}

echo "── the real tree ───────────────────────────────────────────────────────"

DIR=$(fixture baseline)
if out=$(run_in "$DIR"); then
  ok "every job on the real tree grants what its steps need"
else
  no "every job on the real tree grants what its steps need" "$(printf '%s' "$out" | head -5 | tr '\n' ' ')"
fi

echo "── a job that opens a pull request ─────────────────────────────────────"

# P3: a default-token `issues.*` write whose target is a pull request needs `pull-requests: write`.
DIR=$(fixture p3)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: write
      issues: write
    steps:
      - uses: actions/github-script@v7
        with:
          script: |
            await github.rest.pulls.create({ owner: "o", repo: "r", head: "h", base: "main" });
            await github.rest.issues.addLabels({ owner: "o", repo: "r", issue_number: 1, labels: ["x"] });'
expect_fail "$DIR" P3 'probe' "a PR label write without pull-requests: write"

echo "── one synthetic workflow per rule ──────────────────────────────────────"

# P2: an issue comment on the default token needs `issues: write`.
DIR=$(fixture p2)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - uses: actions/github-script@v7
        with:
          script: |
            await github.rest.issues.createComment({ owner: "o", repo: "r", issue_number: 1, body: "x" });'
expect_fail "$DIR" P2 'issues: write' "synthetic: an issue comment in a job granting no issues scope"

# P2a: a workflow dispatch on the default token needs `actions: write`.
DIR=$(fixture p2a)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      actions: read
    steps:
      - uses: actions/github-script@v7
        with:
          script: |
            await github.rest.actions.createWorkflowDispatch({ owner: "o", repo: "r", workflow_id: "x.yml", ref: "main" });'
expect_fail "$DIR" P2a 'actions: write' "synthetic: a dispatch in a job granting only actions: read"

# The rule derives from the call, not the file: a synthetic workflow reading a run is refused too.
DIR=$(fixture sp2b)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - uses: actions/github-script@v7
        with:
          script: |
            await github.rest.actions.listJobsForWorkflowRun({ owner: "o", repo: "r", run_id: 1 });'
expect_fail "$DIR" P2b 'actions: read' "synthetic: an Actions API read in a job granting no actions scope"

# `issues.*` serves issues and pull requests, so the governing scope of a read is undecidable here.
DIR=$(fixture sp2bx)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - uses: actions/github-script@v7
        with:
          script: |
            await github.rest.issues.get({ owner: "o", repo: "r", issue_number: 1 });
            await github.rest.pulls.listCommits({ owner: "o", repo: "r", pull_number: 1 });'
expect_pass "$DIR" "an issues.* read stays undecidable — P2b is anchored on .rest.actions."

# P4 write: `gh issue close` on the default token needs `issues: write`.
DIR=$(fixture p4w)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      issues: read
    steps:
      - run: gh issue close 1
        env:
          GH_TOKEN: ${{ github.token }}'
expect_fail "$DIR" P4 'issues: write' "synthetic: gh issue close under issues: read"

# P4 read: a synthetic default-token `gh pr view` needs the read scope of its noun.
DIR=$(fixture p4r)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - run: gh pr view 1 --json state
        env:
          GH_TOKEN: ${{ github.token }}'
expect_fail "$DIR" P4 'pull-requests: read' "synthetic: gh pr view under a job granting no pull-requests scope"

DIR=$(fixture p4a)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - run: gh run list --workflow=x.yml --limit 1
        env:
          GH_TOKEN: ${{ github.token }}'
expect_fail "$DIR" P4 'actions: read' "synthetic: gh run list under a job granting no actions scope"

echo "── synthetic edges: satisfaction and forms ─────────────────────────────"

DIR=$(fixture sp1)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: {}
    steps:
      - uses: actions/checkout@v4'
expect_fail "$DIR" P1 'probe' "synthetic: permissions: {} under a tokenless checkout"

# Exempts on the token value, not the key: `token: ${{ github.token }}` must still fire.
DIR=$(fixture sp1v)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: {}
    steps:
      - uses: actions/checkout@v4
        with:
          token: ${{ github.token }}'
expect_fail "$DIR" P1 'probe' "token: \${{ github.token }} is NOT an exemption"

DIR=$(fixture sat1)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      pull-requests: write
    steps:
      - run: gh pr view 1
        env:
          GH_TOKEN: ${{ github.token }}'
expect_pass "$DIR" "pull-requests: write satisfies a gh pr view (read) need"

DIR=$(fixture sat2)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      issues: read
    steps:
      - run: gh issue close 1
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}'
expect_fail "$DIR" P4 'issues: write' "issues: read does not satisfy gh issue close"

# The two string forms parse as the blanket grants they are.
DIR=$(fixture forms)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  reader:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: read-all
    steps:
      - uses: actions/checkout@v4
  writer:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: write-all
    steps:
      - uses: actions/github-script@v7
        with:
          script: |
            await github.rest.issues.addLabels({ labels: ["x"] });'
expect_pass "$DIR" "read-all admits a checkout; write-all admits an issues write"

echo "── the exemptions must NOT fire ────────────────────────────────────────"

DIR=$(fixture n1)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4'
expect_pass "$DIR" "a job with no explicit block anywhere is skipped"

DIR=$(fixture n2)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
permissions:
  contents: read
jobs:
  handoff:
    uses: ./.github/workflows/e2e.yml
    secrets: inherit'
expect_pass "$DIR" "a delegating job is skipped"

DIR=$(fixture n3)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: {}
    steps:
      - uses: actions/checkout@v4
        with:
          token: ${{ secrets.SOME_PAT }}'
expect_pass "$DIR" "a non-default token: exempts the checkout"

DIR=$(fixture n4)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: {}
    steps:
      - uses: actions/cache@v4
        with:
          path: node_modules
          key: k
      - uses: actions/upload-artifact@v4
        with:
          path: out'
expect_pass "$DIR" "permissions: {} with only cache/artifact steps is fine"

DIR=$(fixture n5)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - run: gh issue create --title x
        env:
          GH_TOKEN: ${{ secrets.MY_PAT }}'
expect_pass "$DIR" "gh under a PAT GH_TOKEN is exempt"

DIR=$(fixture n6)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - run: gh api -X DELETE repos/o/r/actions/caches/1
        env:
          GH_TOKEN: ${{ github.token }}'
expect_pass "$DIR" "gh api imposes no requirement"

# Prose is not evidence: comments and `gh` as a word in a run body must not fire.
DIR=$(fixture n7)
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: {}
    steps:
      - run: echo "gh exited 1 (see the log above)"'
expect_pass "$DIR" "comments and gh-as-a-word are not evidence"

echo "── a call that lives in a module ───────────────────────────────────────"

# The call is two hops from the step: the entry module only imports the one that dispatches.
MODULE_JOB='name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - name: hand off
        run: node mod/entry.mjs
        env:
          GITHUB_TOKEN: @TOKEN@'
DIR=$(fixture mod-default)
module "$DIR" mod/entry.mjs "import { send } from './send.mjs'; await send();"
module "$DIR" mod/send.mjs "export const send = (c) => c.rest.actions.createWorkflowDispatch({ workflow_id: 'x.yml' });"
synthetic "$DIR" "${MODULE_JOB/@TOKEN@/\$\{\{ github.token \}\}}"
expect_fail "$DIR" P2a 'mod/send.mjs' "synthetic: a module the step imports dispatches on the default token"

DIR=$(fixture mod-fallback)
module "$DIR" mod/entry.mjs "export const post = (c) => c.rest.issues.createComment({ body: 'x' });"
synthetic "$DIR" "${MODULE_JOB/@TOKEN@/\$\{\{ steps.app.outputs.token || github.token \}\}}"
expect_fail "$DIR" P2 'mod/entry.mjs' "synthetic: a module comments on a token that falls back to the default"

DIR=$(fixture mod-pat)
module "$DIR" mod/entry.mjs "export const post = (c) => c.rest.issues.createComment({ body: 'x' });"
synthetic "$DIR" "${MODULE_JOB/@TOKEN@/\$\{\{ secrets.SOME_PAT \}\}}"
expect_pass "$DIR" "a module run on a non-default token is exempt"

DIR=$(fixture mod-script)
module "$DIR" mod/run.mjs "export const run = (c) => c.rest.actions.listWorkflowRuns({});"
synthetic "$DIR" 'name: zz synthetic
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - uses: actions/github-script@v7
        with:
          script: |
            const { run } = await import(`${process.env.GITHUB_WORKSPACE}/mod/run.mjs`);
            await run(github);'
expect_fail "$DIR" P2b 'mod/run.mjs' "synthetic: a workspace module github-script imports reads Actions runs"

echo "── vacuity guard ───────────────────────────────────────────────────────"

# Exit 2 is the contract for cannot run, distinct from findings (1) and clean (0).
DIR=$(fixture vacuity)
rm -rf "$DIR/.github/workflows"
out=$(run_in "$DIR")
status=$?
if [ "$status" -eq 2 ]; then
  ok "a missing workflow directory is exit 2, not a pass and not a finding"
else
  no "a missing workflow directory is exit 2, not a pass and not a finding" "exit $status: $(printf '%s' "$out" | head -2 | tr '\n' ' ')"
fi

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
