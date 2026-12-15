---
name: sync
description: >-
  Rebase the current feature branch onto the latest origin/main, resolve conflicts, and
  update the remote with --force-with-lease.
  Trigger: "sync", "sync with main", "rebase onto main", "update my branch", "rebase on main",
  "catch up with main", "my branch is behind".
allowed-tools: Bash, Read, Edit, Glob, Grep
---

# Sync

Bring the current feature branch up to date by rebasing onto `origin/main` (never merge `main` in),
resolve conflicts, and update the remote with `--force-with-lease`.

Sync when there is a conflict, when you need something that just landed on `main`, or when a stale
base produces confusing CI results. Being behind is not a merge blocker: the ruleset in
[`.github/rulesets/main.json`](../../../.github/rulesets/main.json) does not require an up-to-date
branch.

## Guard

```bash
git branch --show-current    # must not be main
git status --porcelain       # must be empty
```

- **Refuse on `main`.** Never rebase or force-push `main`.
- **Confirm a feature branch** (`feature/ | fix/ | refactor/ | docs/ | test/ | chore/`). On anything
  else, ask before rewriting history.
- **Require a clean tree.** Commit the work first with `commit`. If you must set it aside, use a
  tagged stash (`git stash push -u -m "<unique-tag>"`) and restore that entry by its sha: the stash
  stack is shared with every worktree.

## Fetch and rebase

```bash
git fetch origin main
git rebase origin/main
```

If the branch had not diverged, there is nothing to push.

## Resolve conflicts

```bash
git status                   # the "both modified" files
# resolve each file's <<<<<<< / ======= / >>>>>>> markers
git add <file>               # never git add -A / .
git rebase --continue
```

- **Resolve to intent, not just to compile.** Keep both sides' behavior where it belongs.
- **Stop on ambiguity.** When you cannot tell which side is right, ask the user.
- **`git rebase --abort`** restores the branch exactly as it was.

## Update the remote

```bash
git push --force-with-lease
```

`--force-with-lease` refuses the push if the remote moved in a way you have not fetched. Never plain
`--force` (the agent guard refuses it), and never force-push `main` or a shared branch.

The next ordinary `push` runs the full pre-push gate.

Sibling skills: [.agents/README.md](../../README.md#skills).
