---
name: ship
description: >-
  Commit, push, and open a PR in one pass by chaining the commit, push, and create-pr skills;
  stops on the first failure. Opens and monitors the PR but does not merge it.
  Trigger: "ship", "ship it", "commit push and pr", "commit and open a pr", "ship this".
allowed-tools: Bash, Read, Glob, Grep
---

# Ship

Carry a change from the working tree to an open PR by running three sibling skills in order, each
succeeding before the next begins:

1. `commit`: stage the intended files and create a Conventional Commit.
2. `push`: push the branch and clear the bounded pre-push gate.
3. `create-pr`: open the PR and monitor its CI.

Ship ends once the PR is open and monitored. It does not merge, approve or clean up; the `merge`
skill takes a change the rest of the way.

## Stop conditions

If a stage fails, stop. Report which skill failed and why (the failing stage or check and its last
error), and hand control back.

- `commit` fails: nothing was pushed. Fix the hook failure and re-run.
- `push` fails: the commit exists locally only. Fix the gate failure and re-run.
- `create-pr` fails: the branch is pushed with no PR. Fix the problem and re-run `create-pr`.

Sibling skills: [.agents/README.md](../../README.md#skills).
