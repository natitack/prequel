# The local gate

What the pre-commit and pre-push hooks run, the three knobs, and why the gate is bounded. This is the
page to read when **changing** the gate. [AGENTS.md § Git Hooks](../AGENTS.md#git-hooks) keeps only
what you need while **passing** it. CI is the authoritative gate: its required check,
`CI Status Check`, is described in [CI_CD.md](./CI_CD.md).

## What runs, in order

### pre-commit

Two stages, and no off-switch:

1. **lint-staged**: ESLint `--fix` and Prettier on the staged files. This is the only local ESLint
   run. A contended git index lock (usually an editor's `git status`) is retried before the hook
   gives up.
2. **Secret scan**: `gitleaks git --pre-commit --staged` over the staged changes, configured by
   `.gitleaks.toml`, where a made-up test value is allowlisted by its exact value with a reason.
   Where gitleaks is missing the hook warns and records the skip; the dev container installs it.

It runs no unit tests: CI runs every suite, and `pnpm --filter <workspace> test` runs one on demand.

### Local vs CI

| Check                                         | Local hook                        | CI (authoritative)              |
| --------------------------------------------- | --------------------------------- | ------------------------------- |
| ESLint                                        | **pre-commit only**, staged files | whole-repo `pnpm run lint`      |
| Unit tests and coverage thresholds            | not run                           | every suite, with coverage      |
| knip                                          | not run                           | whole-repo `pnpm run knip`      |
| bundle size                                   | not run                           | `check-bundle-size.sh`          |
| secret scan (gitleaks)                        | **pre-commit**, staged changes    | the pushed commits              |
| E2E                                           | not run                           | CI only                         |
| typecheck, prettier, syncpack, safety oracles | pre-push, scoped to the diff      | the same checks, over the whole |

Coverage thresholds live in each workspace's vitest config and are not copied anywhere. What each
oracle catches is [oracles.md](./oracles.md).

### The three knobs

- `PREPUSH_DEADLINE_S=<n>`: the whole-hook deadline, 240 seconds by default.
- `PREPUSH_OFF=1`: skips everything but still records a stats row, which is strictly better than
  `--no-verify`'s silence.
- `PREPUSH_IGNORE_LOAD=1`: runs Phase 2 on a saturated machine instead of deferring it.

Hold the line at three. Per-stage skip flags are how pushes end up running with the type checker
switched off.

### The rule that decides what is local

**A local check costs its runtime on every push, while a CI-only check costs one wasted CI
round-trip (about 750 s including the fix and re-push) only on the fraction of pushes where it
fires.** So a check belongs locally only when `local cost < 750 s × its catch rate`, with three
overrides: keep it regardless if the failure is irreversible and cheap to detect (public exposure,
cross-environment bleed, destructive SQL); drop it if its cost drives anyone to `--no-verify`,
because a bypassed hook runs no checks at all; and drop it if its failures are mostly infrastructure
flakes.

That is why E2E, whole-repo lint, knip and coverage run in CI only: they run once per push there,
not on every local gate.

### Where changed-file detection lives

Changed-file detection is [scripts/lib/changed.sh](../scripts/lib/changed.sh); the scoped lint
wrapper is [lint-changed.sh](../scripts/dev/lint-changed.sh). Which directories are workspaces is
answered in one place, [scripts/lib/workspace-roots.mjs](../scripts/lib/workspace-roots.mjs), which
`worktree-init.sh`, `check-doc-rot.mjs` and `mcp-server.mjs` all read. It refuses rather than
returning a short list, because a narrower answer drops workspaces from a gate silently. Do not add a
second parser of `pnpm-workspace.yaml`.

### The pre-push phases

- **Phase 0, context.** A bounded `git fetch` of `main` (falling back to the cached base), then one
  turbo-cached `build` of the packages that emit `dist/`. Workers resolve `@workers/*` through
  package `exports` to `./dist`, so typecheck needs them, and the oracles that import the product
  manifest share that one build.
- **Phase 1, safety oracles**, most gated on the diff, so a typical push pays well under a second
  for them. Each stage's policy is in its own `run_stage` line, derived and never hand-counted:
  `grep -oE '^ *(run_stage|launch) +[a-z0-9-]+ +[0-9]+ +(fail|defer|warn)' .husky/pre-push`. A few
  run on every push because no diff can describe what they check: `docs`, `doc-weight`, `tsconfig`
  and `hooks` (which reads live git state); `root-files` and `scripts-layout`, because a deletion
  strands a ledger entry and the diff excludes deletions; and `encoding` and `comments`, scoped to
  this branch's diff with `--changed`.
- **Phase 2, bounded correctness**, in parallel: `turbo run typecheck --affected` (skipped on a
  docs-only push or a saturated machine) and a changed-files `prettier --check`, plus, each only when
  its inputs changed, `syncpack`, `install-scripts` and `coverage-floors`.
- **Phase 3, summary and stats**, appended to the stats file ([below](#telemetry-pnpm-run-hooksreport)).

## Why each stage has the policy it has, and how caps are set

Every stage has a timeout with a declared policy. **`fail`**: a missed finding here is
irreversible, or nothing in CI could report it, so blocking the push is worth a false block.
**`defer`**: CI runs the same check unscoped as part of the required gate, so a timeout is recorded
and the push goes on. **`warn`**: advisory. The label governs the **timeout** only: a real non-zero
exit blocks the push under `defer` exactly as under `fail`.

The `fail` test is **public exposure, cross-environment bleed, destructive SQL, or mis-targeting a
deploy.** `gate-name` and `workflow-inputs` fail on a further ground: CI cannot report the failure,
because the thing that would report it is what broke. A required check that becomes unproducible
fails open, and an invalid reusable-workflow call produces a run that never happens. `fail` is about
consequence, not speed.

**Caps** are `max(30, roundUp10(3 × worst measured), current cap)` and only ratchet up: a passing
stage exits when it is done, so a generous cap costs nothing while a tight one costs a false block.
They are not load-scaled, because a pass/fail boundary that moves with live load is not
reproducible; a slow machine records a deferral instead. The global deadline exits 0 and reports
what it deferred, because a hook that runs for four minutes gets bypassed. `fail` stages are exempt
from the deadline: running out of budget is never a route to skipping a safety check.

## ESLint: why it is not in the push gate

pre-commit's lint-staged already lints every staged file, and CI's lint is part of the required
gate, so a third run is duplication that costs more than any other stage. The account, and the heap
ceiling: [eslint-configuration.md](./eslint-configuration.md#why-eslint-is-not-in-the-pre-push-gate).

## Telemetry: `pnpm run hooks:report`

Both hooks append rows through [scripts/lib/hook-stats.sh](../scripts/lib/hook-stats.sh) to one
stats file under `$XDG_CACHE_HOME`, shared by every worktree. A row is
`{ts, hook, hook_version, run_id, stage, duration_s, outcome}`, and each run ends with a `_total` row
carrying its context (load, cores, worktree, branch, changed files). Every exit writes a row; only
`--no-verify` leaves none.

`pnpm run hooks:report` reports p50, p90 and max, per-stage cost, a `cap` column and the deferral
rate, split by hook version so a rewrite is compared rather than averaged in.
`pnpm run hooks:report -- --hook pre-commit` reads the commit gate's rows. `--verdict` recomputes each
stage's budget as `750 s × its catch rate` and flags whatever is over it, which keeps the
local-vs-CI split a measured decision.

- **A cap-hit is not a catch.** A stage that runs out of clock records `fail_timeout`, counted in
  the `cap` column and not as a finding.
- **Deferrals above 20% for Phase 1 warn**: the gate has stopped gating.
- **Any `PREPUSH_OFF` use** makes the reported percentiles survivorship-biased.

**Contention.** Several worktrees can run gates at once, and there is no cross-worktree lock. The
hook scales turbo's concurrency to the idle cores of its own cpuset and defers Phase 2 above twice
the machine's cores. turbo's cache is already shared: a worktree's `.git` points at the main
repository, so every worktree writes the main checkout's `.turbo/cache`. Never set
`TURBO_CACHE_DIR`; it would break the sharing.
