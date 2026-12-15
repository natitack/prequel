---
name: expand-tests
description: >-
  Use coverage gaps as clues to undertested behavior, then design meaningful,
  behavior-focused vitest tests — not line-chasing tests.
  Trigger: "expand tests", "improve coverage", "analyze coverage", "test gaps",
  "undertested", "increase coverage", "coverage analysis", "add coverage".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

# Expand Tests

Use coverage as **clues to undertested features**, not as commands to satisfy. Missed coverage means a feature's test design is weak — not that a specific line needs a test. This skill covers **vitest unit/integration** tests. For end-to-end/browser tests, use the `playwright-e2e-tests` skill instead.

---

## 1. Resolve Target

Accept an argument (worker name, package name, or file path). If none is given, detect from recent changes:

```bash
git diff --name-only origin/main...HEAD | head -20
```

Resolve dynamically — never hardcode worker names:

1. **From a file path**: extract `workers/{name}/` or `packages/{name}/` from the path.
2. **From a name**: use it directly as the pnpm filter.
3. **Verify it exists**: the directory has a `package.json` with a `test:coverage` script.

```bash
# Discover all testable packages
pnpm -r --filter './workers/*' --filter './packages/*' exec -- \
  sh -c 'if grep -q "test:coverage" package.json 2>/dev/null; then echo "$(basename $(pwd))"; fi'
```

A target may define **several** coverage suites — run each `test:*:coverage` its own `package.json` declares:

- `test:coverage` — every worker/package (`vitest run --coverage`). Output: `./coverage/coverage-final.json`.
- `test:react:coverage` — each SPA (React config). Output: `./coverage-react/coverage-final.json`.

```bash
pnpm --filter {name} run test:coverage
```

---

## 2. Run Coverage & Extract Gaps

Run the coverage command(s), then extract uncovered functions and branches from the Istanbul-format JSON:

```bash
node -e "
const cov = require('./coverage/coverage-final.json');
for (const [file, data] of Object.entries(cov)) {
  const fns = Object.entries(data.f)
    .filter(([,n]) => n === 0)
    .map(([id]) => ({ name: data.fnMap[id].name || '(anonymous)', line: data.fnMap[id].loc.start.line }));
  const branches = Object.entries(data.b)
    .filter(([,counts]) => counts.some(c => c === 0))
    .map(([id]) => ({ line: data.branchMap[id].loc.start.line, type: data.branchMap[id].type }));
  if (fns.length || branches.length) {
    const short = file.replace(process.cwd() + '/', '');
    console.log(short);
    fns.forEach(f => console.log('  fn:', f.name, 'line', f.line));
    branches.forEach(b => console.log('  branch:', b.type, 'line', b.line));
  }
}
"
```

Run this from the worker/package directory (where `coverage/` lives; use `coverage-react/` for the React suite). Record the baseline coverage percentages from the `test:coverage` console output. In `scripts`, a CLI absent from the report is one no test imports or spawns: spawning it is a valid proof.

> **Note:** `coverage-final.json` is Istanbul-shaped even under `provider: 'v8'` — Vitest normalizes it before the `json` reporter runs — so the same keys work everywhere; do **not** "fix" the script.

---

## 3. Map Gaps to Features

The critical step. For each file with uncovered code:

1. **Read the source** around the uncovered lines.
2. **Identify the feature** — what does a user or caller experience? Name it as a behavior: "media upload stores files at timestamped paths", not "generateMediaPath is uncovered".
3. **Group related gaps** — multiple uncovered branches in one handler are one undertested feature, not separate items.
4. **Ask**: what test-design mistake caused this gap? A missing edge case? An entire untested flow? An error path never exercised?

Do NOT write tests until you can describe each gap as a feature/behavior.

---

## 4. Classify by Risk

Prioritize effort:

| Risk       | What                                                                                                               | Action                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| **HIGH**   | Auth checks, permission guards, data mutation (INSERT/UPDATE/DELETE), external API calls, token validation, crypto | Design thorough feature-level tests      |
| **MEDIUM** | Business logic, query building, input validation, error handling, data transformation                              | Scan for obvious omissions worth testing |
| **LOW**    | Logging, debug endpoints, health checks, response formatting, tracing                                              | Note but skip unless trivially addressed |

Work high-risk gaps first. Spend most time there.

---

## 5. Design & Write Tests

### Core Principles

- **Highest fast layer first**: prove the behavior where a caller meets it (`app.request()`, a spawned CLI, a rendered screen); a lower-layer test names the wrong behavior it guards. See [where a test belongs](../../../docs/testing-conventions.md#where-a-test-belongs) and [drift detectors](../../../docs/testing-conventions.md#drift-detectors).
- **Assertion specificity**: use exact `toBe`/`toEqual` for critical checks, `toMatchObject` for partial structure. Avoid `toBeTruthy`/`toBeFalsy` — assert the specific expected value. Aim for **≥2 meaningful assertions per `it()`** (the CI assertion-density soft gate flags files under **1.5 `expect(` per `it(`** — note it does **not** scan `.test.tsx`, so component tests aren't covered by that gate).
- **Single responsibility**: each `it()` validates one behavior. If a test name contains "and", split it.
- **Factory reuse**: reuse existing helpers (`seedPage()`, `createSignedRequest()`) before creating new ones; extract duplicated inline data to factories.
- **Progressive `describe` blocks**: organize by feature area, not by source file.
- A characterization file is named `characterization-phase-{N}-{area}.test.ts` (`docs/testing-conventions.md`).

### Anti-patterns to Reject

```
// BAD: test named after the uncovered function
it('should call generateMediaPath', () => { ... })

// GOOD: test named after the behavior
it('stores uploaded media at a timestamped path under YYYY/MM/DD/', () => { ... })
```

- Never name test files after coverage gaps (no `uncovered-functions.test.ts` / `*-coverage.test.ts`).
- Never duplicate test data inline across tests — extract to factory functions.
- Never write a test whose description starts with "should call".

### Process

For each undertested feature (high-risk first):

1. Read existing tests for that feature — understand what IS covered.
2. Think about what a caller expects that isn't tested.
3. Consider **faults of omission**: behaviors the code SHOULD handle but doesn't (coverage can't detect missing code, but nearby gaps hint at missing scenarios).
4. Write tests exercising the feature through its public API; follow the patterns already in the target's `test/` directory.
5. Add tests to existing feature test files when the feature is already partially tested there.

---

## 6. Verify & Report

Re-run coverage. Present a structured summary:

```
## Test Expansion Summary

### Target: {worker/package name}

### Features Tested
| Feature | Risk | Tests Added | Coverage Impact |
|---------|------|-------------|-----------------|
| {behavior description} | HIGH | 3 | +2.1% stmts |

### Coverage Delta
| Metric | Before | After | Delta |
|--------|--------|-------|-------|
| Statements | X% | Y% | +Z% |
| Branches | X% | Y% | +Z% |
| Functions | X% | Y% | +Z% |

### Remaining Gaps (noted, not acted on)
- {low-risk items or gaps needing design decisions}
```

Do not auto-commit — hand off to `commit` (or `ship`) once the additions are reviewed. To also consolidate/de-flake the suite in the same pass, use `refactor-tests` (or `assay` to do both).

Sibling skills: [.agents/README.md](../../README.md#skills).
