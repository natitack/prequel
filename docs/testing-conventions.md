# Testing Conventions

The TDD loop, where a test belongs, how suites are configured, and the coverage floors.

---

## TDD workflow

1. **Red**: write a failing test that states the behaviour, and watch it fail for the reason you
   meant.
2. **Green**: write the least code that passes it.
3. **Refactor**: clean up with the suite green.

Never write a test afterwards that mirrors the implementation. A refactor that changes no behaviour
needs no new test when existing proof already runs every line it touches.

## Where a test belongs

Each behaviour has one primary proof, at the highest layer that is still fast and deterministic:

| Behaviour                   | Primary proof                                                  |
| --------------------------- | -------------------------------------------------------------- |
| A worker route              | `SELF.fetch` or `app.request()` under the Workers pool         |
| A CLI in `scripts`          | `spawnSync(process.execPath, [cli, ...args])`, run to its exit |
| An SPA screen               | Testing Library, with the [shared helpers](#shared-helpers)    |
| An SPA journey              | A Gherkin scenario ([E2E](#e2e-tests-playwright))              |
| Pure or combinatorial logic | Unit or property tests of the exported function                |

A lower-layer test earns its place by naming a wrong behaviour the higher layer cannot reach
cheaply, such as an error branch no request provokes. Every error path has its own case, and an auth
flow is proven refusing a missing, forged or expired credential as well as accepting a good one.
`workers/notes-worker/test/notes.test.ts` is the worked example: each route through `SELF.fetch`,
including a request for another user's note.

## Drift detectors

A drift detector tests how code is written rather than what it does: it fails on a harmless
restructure and passes when the behaviour breaks. It asserts a call count or call order on one of
our own modules; `vi.mock`s a first-party module (a relative path, or an alias such as `@/…` or
`@workers/…`); reads a private field or the shape of source text; or pins error wording that no
caller, doc or user-facing message promises.

Not drift detectors: calls on a component's callback prop, which are its contract; calls on an
injected stand-in for the outside world (`fetch`, `gh`, wrangler), which are effects; a structural
assertion protecting a rule in a workspace README's **Invariants and gotchas**; and a consistency
check between two committed files.

Write none. Delete one with no replacement when `pnpm --filter <workspace> run test:coverage` still
meets every threshold, or rewrite it at the layer above, in its own commit naming each test.

---

## Running tests

```bash
pnpm test                                  # every workspace's suite, React included; no E2E
pnpm run test:all                          # tests + lint + typecheck
pnpm --filter <workspace> run test         # one workspace
pnpm --filter <workspace> run test:watch   # the same, in watch mode
pnpm --filter <workspace> run test:coverage
```

Run worker suites one at a time: the Cloudflare Workers pool races when several start together. No
git hook runs tests; CI runs every suite, so run each workspace you change yourself.

## Coverage requirements

Each vitest config holds its workspace's thresholds, `config/coverage-floors.json` ledgers them, and
`pnpm run coverage-floors:check` keeps the two in step. A floor may rise but never fall: raise it in
the change that lifts coverage. CI enforces every threshold, and `ci-test-split:check` proves every
suite is claimed by a CI job.

`scripts` also measures the Node children a test spawns, through
`scripts/lib/vitest-child-coverage.mjs`, so a CLI there is proven by running it. Node passes
`NODE_V8_COVERAGE` to every child. Unmeasured even there: a file no test imports or spawns, a child
whose env sets `NODE_V8_COVERAGE` itself, and a child still running when its test file ends. Every
other workspace measures only the test process.

---

## Worker suites

Workers run their suites under `@cloudflare/vitest-plugin`, which boots the worker in workerd with
miniflare's D1, KV and service bindings. Miniflare can take seconds to start on the first request,
so every worker config shares one baseline:

```typescript
plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.toml' }, miniflare: { /* … */ } })],
test: {
  maxWorkers: 1,       // sequential: every test file shares one D1 store
  testTimeout: 15000,  // margin for the cold start
  hookTimeout: 15000,
}
```

- **Migrations run in the suite.** A worker with a database applies its `migrations/*.sql` in
  `test/setup.ts`, loaded with `import.meta.glob(..., { query: '?raw' })`, so tests run against the
  schema a deploy applies and a new migration needs no registration.
- **Downstream workers are fakes.** The gateway's config binds `NOTES_WORKER` to a fake in
  `test/fakes/`; an SPA host's config binds `API_GATEWAY` and `ASSETS` to inline handlers.
- **Signed requests.** A backend refuses a call without a gateway token, so tests build one with
  `createGatewayTestRequest` and `TEST_GATEWAY_SECRET` from `@workers/shared`.
- **No vitest config sets `retry`**: a test that fails once fails the run, so a flake shows as red
  and gets fixed rather than passing on a second try.

---

## React test environment

React suites run under happy-dom: `packages/react-ui/vitest.config.ts` sets it directly, and each SPA
worker's `vitest.config.react.ts` inherits it from `defineReactVitestConfig`
(`@workers/client-config/vitest`), with `./test/setup-react.ts` as its setup file. A pure-utility
test opts into node per file, with the docblock as the file's first line:

```typescript
// @vitest-environment node
```

`packages/react-ui/test/oklch.test.ts` and `packages/react-ui/test/cn.test.ts` are examples. A test
that calls `fetch('/api/...')` with a relative URL cannot run under node, whose fetch rejects it;
keep it under happy-dom.

### Shared helpers

A helper a UI suite needs belongs in the shared kit, at the lowest layer that can import it:

- **`@workers/react-ui/test-setup`**: the DOM mocks, `installMatchMedia`, `installPortalRoot`,
  `routeFetch` and `jsonResponse`. A new global DOM mock goes in `installDomMocks` in
  `packages/react-ui/src/test-setup.ts`, so every UI suite gets it.
- **`@workers/client-runtime/test-kit`**: the auth and session mocks, and
  `renderWithProviders`/`renderHookWithProviders`
  ([the client-runtime README](../packages/client-runtime/README.md#the-test-kit)).

`packages/react-ui/test/setup.ts` loads Testing Library and the DOM mocks only when `window` exists,
so it degrades cleanly under node.

### happy-dom differs from jsdom

- happy-dom drops `px` on zero values in inline styles and omits some shorthands.
- `getComputedStyle` resolves `var(...)` to the computed value; assert on
  `element.getAttribute('style')` for the literal declaration.
- Base UI's pointer handling is slower under happy-dom with coverage on; a slow interaction test
  passes an explicit timeout as the third argument to `it(...)`.
- Do not mix environments in one run: a per-file `// @vitest-environment jsdom` in a happy-dom suite
  fails to start its worker. Rewrite the assertion for happy-dom instead.

---

## E2E tests (Playwright)

An SPA worker's Playwright suite is Gherkin: scenarios in `e2e/features/*.feature`, their steps as
decorated methods on `@Fixture` page objects in `e2e/steps/`, and `bddgen` (playwright-bdd)
generating the specs Playwright runs into a gitignored `e2e/.features-gen/`. A suite is a
`playwright.config.ts` built with `defineSuiteConfig` from
[`@workers/spa-e2e`](../packages/spa-e2e/README.md) and a `test:e2e` script; CI's route-mocked E2E
job then runs it with no workflow edit.

A scenario reads as behaviour, what a reader does and sees, never a selector. Mocks go in a
`Background:` `Given`, a loop over inputs is a `Scenario Outline`, and a scenario that does not apply
to a viewport is a tag the project's `grep` reads (`@responsive`, `@narrow`, `@wide`, `@touch`,
`@csp-report-only`), never a skip. `pnpm run e2e-bdd:check` holds every suite to this
([its rules](./oracles.md#bdd-end-to-end)); writing or debugging a scenario is the
`playwright-e2e-tests` skill.

The notes app ships the kit's route-mocked screenshot harness, which captures every surface at each
viewport and theme with no backend:

```bash
pnpm exec playwright install --with-deps chromium   # first time only
pnpm --filter notes-app-worker run screenshots
```

---

## Characterization tests

Before changing code whose behaviour is not pinned, write tests that pin what it does now, so a
change you did not intend shows as red. Name them for what they preserve
(`describe('Characterization: notes listing', …)`, `it('preserves: … ')`), use exact expected values
(`toBe`, `toEqual`, never `toBeTruthy`), and test through the public API. When one fails during the
change: if the change was intended, rewrite the test to assert the new behaviour and say why in the
commit; if not, the change introduced a regression. They stay afterwards as regression guards.

---

## Checklist

- [ ] The test is written first and watched failing
- [ ] Each new behaviour arrives with its primary proof, and each error path with its own case
- [ ] `pnpm --filter <workspace> test` after each change; `pnpm run test:all` before committing
- [ ] No [drift detector](#drift-detectors), no skipped test, no test added "later"
- [ ] The stack still runs: `pnpm run dev`

## See also

- [CI_CD.md](./CI_CD.md): which job runs which suite
- [troubleshooting.md](./troubleshooting.md#tests): flaky or failing suites
