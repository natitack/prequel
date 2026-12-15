# Git Workflow Guide

Branches, commits, pull requests and issues. Working beside other agents is
[multi-agent-workflow.md](./multi-agent-workflow.md).

---

## Git hooks

Commits run lint-staged and a secret scan; pushes run a bounded gate. CI's `CI Status Check` is the
authoritative gate ([CI_CD.md](./CI_CD.md#required-check)). What each hook runs, and why, is
[pre-push-gate.md](./pre-push-gate.md). This section is what to do when one stops you. Never
`--no-verify`: if the gate fails, it found something, and the agent guard refuses the flag.

| Failure                        | Cause                                | Fix                                                        |
| ------------------------------ | ------------------------------------ | ---------------------------------------------------------- |
| **lint-staged fails** (commit) | ESLint or Prettier on staged files   | Fix what it lists; `pnpm run lint:fix` auto-fixes the rest |
| **secret scan fails** (commit) | gitleaks found a credential          | Remove it from the staged change                           |
| **typecheck fails** (push)     | TypeScript errors in affected code   | Fix the errors shown; verify with `pnpm run typecheck`     |
| **format fails** (push)        | A changed file is not Prettier-clean | `pnpm run format`                                          |
| **an oracle fails** (push)     | The stage names its check            | Read its output; [oracles.md](./oracles.md) explains each  |
| **migrations fails** (push)    | Invalid migration file name          | Rename to `NNNN_description.sql`                           |
| **hooks fails** (push)         | Hook resolution is misrouted         | Run `pnpm run worktree:init` to pin this worktree          |

No hook runs the unit suites, coverage or whole-repo ESLint: CI does. Run your workspace's suite
yourself with `pnpm --filter <workspace> test`.

A gate that passed with the wrong stage list, one that does not match the `.husky/pre-push` of the
branch you pushed, ran another checkout's hook: `pnpm run hooks:check` says so, and
[multi-agent-workflow.md](./multi-agent-workflow.md#which-hook-actually-runs) explains it.

---

## Feature branch workflow

```bash
# 1. Branch from the latest main without checking main out
git fetch origin main
git switch -c feature/description-of-change origin/main

# 2. Change, then test the workspaces you touched: no hook runs tests
pnpm --filter <workspace> test

# 3. Stage specific files, never -A or .
git add <files>
git commit -m "feat(scope): add the thing"

# 4. Push through the bounded pre-push gate
git push -u origin feature/description-of-change

# 5. Open the pull request
gh pr create --title "feat(scope): add the thing" --body-file <file>
```

| Prefix      | Use for                        |
| ----------- | ------------------------------ |
| `feature/`  | New features or enhancements   |
| `fix/`      | Bug fixes                      |
| `refactor/` | Refactoring                    |
| `docs/`     | Documentation                  |
| `test/`     | Test additions or improvements |
| `chore/`    | Maintenance                    |

---

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/):

```
type(scope): short description

Why the change is shaped as it is (optional).

Co-Authored-By: <the assistant, when one helped>
```

| Type       | For              |
| ---------- | ---------------- |
| `feat`     | New feature      |
| `fix`      | Bug fix          |
| `refactor` | Refactoring      |
| `docs`     | Documentation    |
| `test`     | Tests            |
| `chore`    | Maintenance      |
| `ci`       | CI configuration |

- The first line stays under 72 characters, in the imperative mood.
- The scope is the workspace or area (`shared`, `notes-worker`, `gateway`, `scripts`).
- An AI-assisted change carries its harness's attribution footer, naming the model that ran.
- Nothing enforces the convention: there is no `commit-msg` hook.

---

## Pull requests

A push that succeeded already passed the bounded local subset. Whole-repo ESLint, unit tests,
coverage, knip, bundle size and E2E are CI's; `pnpm run test:all` runs tests, lint and typecheck
locally if you want them first. Before opening the PR, rebase (`git fetch origin main && git rebase
origin/main`) and read your own diff (`git diff origin/main...`).

```markdown
## Summary

What changed and why.

Closes #N

## Changes

- What changed, as bullets

## Test plan

- [ ] How a reviewer checks it
```

Pull requests merge by squash, once `CI Status Check` passes. A squash keeps only the PR body, so
the issue reference goes there, not only in a commit message. The merge to `main` deploys when the
repository has deploy secrets ([deployment-guide.md](./deployment-guide.md)). `gh pr list --author
@me` and `gh pr view <N> --json state,statusCheckRollup` say where yours stand.

---

## Issue lifecycle

**GitHub issues are the tracker.** `gh issue list` answers what is in flight. A tracking file in the
tree cannot do this job: concurrent worktrees would all edit it, a finished item stays until someone
deletes it, and nothing checks it. An issue closes itself when the PR that fixes it merges.

### When to open one

Open an issue the moment work is approved but will not land in the PR in front of you:

- a defect you found and are not fixing now;
- a deferral, including one waiting on a trigger, saying what the trigger is;
- anything blocked on a person or an external service;
- multi-PR work, before the first PR.

Work that lands in the PR you are writing needs no issue. Do not open issues for work nobody intends
to do.

### Body shape

Five sections, in this order. The `Verify` block is the load-bearing one: a command whose output
adjudicates the current state, so the next reader confirms rather than trusts.

````markdown
## Problem

What is wrong, in a paragraph, and what it costs. Not what to do about it.

## Evidence

Command output and `file.ts:42` references. A date on every measured number.

## Verify

```bash
<a command that prints the number describing the current state>
# fixed when 0
```

## Acceptance criteria

- [ ] Something a change to the tree makes true, and a test can check

## Notes

The paths it will touch, links, sequencing, what was deliberately left out.
````

- **The Verify block states a predicate**: `# fixed when 0`, `# fixed when 1`, `# fixed when >= 1`.
  A command that prints a number with no predicate cannot tell anyone when the issue is done.
- **Date every measured number.** Numbers drift, and an undated one cannot be spotted as stale.
- **Every acceptance criterion is something a diff can satisfy.** "A maintainer decides" is not one.
- **Exactly one kind label**, from the table below.

The issue template, [work-item.md](../.github/ISSUE_TEMPLATE/work-item.md), carries this shape.

### Labels

Scope goes in the title prefix, matching the commit scope (`react-ui: …`, `notes-worker: …`), so
there are no area labels to keep in sync.

| Label         | Use                                                           |
| ------------- | ------------------------------------------------------------- |
| `bug`         | Something is wrong                                            |
| `enhancement` | Something should exist and does not                           |
| `tech-debt`   | No gate is red, but it costs something                        |
| `question`    | A decision or a measurement is needed before any code changes |
| `blocked`     | Needs a person, an external change, or another issue          |
| `wontfix`     | Decided against: close it with the reason                     |

### Referencing from a PR

| In the PR body | Effect                                          |
| -------------- | ----------------------------------------------- |
| `Closes #N`    | GitHub closes the issue when the PR merges      |
| `Refs #N`      | Links without closing; use it for multi-PR work |

For multi-PR work, put `Refs #N` on each PR and `Closes #N` on the last one.

**Never write a closing keyword beside an issue reference, even in a sentence that denies the
link.** GitHub matches `<keyword> #<n>` anywhere in a PR body or commit message and ignores
negation, so "this does not close #N" closes it. Reword (`does not resolve issue N`), invert
(`#N stays open`), or escape the `#` with a backslash. Once GitHub has registered the link, editing
the text does not undo it: unlink it in the PR's Development panel before merging.

### Keeping it current

Update an issue during the work, not only at the end: comment with new evidence, a re-measured
number or a rejected approach; edit the body when the scope changes, so its top is always the
current state; close it as `wontfix`, with the reason, when the work turns out to be unnecessary.

---

## See also

- [CI_CD.md](./CI_CD.md): the jobs a pull request runs
- [deployment-guide.md](./deployment-guide.md): what a merge to `main` deploys
- [multi-agent-workflow.md](./multi-agent-workflow.md#finishing-a-worktree): finishing a worktree after a merge
