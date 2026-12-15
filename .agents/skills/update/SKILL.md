---
name: update
description: >-
  Comprehensive repository maintenance: updates dependencies, removes dead code, fixes
  lint/format issues, validates types and tests, audits documentation, and identifies
  improvement opportunities. Produces a detailed summary.
  Trigger: "update", "update the repo", "maintenance", "update dependencies",
  "clean up the repo", "repo health check", "update everything".
allowed-tools: Bash, Read, Edit, Glob, Grep
---

# Update

Repository maintenance, in phases, gating on validation between each. Never proceed past a failing
gate, and never commit: end with a summary and let the user decide.

Dependabot does the routine dependency work on its own: it opens grouped minor and patch PRs after a
seven-day cooldown and auto-merges them once CI passes, and `minimumReleaseAge` in
`pnpm-workspace.yaml` refuses to install a release younger than a week. The policy and its reasons are
in [versions.md](../../../docs/versions.md). This skill covers what Dependabot does not: a bump it
could not land, consistency across workspaces, dead code, docs, and the list of majors.

## Phase 0: Baseline

1. `git status`: if dirty, warn and ask whether to proceed (the update would mix with that work).
2. `pnpm run typecheck` and `pnpm test`, in parallel.
3. Report any failure that predates the update and ask whether to continue.
4. Record the baseline (test results, type-error count) for Phase 7.

## Phase 1: Open dependency PRs

```bash
gh pr list --author 'app/dependabot' --json number,title,statusCheckRollup,createdAt
```

A Dependabot PR still open after its CI ran is one auto-merge could not land: a red check, or a
major, which is never grouped or auto-merged. For each red one, read the failure
(`gh run view <id> --log-failed`) and report what breaks. A major goes to Phase 8's list and the
`major-update` skill. Do not merge them from here.

## Phase 2: Consistency

1. `pnpm run syncpack:check`. Each pinned group in `.syncpackrc.json` carries its reason in `label`;
   read it before moving a pinned version.
2. Mismatches: `pnpm exec syncpack fix`, then `pnpm install`.
3. **Gate**: `pnpm run typecheck`. On new errors, fix or revert with `git checkout -- . && pnpm install`.

## Phase 3: Toolchain drift (report only)

- **pnpm**: `pnpm -v` against `packageManager` in the root `package.json`, and `pnpm view pnpm version`
  for the latest. Never rewrite `packageManager` to match one machine.
- **Node**: `node -v` against `.nvmrc` and `engines.node`. Moving the Node major also moves the
  `@types/node` pin in `.syncpackrc.json`.
- **Harness pins**: the Claude Code and OpenCode versions the devcontainer installs
  ([versions.md](../../../docs/versions.md)).

Report drift; changing a pin is the user's decision.

## Phase 4: In-range updates Dependabot has not landed

```bash
pnpm outdated --recursive
```

For a minor or patch Dependabot has not proposed yet, leave it to Dependabot unless the user wants it
now; `minimumReleaseAge` refuses a release younger than a week either way. Never bump a major here:
collect it for Phase 8 with its package, current and target versions and the workspaces depending on
it. Run `pnpm audit` and record advisories without auto-fixing them (a fix can need a major).

## Phase 5: Dead code

1. `pnpm run knip`, and capture the output.
2. `pnpm exec knip --fix` for the auto-fixable findings.
3. `knip --fix` removes `export` keywords but leaves barrel re-exports and now-unused declarations.
   Run `pnpm run typecheck`, remove stale re-exports, delete declarations and files that became
   unused.
4. Check knip removed nothing that is needed (a tool only a hook or config invokes); re-add it with
   its range if so.
5. **Gate**: `pnpm run typecheck && pnpm test`. On failure, revert the removal that caused it.

## Phase 6: Quality and docs

1. `pnpm run lint:fix`, `pnpm run format`. **Gate**: `pnpm run typecheck`.
2. Try removing each `@ts-expect-error` / `@ts-ignore`; keep a removal only if typecheck passes.
3. Report, without fixing: stale TODOs, deprecated Cloudflare, Hono, React or Node APIs, Hono routers
   not on `createOpenApiRouter`, and undertested code (for `expand-tests`, `refactor-tests` or
   `assay`).
4. `pnpm run doc-weight:check -- --report` and `pnpm run comments:check -- --report`: an area with
   notices gets `tidy-docs` or `tidy-comments` in its own PR. Then `pnpm run docs:check`, and check
   that `docs/README.md` indexes every file in `docs/`.
5. Fix factual errors in workspace READMEs (routes, ports, commands); do not rewrite their style.

## Phase 7: Final validation

`pnpm run test:all`, compared against Phase 0. Fix any regression: the repo ends at least as healthy
as it started.

## Phase 8: Summary

```
## Update Summary

### Dependencies
- Dependabot PRs stuck: [number — what fails, or "none"]
- Syncpack mismatches fixed: [count]
- Security advisories: [list or "none"]

### Code health
- Unused exports, dependencies, files removed: [lists]
- Lint issues auto-fixed: [count]
- Type suppressions removed: [count]

### Toolchain
- pnpm: {installed} (pin: {packageManager}, latest: {latest})
- Node: {installed} (pin: {.nvmrc}) — {match | drift}
- Harness pins: {current | newer available}

### Documentation
- Docs fixed: [files]
- Areas needing tidy-docs / tidy-comments: [list]

### Validation
- Typecheck, tests, lint: pass/fail (baseline: …)

### Recommended major update order
| # | Group | Packages | Current -> Target | Risk | Notes |
|---|-------|----------|-------------------|------|-------|

Group related packages (one scope, one syncpack `sameRange` group, peer dependencies), foundation
first (typescript, then zod, then hono), low risk before high. `major-update <package>` starts one.

### Needs a decision
- [anything not resolved automatically]
```

Sibling skills: [.agents/README.md](../../README.md#skills).
