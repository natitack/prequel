---
name: refactor-tests
description: >-
  Improve existing vitest suites while every coverage floor holds — consolidate
  files for speed, fix flaky tests, clean up anti-patterns, and delete or
  rewrite drift detectors.
  Trigger: "refactor tests", "consolidate tests", "test performance",
  "tests too slow", "test reliability", "flaky vitest", "test cleanup",
  "test quality", "test maintenance", "drift detectors".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

# Refactor Tests

Improve existing **vitest** suites while every coverage floor holds. Focus on performance, reliability, structural quality, and drift detectors, which it deletes or rewrites. (For end-to-end tests, use `playwright-e2e-tests`; to _add_ new behavior coverage, use `expand-tests`.)

---

## 0. Detect Mode

Assess what the user wants:

- **Performance mode** (default for "slow", "consolidate", "too many files"): jump to Consolidation.
- **Reliability mode** ("flaky", "intermittent", "sometimes fails"): jump to Flaky Test Diagnosis.
- **Quality mode** ("cleanup", "refactor", "maintenance", "anti-patterns", "drift detectors"): jump to Anti-pattern Cleanup.

If unclear, ask which mode. Multiple modes can run in sequence.

---

## 1. Resolve Target

Accept an argument (worker name, package name, or file path). If none is given, detect from recent changes:

```bash
git diff --name-only origin/main...HEAD | head -20
```

Resolve dynamically — never hardcode worker names: from a file path extract `workers/{name}/` or `packages/{name}/`; from a name use it directly as the pnpm filter; verify the directory has a `package.json` with a `test:coverage` script.

---

## 2. Measure Baseline

```bash
pnpm --filter {name} run test:coverage 2>&1 | tail -5
```

Record: total duration, number of test files, number of tests, coverage percentages. Then **read the target's actual vitest config**:

```bash
grep -nE 'retry|maxWorkers|singleWorker|testTimeout|hookTimeout|durableObjectsPersist|pool' workers/{name}/vitest.config*.ts packages/{name}/vitest.config*.ts 2>/dev/null
```

React suites (`vitest.config.react.ts`, via `packages/client-config/vitest.js`) use `happy-dom`, `pool = CI ? 'forks' : 'vmThreads'` (a load-bearing WSL2 accommodation — do not "simplify" it).

---

## Consolidation (Performance Mode)

`@cloudflare/vitest-plugin` incurs heavy per-file startup overhead (~4-5s per file). Consolidating test files is the highest-leverage speedup.

### Identify the Mocking Pattern (before merging)

Workers mock outbound fetches differently; mixing patterns breaks tests:

```bash
grep -rn 'fetchMock' test/**/*.test.ts             # cloudflare:test fetchMock (needs miniflare outbound config)
grep -rn 'vi.stubGlobal.*fetch' test/**/*.test.ts  # vi.stubGlobal('fetch', ...) + vi.unstubAllGlobals()
```

**Critical:** `fetchMock` from `cloudflare:test` is only available when the vitest config enables outbound fetch mocking. Files using `vi.stubGlobal('fetch', …)` with `vi.unstubAllGlobals()` in `afterEach` break if merged code assumes `fetchMock`. Always preserve the original mocking pattern.

### Analyze & Design Merge Groups

```bash
for f in test/**/*.test.ts; do echo "=== $f ==="; wc -l "$f"; grep -c '^\s*it(' "$f"; done
```

Group files by shared characteristics — minimize file count while keeping tests logically organized:

| Group                    | Criteria                                    | Example                         |
| ------------------------ | ------------------------------------------- | ------------------------------- |
| **Public routes**        | No auth, simple request/response            | health, debug, OpenAPI docs     |
| **Authenticated routes** | Share `createTestSession`/`cleanupTestData` | admin, data, preferences        |
| **Characterization**     | Middleware behavior verification            | CORS, rate-limiting, debug-auth |

**Rules:**

- Never create net-new files — only merge existing ones.
- Keep files with unique setup (`vi.setConfig`, `beforeEach` DB cleanup) separate.
- Preserve `describe()` structure from the originals for readability.
- Add `{ timeout: 30000 }` to the first `it()` in each consolidated file (cold-start margin).
- Deduplicate exact-duplicate tests across files before merging.

### Implement & Verify

1. Create consolidated files with clear section headers naming the source.
2. Delete the merged source files.
3. Re-run `test:coverage`: verify same test count (minus dedupes), every floor holds, reduced duration.

```
## Test Consolidation Summary — {target}
| Metric | Before | After | Delta |
|--------|--------|-------|-------|
| Test files | X | Y | -Z |
| Tests | X | Y | -Z (dupes removed) |
| Duration | Xs | Ys | -Zs (N% faster) |
| Coverage | X% | Y% | every floor holds |
```

---

## Flaky Test Diagnosis (Reliability Mode)

### Identify Flaky Tests

Run the suite 3× and record inconsistent results:

```bash
for i in 1 2 3; do echo "=== Run $i ==="; pnpm --filter {name} run test 2>&1 | grep -E '(FAIL|PASS|✓|×)' | sort; done
```

### Common Flakiness Sources (check in order)

1. **Missing cleanup**: tests depend on prior state. Reset DB and mocks in `beforeEach` (`vi.clearAllMocks()`, `vi.clearAllTimers()`) and `afterEach` (`vi.restoreAllMocks()`).
2. **Shared mutable state**: a `vi.spyOn` from test A leaks into test B — the hooks above stop it.
3. **D1 / DO race conditions**: concurrent writes to the same table. Confirm `maxWorkers: 1`, and use unique DO IDs per test (`env.MY_DO.newUniqueId()`).
4. **Timing dependencies**: `setTimeout`/`setInterval` without `vi.useFakeTimers()`.
5. **Non-unique test data**: same IDs/slugs across tests — use `crypto.randomUUID()` or unique prefixes.

### Fix Pattern

For each flaky test: isolate it (run alone, then with neighbors) → add proper cleanup → ensure unique test data → confirm stability (run 5× clean). Never add `retry` to hide one: no config sets it.

---

## Anti-pattern Cleanup (Quality Mode)

### Scan

```bash
ls test/*coverage*.test.ts test/*uncovered*.test.ts 2>/dev/null   # files named after coverage gaps
grep -n 'toBeTruthy\|toBeFalsy' test/**/*.test.ts                 # weak assertions
grep -rn 'function seed\|function create\|const mock' test/**/*.test.ts | sed 's/:.*//' | sort | uniq -d  # duplicated setup
grep -n '^it(' test/**/*.test.ts                                  # orphaned top-level it()
grep -nE 'toHaveBeenCalled(Times)?|toHaveBeenNthCalledWith|mock\.calls|readFileSync\([^)]*src' test/**/*.test.ts  # drift detectors?
grep -nE "vi\.(mock|doMock)\(['\"](\.|@/|@workers/)" test/**/*.test.ts
```

### Fix

- **Rename coverage-named files**: merge their tests into the relevant feature test file, then delete.
- **Replace weak assertions**: `toBeTruthy()` → the specific expected value (`toBe(true)`, `toBeDefined()`, or the actual value).
- **Extract duplicated setup**: move repeated helpers into `test/helpers.ts` / `test/factories.ts` within the target's test directory — keep them co-located, **not** in the shared package.
- **Add describe blocks**: wrap orphaned `it()` calls in feature-organized `describe()` blocks.
- **Drift detectors**: judge each hit against [the definition](../../../docs/testing-conventions.md#drift-detectors); callback props, outside-world stand-ins, README invariants and cross-file checks stay. Rewrite the rest a layer up, or delete it when every threshold holds; one commit per workspace, naming each test and its kind.

```
## Test Quality Summary — {target}
| Category | Count | Details |
|----------|-------|---------|
| Files renamed | N | coverage-named → feature-named |
| Weak assertions fixed | N | toBeTruthy → specific values |
| Helpers extracted | N | to test/helpers.ts |
| Describe blocks added | N | orphaned it() wrapped |
| Drift detectors | N | deleted, or rewritten a layer up |
```

---

Verify every threshold still holds after any refactor (`test:coverage`), then hand off to `commit` (or `ship`) — do not auto-commit. To _add_ new coverage in the same pass, use `expand-tests` (or `assay` for both).

Sibling skills: [.agents/README.md](../../README.md#skills).
