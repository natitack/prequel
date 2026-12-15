---
name: push
description: >-
  Push the current branch and monitor the bounded pre-push gate, fixing failures and
  retrying a couple of times before stopping to report.
  Trigger: "push", "push this", "push to remote", "push my branch", "git push", "push it up".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

# Push

Push the current branch and monitor the bounded pre-push gate (240s ceiling). ESLint over the whole
repo, unit tests, coverage, knip, bundle size and E2E are not in this gate: CI runs them. Do not add
them back here. Which checks run locally, and why, is [pre-push-gate.md](../../../docs/pre-push-gate.md).

There must be a commit ahead of `origin/main`. If `git log origin/main..HEAD` is empty, make one with
the `commit` skill first.

## Before pushing

If the changed workspaces' tests have not run this session, run them:
`pnpm --filter <workspace> test`, or `pnpm test`. Do not run `test:coverage` locally for the gate's
sake; CI enforces the coverage floors.

## Push

Push in the background so the gate does not hold your turn:

```bash
git push -u origin <branch>
```

The hook streams to a log (`ls -t /tmp/pre-push-*.log | head -1`), so the full run stays readable
when terminal output is truncated.

## The gate

The hook builds the packages typecheck depends on, runs the oracles each changed file can affect
(gated on the diff, so a push touching none of their inputs skips them), then
`turbo run typecheck --affected` and a changed-files `prettier --check`. Each stage has a timeout
policy: `fail` blocks on a timeout, `defer` hands the check to CI. A finding blocks under either.

Success reads `PRE-PUSH PASSED`, possibly followed by `N CHECK(S) DEFERRED TO CI`, which is still a
pass.

A green push is not green CI. When you changed dependencies, run `pnpm run knip`; when you changed a
lot of TypeScript, `pnpm run lint`.

## Monitor

Check the log once mid-run, then wait for the background completion notification:

```bash
LOG=$(ls -t /tmp/pre-push-*.log 2>/dev/null | head -1) && tail -80 "$LOG"
```

## On failure: fix and retry

Read the last lines of the log, find the failing stage, and fix the cause yourself. A stage named
after an oracle prints what is wrong and how to fix it; its section in
[oracles.md](../../../docs/oracles.md) says why it exists. The common ones:

| Failing stage    | Fix                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------- |
| build            | A package failed to compile; fix it first, since typecheck means nothing without it |
| typecheck        | Fix the errors, verify with `pnpm run typecheck`                                    |
| format           | `pnpm run format`                                                                   |
| syncpack         | `pnpm exec syncpack fix && pnpm install`                                            |
| topology         | `pnpm run gen:topology`                                                             |
| product-wiring   | Wire the piece its numbered finding names                                           |
| a generated file | Run the `gen:*` script the finding names                                            |

Stage the specific files (`git add <files>`), commit the fix, and push again. After a couple of
retries, stop and report the failing stage, the last error line and the log path.

## Never skip hooks

No `--no-verify`, and no `SKIP_*` variables: a check nobody runs protects nothing, and the agent
guard refuses `--no-verify`. `PREPUSH_OFF=1` exists for a person who must bypass; it still records a
stats row, so the bypass is visible.

## After pushing

Run the [commit skill's skill review](../commit/SKILL.md#after-committing-skill-review), unless a
commit this session already did. Then `create-pr`, or `ship` for the whole chain.

Sibling skills: [.agents/README.md](../../README.md#skills).
