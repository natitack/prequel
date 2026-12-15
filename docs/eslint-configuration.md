# ESLint configuration

The rationale behind `eslint.config.js`, which warnings are acceptable where, and why
`pnpm run lint` runs the way it does. No workspace defines a `lint` script: linting is root-only, one
flat config over the whole tree.

## Overview

**One shared `projectService`** for the whole repository, declared once in `eslint.config.js` and
scoped to every workspace glob that holds TypeScript: `packages/*`, `workers/*` and `lab/*`.
Per-workspace blocks carry only `files`, `ignores` and `rules`; the parser configuration is not
repeated in them, and setting `projectService` on a second block would be silently discarded.

The service opens a project on demand, so what a lint costs scales with how many workspaces one
process reaches into, and barely with how many files. That is why `pnpm run lint` runs one ESLint
process per workspace ([below](#the-heap-ceiling-and-why-lint-runs-one-workspace-per-process)).

### Why the scope is the workspace globs, not `**/*`

The project service resolves a file by walking up to the nearest `tsconfig.json` that claims it, and
throws if nothing does. The repository root `tsconfig.json` deliberately claims nothing, so an
unclaimed file is a hard parse error rather than a silent downgrade to the wrong type graph. Files
`eslint.config.js` ignores, such as Playwright configs, are claimed by no workspace config, so
widening the scope to `**/*` would pull them in and they would throw.

That scope is **contained in** the `SCOPES` of `scripts/oracles/check-tsconfig-claims.mjs`, which
proves file by file that every tracked source in its scope is claimed by its own workspace's
`tsconfig.json`, exactly the precondition the ancestor walk needs. Widening the lint scope beyond the
oracle's re-opens the throw ([tsconfig claims](./oracles.md#tsconfig-claims)).

### Why some packages have two tsconfigs

A package that emits (`build: tsc`) carries a `tsconfig.build.json` as well:

| file                  | owns                                          | used by                                                   |
| --------------------- | --------------------------------------------- | --------------------------------------------------------- |
| `tsconfig.build.json` | the emit contract, `src/**` only              | `pnpm run build` (`-p` explicitly)                        |
| `tsconfig.json`       | the lint and editor set: src, test and config | `pnpm run typecheck`, tsserver, ESLint, the ancestor walk |

The split exists because `tsconfig.json` is what an ancestor walk finds. Test files are not in an
emit config, so with one file they would be checked against whatever config the walk reached next.
Widening the emit config instead would put `test/**` under `rootDir` and emit `dist/test/**`.

### Two TypeScripts

Every workspace depends on two: `tsc` is TypeScript 7 (`@typescript/native`), which typechecks and
builds, and `typescript` is `@typescript/typescript6`, the 6.0 API that typescript-eslint still
needs. [versions.md](./versions.md) covers the pins.

## Warning categories

### Test files

**Location**: `**/*.test.ts`, `**/test/**/*.ts`, `**/e2e/**/*.ts`

Relaxed: `no-console`, `@typescript-eslint/no-explicit-any`,
`@typescript-eslint/no-non-null-assertion` and `@typescript-eslint/require-await` are off. Debugging
output and flexible test helpers are worth more in a test than the strictness.

### Scripts

**Location**: `scripts/**/*.mjs`

All console methods are allowed: a script's output is its interface. Scripts have no tsconfig
project, so only the untyped rules apply. The boundary runs one way: shipped code in `workers/` or
`packages/` never imports from `scripts/`; what both need moves into a package.

### Production code

**Location**: `workers/**`, `packages/**`, excluding tests

- `no-console: warn`. Use the structured logger; `console.info`, `console.warn` and `console.error`
  are allowed for special cases, `console.log` is not.
- `@typescript-eslint/no-explicit-any: warn`. Define the type, or use `unknown` and narrow it.
- The promise rules (`await-thenable`, `no-floating-promises`, `no-misused-promises`,
  `require-await`) at `error` in every backend workspace: a floating promise in a Worker is work the
  runtime may cancel when the response returns.
- React hook rules: dependencies complete, context values memoized.
- `complexity` over 20 and `max-depth` over 4 warn ([soft gates](./oracles.md#complexity-metrics)).

## Logging

Workers and packages log through `createLogger` from `@workers/shared`:

```typescript
import { createLogger } from '@workers/shared';

const logger = createLogger({ serviceName: 'notes-worker' });

logger.info('note-created', 'A note was created', { noteId });
logger.error('note-write-failed', 'D1 rejected the write', { error: err.message });
```

The event name is a stable key to search logs by; the description is for a person; the context
object carries ids, never secrets or note bodies.

## React patterns the rules enforce

A context value is memoized, or every consumer re-renders on every render:

```typescript
const value = useMemo(() => ({ state, setState }), [state, setState]);
return <Context.Provider value={value}>{children}</Context.Provider>;
```

A hook dependency is stable. `response?.items ?? []` is a new array on every render, so memoize it
before a `useCallback` or `useEffect` depends on it.

## When `any` is acceptable

In a generic test helper, at a third-party boundary with no types, and in a documented workaround
whose comment says why (an `eslint-disable` directive carries its reason on the same line,
[code-comments.md](./code-comments.md)).

## Why ESLint is not in the pre-push gate

It would be a third run of a check: lint-staged already lints every staged file at commit time, and
CI's lint is part of the required gate. And it is the expensive one: the cost is typescript-eslint
building TypeScript Programs, not rule execution, so linting a few files across two workspaces
locally costs more than it seems, and capping it fails too, because a killed run writes no cache.
`pnpm run lint:changed` runs it on demand over the files a branch changed.

### The heap ceiling, and why lint runs one workspace per process

`pnpm run lint` is `scripts/dev/lint-workspaces.mjs`: one ESLint process per workspace, in sequence,
and one for the files outside every workspace (the units are `scripts/lib/lint-units.mjs`). A unit's
memory is its own workspace's Program and what that imports, returned when the process exits, so the
run peaks at its largest unit, where one process over the whole repository would hold every Program
at once. Every run prints each unit's wall time and peak memory as `lint-unit` lines.

- `pnpm run lint -- --workspace <dir>` lints one unit; `--fix` and `--no-cache` pass through. A file
  argument is refused: `pnpm exec eslint <file>` lints files.
- Every unit shares one cache, `node_modules/.cache/eslint/`, with lint-staged and
  `pnpm run lint:changed`. Each unit writes it as it exits, so a run cut short keeps what it
  finished.
- The ceiling, `NODE_OPTIONS=--max-old-space-size=8192`, lives in the `lint` script itself, not in a
  workflow, so the command every doc names is the command CI runs, and it does not die locally with
  "Ineffective mark-compacts near heap limit".
- A unit that dies on a signal or exit 134 is reported by name as out of memory, never as a lint
  finding. It means one workspace's Program outgrew the ceiling: look at what that workspace imports
  before raising it.

## Changing the rules

Add a rule when it catches real bugs, scope it to the code it applies to (tests and production
differ), and give any accepted warning its reason here. A coding standard that the rule encodes
belongs in [AGENTS.md](../AGENTS.md) too.
