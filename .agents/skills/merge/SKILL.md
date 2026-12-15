---
name: merge
description: >-
  Take a change all the way to merged: commit, push, open a PR, drive it to green, then merge
  and clean up. Confirms before merging and stops if the PR is not green or not mergeable.
  Trigger: "merge", "merge it", "merge this pr", "take it all the way", "commit push pr and merge",
  "land this".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep, AskUserQuestion
---

# Merge

Take a change from the working tree to a merged, cleaned-up PR. `ship` stops at an open, monitored
PR; `merge` keeps going: it drives the PR to green, confirms with the user, merges, and cleans up.

Merging is outward-facing and hard to reverse, and when the repository holds Cloudflare secrets a
merge to `main` deploys ([deployment-guide.md](../../../docs/deployment-guide.md)). So this skill
never merges without the user's go-ahead, never bypasses the ruleset, and never approves its own PR.

## 1. Ship the change

If the branch has an open PR, reuse it:

```bash
gh pr view --json number,url,state,headRefName
```

Otherwise run the `ship` skill (`commit`, `push`, `create-pr`), fixing and re-running until a PR is
open.

## 2. Drive to green

The one required check is **`CI Status Check`**, the aggregator job in `ci.yml`. Watch it with the
`create-pr` skill's monitoring:

```bash
gh pr checks <number>
gh run watch <run-id>
```

Fix failures in code and push the fix with `commit` and `push`. If a check keeps failing after a
couple of targeted fixes, stop and report it with its last error.

## 3. Get merge-ready

```bash
gh pr view <number> --json mergeable,mergeStateStatus,headRefOid,statusCheckRollup
```

- **`CONFLICTING`**: run `sync`, then re-check. This is the only state that requires a rebase.
- **`BEHIND`**: not a blocker; the ruleset does not require an up-to-date branch.
- **Open review threads, no approval**: not blockers. Address real comments with
  `address-pr-feedback` if there are any.
- **`BLOCKED` with CI green**: usually the required check has not been reported yet. Wait for it;
  never disable the ruleset to merge.

## 4. Confirm and merge

Unless the user already asked to merge in so many words ("merge it", "land this"), confirm with
AskUserQuestion first: name the PR number and title, and say whether a merge deploys.

Merge only when `CI Status Check` passed on the PR's current head, and name that head so a push
after your check cannot slip in:

```bash
HEAD_SHA=$(gh pr view <number> --json headRefOid -q .headRefOid)
gh pr merge <number> --squash --match-head-commit "$HEAD_SHA"
```

- Squash is the merge method; the **PR title becomes the commit subject**, so make it a clean
  Conventional Commit first.
- Never `--admin`, and never `--auto` on a PR that is not yours: auto-merge merges later, on a head
  nobody checked.
- A `--body` you pass is a commit message, and a closing keyword in it closes issues. Never write one
  next to an issue reference you mean to keep open.

## 5. Clean up

Delete the remote branch. `gh pr merge --delete-branch` tries to check out `main` locally, which a
linked worktree cannot do, so delete it explicitly:

```bash
git push origin --delete <feature-branch>
pnpm run worktree:remove <slug>     # marks this worktree finished; a sweep from outside removes it
```

`worktree:remove` cannot remove the tree you stand in; it checks no work would be lost and marks it
([multi-agent-workflow.md](../../../docs/multi-agent-workflow.md#finishing-a-worktree)). Skip it in
the main checkout.

Do not `git checkout main`, `git pull` or `git branch -d` here: the
[worktree contract](../../../AGENTS.md#multi-agent-worktree-contract) forbids it, and the agent guard
refuses the checkout. To see what landed: `git fetch origin main && git log --oneline -3 origin/main`.

### Close out the issue

```bash
gh pr view <number> --json closingIssuesReferences --jq '.closingIssuesReferences[].number'
```

- Prints the issue numbers: `Closes #N` closed them. Nothing to do.
- Prints nothing, and the PR finished an issue: `gh issue close <N> --comment "Fixed by #<pr>."`
- The PR advanced an issue without finishing it: leave it open and comment with what changed and
  what is left.

Then run the issue's own `## Verify` command against `main` and say what it printed.

## 6. After the merge

When the deploy workflow is configured, the merge starts `deploy.yml` on `main`. Report the merge
commit and, if a deploy started, its run:

```bash
gh run list --workflow=deploy.yml --branch main --limit 3
```

It is not a required check, so read its result rather than assuming it.

Sibling skills: [.agents/README.md](../../README.md#skills).
