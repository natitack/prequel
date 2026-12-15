---
name: assay
description: >-
  Test-health sweep on a target (workspace, path, or the whole repo): measure
  coverage, run expand-tests then refactor-tests, and report the before/after.
  Trigger: "assay", "test health", "test health pass", "coverage sweep",
  "expand and refactor tests", "improve the test suite", "test maintenance pass".
allowed-tools: Bash, Read, Glob, Grep
---

# Assay

A test-health sweep that chains `expand-tests` (add coverage for undertested behavior) and then `refactor-tests` (consolidate, de-flake, clean up) on a target, measuring coverage before and after. It writes no artifacts and **does not commit**: test changes are high-leverage and are reviewed before they land.

---

## What It Does

1. Resolve a target and measure a **baseline** coverage snapshot.
2. Run the `expand-tests` skill on the target.
3. Run the `refactor-tests` skill on the target.
4. Re-measure coverage and report the before/after delta.

Stop and report if either sub-skill fails; each writes only vitest test files, so the working tree stays reviewable.

---

## 1. Resolve Target & Baseline

Take a target: a workspace name, a path, or the whole repo (default). Resolve it the same way the sub-skills do (a file path → its `workers/{name}/` or `packages/{name}/`; a bare name → the pnpm filter; empty → sweep each package/worker that defines `test:coverage`). If a bare name is ambiguous, ask which target before proceeding.

Measure the baseline by running each `test:*:coverage` the target defines and recording the percentages:

```bash
pnpm --filter {target} run test:coverage 2>&1 | tail -5
```

(Whole-repo: run `pnpm run test:coverage`, or iterate per workspace to keep the loop tight.) Note the starting statements, branches and functions.

---

## 2. Expand → Refactor

Run the two sibling skills in order, on the same target:

1. **`expand-tests`** — analyze the coverage gaps and add behavior-focused tests for the highest-risk undertested features.
2. **`refactor-tests`** — consolidate slow suites, fix any flaky tests surfaced, and clean up anti-patterns, verifying every coverage floor holds.

Each is a normal skill invocation; assay just sequences them and carries the target through.

---

## 3. Report

Re-measure coverage and present a single before/after summary:

```
## Assay Summary — {target}

### Coverage
| Metric | Baseline | Final | Delta |
|--------|----------|-------|-------|
| Statements | X% | Y% | +Z% |
| Branches | X% | Y% | +Z% |
| Functions | X% | Y% | +Z% |

### Work Done
- expand-tests: {N} tests added across {M} features
- refactor-tests: {A} files consolidated, {B} flakes fixed, {C} anti-patterns cleaned

### Next step
Review the changes (`git diff --stat`), then use `commit` / `ship` to land them.
```

Assay does not commit or push — hand off to `commit`, `push`, or `ship`.

Sibling skills: [.agents/README.md](../../README.md#skills).
