---
name: create-pr
description: >-
  Create a pull request, then monitor its CI checks, fixing issues as they arise.
  Trigger: "create a pr", "open a pr", "make a pull request", "create pr", "open pull request",
  "pr this", "submit a pr".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

# Create PR

Open a pull request for the current branch, then watch its CI until it is green, fixing failures as
they surface. A pull request deploys nothing: `deploy.yml` runs on a push to `main`, after the merge,
and only when the repository holds Cloudflare secrets ([deployment-guide.md](../../../docs/deployment-guide.md)).

The branch must be pushed and ahead of `main`. If `git log --oneline origin/main..HEAD` is empty
there is nothing to open; if the branch is not on the remote, run `push` first.

## 1. Create the pull request

Review what the branch adds:

```bash
git log --oneline origin/main..HEAD
git diff origin/main...HEAD --stat
```

**Find the issue it belongs to.** GitHub issues are the tracker
([git-workflow-guide.md](../../../docs/git-workflow-guide.md#issue-lifecycle)):

```bash
gh issue list --limit 30
```

- Finishes the issue: `Closes #N` in the body. GitHub closes it on merge.
- Advances it without finishing: `Refs #N`.
- No issue applies: neither. Do not invent one.

The link goes in the **PR body**: the repo squash-merges, and a `Closes` line in a commit message
does not reliably close.

**Never put a closing keyword next to an issue reference in prose that denies the link.** GitHub
matches `<keyword> #<n>` anywhere in the body and ignores negation. Reword, invert ("#N stays
open"), or escape the `#`.

Title: imperative, under 70 characters, in the branch's commit style. Body:

```bash
gh pr create --title "type(scope): the pr title" --body "$(cat <<'EOF'
## Summary
- <1-3 bullets: what this change does and why>

Closes #N

## Changes
- <key change>

## Test Plan
- [ ] `pnpm run test:all` passes locally
- [ ] `CI Status Check` is green
EOF
)"
```

End the body with the attribution line the harness supplies, if any.

**If the work turned up something you are not fixing here, open an issue now**, in the
`## Problem` / `## Evidence` / `## Verify` / `## Acceptance criteria` / `## Notes` shape with one kind
label. A deferral recorded only in a PR description is tracked nowhere.

Report the PR URL.

## 2. Monitor CI

```bash
gh pr checks <pr-number>
```

The one required check is **`CI Status Check`**, the aggregator job in `ci.yml` that fans in every
other job: static analysis and the oracles, typecheck, lint, tests with coverage floors, and the
route-mocked browser suites ([CI_CD.md](../../../docs/CI_CD.md)). Coverage floors are enforced here,
not in the pre-push gate.

Read a failing job with `gh run view <run-id> --log-failed`, fix it, commit and push. For a coverage
failure, the `expand-tests` skill adds behavior-focused tests. For a browser-suite failure, the
`playwright-e2e-tests` and `playwright-runtime-debug` skills.

Keep going until the PR is green. If the same check keeps failing after a couple of targeted fixes,
stop and report the check, its last error and the run URL.

## Merge readiness

`CI Status Check` is the only required condition
([`.github/rulesets/main.json`](../../../.github/rulesets/main.json)). What is not a blocker:

- **Behind `main`.** The ruleset does not require an up-to-date branch. Rebase with `sync` only when
  `mergeable` is `CONFLICTING`, or when you want the newer `main`.
- **Open conversations.** Thread resolution is not required; still address real comments with
  `address-pr-feedback`.
- **Approval.** No approving review is required: GitHub forbids approving your own PR, so requiring
  one on a single-maintainer repository would block every merge. An empty `reviewDecision` is normal.

Direct pushes to `main` are refused; everything merges through a PR.

This skill stops at an open, monitored PR. The `merge` skill takes it through the merge.

Sibling skills: [.agents/README.md](../../README.md#skills).
