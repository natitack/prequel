---
name: playwright-e2e-tests
description: >-
  Write, run, and debug the Playwright E2E suites, which are Gherkin: .feature
  files run through playwright-bdd, with steps on decorator page objects over
  the SPAs' route-mocked fixtures.
  Trigger: "run e2e tests", "write an e2e test", "fix this e2e test",
  "playwright test", "e2e test for", "add a test for", "test is failing",
  "flaky test", "run the test suite", "end-to-end test", "write a spec for",
  "write a scenario", "feature file", "gherkin", "step definition".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

# Playwright E2E Tests

Every browser suite is **Gherkin**: scenarios live in `.feature` files, `bddgen` (playwright-bdd)
turns them into specs, and Playwright runs those. There is no hand-written `*.spec.ts`;
`pnpm run e2e-bdd:check` refuses one, with the rest of the rules below.

Suites are **route-mocked**: auth and app data are faked at the browser boundary, so a suite needs
only the app's own server, which Playwright starts. The shared kit is `@workers/spa-e2e`
([packages/spa-e2e/README.md](../../../packages/spa-e2e/README.md)). A suite in a worker is a
`test:e2e` script plus a `playwright.config.ts`; CI finds every workspace with both and runs it, with
no workflow edit ([CI_CD.md](../../../docs/CI_CD.md)). `notes-app-worker` ships the kit's screenshot
harness (`e2e/screenshot.mjs`) and no Gherkin suite yet: the first one starts from the layout below.

## Adding a suite to an SPA

1. `package.json`: `"test:e2e": "bddgen && playwright test"`, with `@workers/spa-e2e` already a
   devDependency.
2. `playwright.config.ts`: `defineSuiteConfig({ baseURL, webServer, projects })` from the kit. It wires
   `e2e/features` and `e2e/steps` into `defineBddConfig` and fails generation on a step nothing
   defines.
3. `e2e/fixtures.mjs`: the app's route mocks, shared with `screenshot.mjs`.
4. One `.feature` and one page object, then grow from there.

## Running

From the worker's directory; `bddgen` must run after any `.feature` or step change.

```bash
npx bddgen && npx playwright test                     # what the suite's test:e2e script runs
npx bddgen && npx playwright test --grep "Notes list" # by scenario name
npx bddgen && npx playwright test --grep @responsive  # by tag
npx bddgen && npx playwright test --list              # what each project runs
npx bddgen export --unused-steps                      # step definitions no feature uses
```

Flags after `--` on the `pnpm` script do not reach Playwright; run `npx` in the worker's directory to
pass them.

## Layout

```
e2e/
├── features/<area>.feature     # Scenarios: what a reader does and sees
├── steps/fixtures.ts           # `test` = the kit's, extended with each page object as a fixture
├── steps/<surface>.page.ts     # `@Fixture` page objects; their methods are the steps
├── fixtures.mjs                # The app's fixture data and route mocks (shared with screenshot.mjs)
├── .features-gen/              # Generated specs, gitignored
└── screenshot.mjs              # The kit's screenshot harness
```

### A feature

```gherkin
Feature: Notes
  The signed-in owner's notes, route-mocked: a session and two notes.

  Background:
    Given the owner is signed in with two notes

  @responsive
  Scenario: The list shows the most recently edited note first
    When the owner opens "/"
    Then the note "Groceries" is listed first
```

### Its page object

```typescript
import type { Page } from '@playwright/test';
import { expect } from '@workers/spa-e2e';
import { Fixture, Given, Then, When } from 'playwright-bdd/decorators';
import { installNotesMocks } from '../fixtures.mjs';
import type { test } from './fixtures';

export
@Fixture<typeof test>('notes')
class NotesPage {
  constructor(private readonly page: Page) {}

  @Given('the owner is signed in with two notes')
  async signedIn() {
    await installNotesMocks(this.page); // before the first goto
  }

  @When('the owner opens {string}')
  async open(path: string) {
    await this.page.goto(path);
  }

  @Then('the note {string} is listed first')
  async first(title: string) {
    await expect(this.page.getByRole('listitem').first()).toContainText(title);
  }
}
```

```typescript
// steps/fixtures.ts
import { test as base } from '@workers/spa-e2e';
import { NotesPage } from './notes.page';
export const test = base.extend<{ notes: NotesPage }>({
  notes: async ({ page }, provide) => provide(new NotesPage(page)), // `use` reads as React's hook
});
```

A step method receives only its step's parameters; anything else a page object needs (`request`,
`$testInfo`, another fixture) goes through its constructor in `fixtures.ts`. Steps several surfaces
share live on a base page object the others `extend`.

### The rules `e2e-bdd:check` enforces

| Rule | Refuses                                                                                 |
| ---- | --------------------------------------------------------------------------------------- |
| E1   | A `*.spec.ts`, or `test()`/`test.describe`/`.skip`/`.use`/`beforeEach` anywhere in e2e/ |
| E2   | A config not built by `defineSuiteConfig`, or one setting `testDir`/`testMatch`         |
| E3   | `createBdd`, a step pattern that is not a literal, a step class with no `@Fixture`      |
| E4   | A feature step nothing defines, or one two definitions match                            |
| E5   | A step definition no feature uses                                                       |
| E6   | A Feature with no description, a Scenario with no `Then`, a Background with a `When`    |
| E7   | A tag outside the known set, or `@only`/`@skip`/`@fixme`/`@fail`                        |
| E8   | A selector in Gherkin text (`#id`, `.btn-x`, `[href=`, `>>`, `getBy…`): it is the POM's |

## Tags and projects

A project is a multiplier: every project re-runs every scenario it does not exclude. Scope a scenario
with a tag and the project's `grep`/`grepInvert`, never with a runtime skip.

| Tag                                                                  | Means                                                                  |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `@responsive`                                                        | Also runs on the 768px `tablet` project                                |
| `@narrow` / `@wide`                                                  | Only the drawer widths / only the sidebar widths                       |
| `@own-viewport`                                                      | Sets its own viewport, so runs once                                    |
| `@webkit`                                                            | Also runs on a WebKit project                                          |
| `@csp-report-only`                                                   | The kit's CSP fixture collects but does not enforce                    |
| `@touch`                                                             | A touch screen (`hasTouch`), for a gesture a mouse cannot stand in for |
| `@slow`, `@timeout:N`, `@retries:N`, `@mode:serial`, `@fixture:name` | playwright-bdd's own                                                   |

A loop over inputs is a `Scenario Outline` with `Examples`; put a `<placeholder>` in the outline's
name so each row's title differs.

### Mock at the browser boundary

Mocks go in a `Background:` `Given` step, before the first `goto`. An app's `install*Mocks` composes
the kit's `installAuthMocks(page, { session })` (`session: null` renders the signed-out login, a
`buildSession()` envelope the signed-in shell) with its own data routes, answered with
`fulfillJson`. For Notes those are `**/api/notes**`; give each a body the `@workers/shared/notes`
schemas accept, or the SPA renders an error state. The kit's `test` carries an automatic `csp`
fixture that collects violations from the first document and fails a scenario that saw one.

## Debugging failures

- **Report**: locally `list`; pass `--reporter=html`, then `npx playwright show-report`.
- **Traces** are captured on first retry; **screenshots** on failure, in `test-results/`.
- **`Missing step definitions`** from `bddgen` prints a snippet: put it on the page object.
- **A stale run**: a feature changed and `bddgen` did not run. The suite's script always runs it.

| Symptom                     | Likely cause                          | Fix                                          |
| --------------------------- | ------------------------------------- | -------------------------------------------- |
| Flaky timeouts              | A cold Vite server                    | Warm it with one navigation, or re-run       |
| `Multiple step definitions` | Two page objects define the same text | Move it to a shared base page object         |
| An error state, not data    | A mock body the Zod schema refuses    | Fix the fixture to satisfy the shared schema |

### Anti-patterns

- **`force: true`** bypasses actionability checks. Fix the cause (animation, z-index, a missing wait).
- **`dispatchEvent('click')`** is not what a user does.
- **`.catch(() => false)` on a visibility check** passes when it should fail. Wait for either state
  with `await expect(a.or(b)).toBeVisible()`.
- **`Promise.race` with `expect()`**: the first failing assertion throws. Use `.or()`.
- **A conditional assertion** (`if (shown) expect(...)`) tests nothing. A scenario that does not
  apply to a viewport is a tag.
- **`transition-all` in CSS** times out stability checks. Name the transitioned properties.
- **`.locator('..')`** breaks when the DOM changes. Prefer `getByRole()` from a stable container.
- **Clicks in Gherkin** ("When I click the third button"): state the intent ("When the owner
  deletes the note"); the page object knows which control that is.

## Key references

| File                                    | Purpose                                                                |
| --------------------------------------- | ---------------------------------------------------------------------- |
| `packages/spa-e2e` (`@workers/spa-e2e`) | `test`/`expect` (CSP fixture), `defineSuiteConfig`, `installAuthMocks` |
| `workers/notes-app-worker/e2e/`         | The Notes screenshot harness, where a Notes suite goes                 |
| `scripts/oracles/check-e2e-bdd.mjs`     | The rules above                                                        |

Sibling skills: [.agents/README.md](../../README.md#skills).
