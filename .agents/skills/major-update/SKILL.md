---
name: major-update
description: >-
  Safely perform major-version dependency updates. Given a package name, migrates that single
  dependency; with no argument, discovers all available major updates, researches breaking
  changes, and presents a prioritized migration plan. Integrates with the update skill's summary.
  Trigger: "major update", "major-update zod", "upgrade zod to v4", "major bump vitest",
  "major version update", "update zod major".
allowed-tools: Bash, Read, Edit, Glob, Grep, WebFetch, WebSearch
---

# Major Update

Safely perform major-version dependency updates. Given a package name, migrate that single dependency end-to-end (research → blast radius → incremental migration → validation). With no argument, run Discovery Mode: scan the monorepo for every available major update, research breaking changes, and present a prioritized migration plan. Pairs with the `update` skill, whose "Recommended major update order" summary can seed the discovery candidate list.

Anti-trigger: this is for major (breaking) bumps only — for routine patch/minor maintenance use the `update` skill.

Dependabot opens a PR for a major too, but never groups or auto-merges it. When one is open, migrate on that PR's branch, or close it once this skill's branch lands. A release younger than `minimumReleaseAge` (a week) will not install; wait it out rather than lowering the setting ([versions.md](../../../docs/versions.md)).

---

## Rollback

At any phase, if the update cannot be completed safely:

1. `git checkout -- . && pnpm install` to revert all changes
2. If on a dedicated branch: `git switch <previous-branch> && git branch -D major-update/<package>-v<major>`
3. Report which specific breaking change or incompatibility blocked the update
4. Suggest workarounds if any (e.g., "update @hono/zod-openapi first, then retry zod")

---

## Phase 0: Setup

### If a package name IS provided

1. Run `pnpm outdated --recursive | grep <package>` to confirm a major version bump is available. If already at latest major, report that and stop.
2. Warn on a dirty `git status` and ask before going on.
3. Baseline: `pnpm run typecheck` and `pnpm test` in parallel. Report any pre-existing failure and
   ask whether to continue; note the test count and type-error count for Phase 5.
4. Create a dedicated branch: `git switch -c major-update/<package>-v<target-major>`.

### If no package name provided — Discovery Mode

Scan the monorepo for all available major updates, research and prioritize them, then present a plan.

#### Check for prior context

If this conversation already contains a "Recommended major update order" table (from a recent `update` run), use that directly — skip to "Present and select" below.

#### Fresh discovery

1. Run `pnpm outdated --recursive` and parse for major version bumps (where Latest major > Current major, including 0.x -> 1.x).
   - Leave `@types/node` out: it follows `.nvmrc`, and `.syncpackrc.json` pins it to that major. It moves when the Node the repo runs does.
2. Group related packages into logical update units:
   - Packages sharing an npm scope that are part of the same tool (e.g., `vitest` + `@vitest/*`)
   - Packages in the same `.syncpackrc.json` `sameRange` versionGroup
   - Packages linked by peer dependency requirements in the target version
3. For each group (up to 3 groups researched in parallel):
   - WebSearch for `"<package> v<target-major> migration guide"`, or use the `lookup-docs` skill to find the documentation source
   - Summarize breaking changes in 2-4 bullets (API changes, behavioral changes, codemods available, ecosystem blockers)
4. For each group, assess blast radius:
   - Count workspaces listing the package as a direct dependency
   - Count affected files: `grep -rl "from ['\"]<package>" --include="*.ts" --include="*.tsx" workers/ packages/`
   - Classify: Low (1-2 workspaces, <10 files), Medium (3-4 workspaces, 10-30 files), High (5+ workspaces or 30+ files)
5. Assign overall risk per group: highest of (blast radius, breaking change severity, dependency depth). If ecosystem blockers exist, mark as Blocked.
6. Order groups: foundation deps first (typescript > zod > hono), then low-risk before high-risk within the same tier, blocked items last.

#### Present and select

Present as:

```
## Major Update Discovery

Found N major updates available, organized into M update groups.

### Recommended Update Order

| # | Group | Packages | Current -> Target | Workspaces | Files | Risk | Notes |
|---|-------|----------|-------------------|------------|-------|------|-------|
| 1 | ... | ... | ... | ... | ... | ... | ... |

### Blocked / Deferred
| Group | Reason |
|-------|--------|
| ... | ... |
```

Then ask the user which group(s) to proceed with:

- A group by number or name (e.g., "1" or "globals")
- "all" to execute sequentially in recommended order
- "all low-risk" for only Low-risk groups

For the selected group, run the standard setup steps above (git status, baseline, branch) and continue through Phases 1-6. If "all" selected, prompt the user between each group.

---

## Phase 1: Research Breaking Changes

This phase is read-only. Do not modify any files.

1. Identify current version and target version from `pnpm outdated` output.
2. Fetch the official migration guide or changelog. Use the `lookup-docs` skill to find the right documentation source for this package. If no registry entry exists, `WebSearch` for `"<package> v<major> migration guide"`.
3. Summarize breaking changes as a structured list:
   - API renames or removals
   - Changed behavior or defaults
   - New peer dependency requirements
   - Minimum Node/TypeScript version changes
   - Import path changes
4. Present the summary to the user. Ask for confirmation before proceeding.

---

## Phase 2: Blast Radius Analysis

Assess impact within this specific codebase. Do not modify any files.

1. Find all direct imports: `grep -r "from ['\"]<package>" --include="*.ts" --include="*.tsx"` (excluding node_modules).
2. Find re-exports that expose the package's API (e.g., `@workers/shared` re-exports `z` from zod via `@hono/zod-openapi`).
3. Count affected files per workspace package.
4. Check which `package.json` files list the package as a direct dependency vs. transitive.
5. Present a blast radius table:

```
## Blast Radius: <package> <current> -> <target>

| Workspace       | Direct dep? | Import count | Files affected |
| --------------- | ----------- | ------------ | -------------- |
| @workers/shared | yes         | 12           | 8              |
| notes-worker    | yes         | 5            | 4              |
| ...             | ...         | ...          | ...            |

Breaking changes that apply to this codebase:
- [list only the breaking changes that match code patterns found above]
```

---

## Phase 3: Dependency Graph Resolution

Identify co-dependencies that must update together.

1. Check peer dependency requirements of the target version: `npm view <package>@<target> peerDependencies`.
2. Check reverse peer deps — which installed packages have a peer dep on `<package>`: `pnpm why <package> --recursive`.
3. For each co-dependency, check if the currently installed version satisfies the new peer dep range. If not, add it to the update set.
4. Check `.syncpackrc.json`:
   - Is the package in a `sameRange` version group? If so, all workspaces must update simultaneously.
   - Is the package in a `semverGroups` entry (e.g., vitest uses tilde range)? Respect the configured range.
5. Present the full update set:

```
## Update Set

Primary: <package> <current> -> <target>
Co-dependencies (must update together):
- <dep> <current> -> <target> (reason: peer dep / syncpack sameRange)

Syncpack constraints:
- <package>: <range type> required
```

6. **Gate**: If a co-dependency also requires a major version bump with its own breaking changes, warn the user. Suggest an update order and ask for confirmation.

---

## Phase 4: Incremental Migration

Update and fix breakage one workspace at a time.

### Determine update order

1. Discover affected workspaces by grepping `package.json` files for the dependency.
2. Order: shared packages first (they re-export to workers), then workers sorted by fewest imports of the package (smallest blast radius first, largest last).

### For each workspace in order

1. Update the package version in the workspace's `package.json` (and co-dependencies from Phase 3). **Important**: For pre-1.0 packages (e.g., `^0.39.0`), `pnpm update` won't cross minor versions — you must edit the version specifier in `package.json` directly (e.g., `^0.39.0` → `^0.82.0`), then run `pnpm install`.
2. Run `pnpm install --no-frozen-lockfile`.
3. Run `pnpm exec syncpack fix` to resolve any mismatches.
4. Run `pnpm --filter <workspace> run typecheck`.
5. If type errors:
   - Apply migration patterns identified in Phase 1.
   - Fix errors one file at a time, referring to the breaking changes list.
   - Re-run typecheck after each batch of fixes.
6. Run `pnpm --filter <workspace> run test`.
7. If test failures:
   - Analyze failures against the breaking changes list.
   - Fix test expectations and test utilities.
   - Re-run tests.
8. **Gate**: typecheck and tests both pass for this workspace.
9. If the gate still fails after a few fix-check cycles with no progress, report the specific blockers and ask the user whether to continue or abort.

### After all workspaces

10. Run `pnpm run syncpack:check` — all version mismatches must be resolved.
11. **Gate**: `pnpm run typecheck` && `pnpm test` (full monorepo).

---

## Phase 5: Full Validation

1. `pnpm run test:all` (lint + tests + typecheck), against the Phase 0 baseline: fix any
   regression, so the repo ends at least as healthy as it started.
2. Run `pnpm run knip` — verify no new unused exports or dependencies were introduced (knip is a hard gate in CI, so treat any new finding as blocking).
3. **Gate**: All checks pass with zero regressions from baseline.

---

## Phase 6: Summary

Present a structured summary:

```
## Major Update Summary: <package> <old> -> <new>

### Packages Updated
- <package>: <old> -> <new>
- <co-dep>: <old> -> <new> (if any)

### Migration Changes
- Files modified: [count]
- API patterns migrated: [list key changes]
- Import path changes: [list or "none"]
- Test files updated: [count]

### Validation
- Typecheck: pass/fail
- Tests: X passed, Y failed (baseline: A passed, B failed)
- Lint: pass/fail
- Syncpack: consistent

### Rollback
To revert this update:
  git checkout -- . && pnpm install
Or if already committed:
  git revert <commit-sha>
```

Leave the commit to the user: present the summary, and they can run the `commit` skill.

Sibling skills: [.agents/README.md](../../README.md#skills).
