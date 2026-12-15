# @workers/spa-e2e

Shared, route-mocked Playwright kit for the SPA apps: screenshot capture, a Better Auth mock, and
the playwright-bdd configuration and fixtures every app's Gherkin suite uses, so a new app gets
visual and behavioural e2e without a bespoke harness.

**Scope:** route-mocked, no-backend runs. Nothing here starts a real stack or holds a real
session.

## Exports

| Export                                                                                   | Purpose                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `installAuthMocks(page, { session?, passkeys?, config? })`                               | Mock `**/api/auth/**`. `session: null` (default) → signed-out login card; pass a `buildSession()` envelope for the signed-in shell.                                                                                                  |
| `buildSession({ email?, name?, userId?, now? })`                                         | A signed-in `get-session` envelope (`{ session, user }`).                                                                                                                                                                            |
| `runScreenshots(config)`                                                                 | Capture a PNG per viewport × theme × surface; `contextEvery` caps the surfaces one browser context serves (default: all).                                                                                                            |
| `VIEWPORTS`                                                                              | `{ mobile: 375×812, desktop: 1280×900 }`.                                                                                                                                                                                            |
| `parseScreenshotArgs(argv, defaults)`                                                    | `--base` / `--out` / `--only` → `{ base, out, only }`.                                                                                                                                                                               |
| `defaultOut(import.meta.url)`                                                            | `.screenshots` next to the calling harness.                                                                                                                                                                                          |
| `openBrowser(env?)`                                                                      | The Chromium at `PLAYWRIGHT_CDP_ENDPOINT` when set, else `chromium.launch()`; every capture harness opens its browser here.                                                                                                          |
| `recycling(open, every?)`                                                                | `{ page(), close() }`: the page `open()` makes, swapped for a fresh context every `every` calls.                                                                                                                                     |
| `createShotReport({ label?, minBytes?, distinct?, nameOf? })`                            | Gathers what each run expected and wrote; `finish()` exits 1 on a missing, blank or duplicate file. `nameOf` maps a written path to its expected name (default: base name).                                                          |
| `commonProblems(page, options)`                                                          | The in-page probe every app shares: still loading, a skeleton, sideways scroll, an overlay off screen, a small touch target.                                                                                                         |
| `expectedScreenshots`, `findMissingScreenshots`, …                                       | The pure halves of the report, for a harness that needs one on its own.                                                                                                                                                              |
| `test`, `expect`, `CSP_REPORT_ONLY`, `TOUCH`                                             | playwright-bdd's `test`, with an automatic `csp` fixture: violations collected from the first document, enforced under `cspEnforce` unless a scenario is tagged `@csp-report-only`, none allowed.                                    |
| `defineSuiteConfig({ baseURL, webServer?, projects, features?, steps?, outputDir?, … })` | The settings every suite's `playwright.config.ts` shares: its Gherkin through `defineBddConfig` (`BDD_DEFAULTS`: `e2e/features`, `e2e/steps`, `e2e/.features-gen`), CI retries, workers, reporter, fail-fast timeouts, server reuse. |
| `touchDrag`, `touchHold`, `centreOf`                                                     | Real touch input over CDP, for gestures a mouse cannot stand in for (Chromium only).                                                                                                                                                 |
| `fulfillJson(route, body, status?)`                                                      | Answers a routed request with a JSON body.                                                                                                                                                                                           |

## Usage — a minimal app harness

```js
// workers/<app>/e2e/screenshot.mjs
import {
  runScreenshots,
  parseScreenshotArgs,
  defaultOut,
  installAuthMocks,
} from '@workers/spa-e2e';

const { base, out, only } = parseScreenshotArgs(process.argv, {
  base: 'http://localhost:5179',
  out: defaultOut(import.meta.url),
});

await runScreenshots({
  base,
  out,
  only,
  surfaces: [{ name: 'login', path: '/' }],
  installMocks: (page) => installAuthMocks(page, { session: null }), // signed-out
  settle: async (page) => {
    await page
      .getByRole('heading', { name: /sign in/i })
      .waitFor({ timeout: 8000 })
      .catch(() => {});
    await page.waitForTimeout(400);
  },
  themes: [
    { name: '' } /* light */,
    {
      name: 'dark',
      initScript: () => {
        /* set the app's theme key */
      },
    },
  ],
});
```

## Failing loudly

`runScreenshots` logs a surface that throws with a ✗ and carries on, so on its
own a run that photographed nothing true still exits 0. A harness that means
its pictures passes a probe and a report:

```js
import { runScreenshots, createShotReport, commonProblems } from '@workers/spa-e2e';

const report = createShotReport({ label: 'notes API' });

await runScreenshots({
  ...args,
  surfaces,
  report,
  installMocks: async (page) => {
    const { unmatched } = await installAppMocks(page);
    report.unmatched(unmatched); // paths the catch-all mock answered
  },
  settle,
  probe: async (page, surface) => [
    ...(await commonProblems(page, {
      busy: true,
      overflow: true,
      overlays: true,
      touchTargets: { below: 768, exempt: '[role="log"] a' },
    })),
    ...(await page.evaluate(findAppProblems, { expectMissing: surface.name === 'missing' })),
  ],
});

report.finish(); // exits 1 and lists every problem
```

- **The probe runs after `settle`.** Any string it returns skips the surface:
  no PNG is written, and the report then names the file as missing.
- **`commonProblems` checks a `Loading` spinner by default** and the rest on
  request. `touchTargets` measures every drawn control below `below` px of
  viewport width against 44px, leaving out anything inside `exempt`,
  `[aria-hidden="true"]` or `[inert]`.
- **One report spans several runs.** Pass the same one to each `runScreenshots`
  call (different surfaces, viewports or mocks) and `finish()` once: a duplicate
  is found across all of them.
- **`settle` and `probe` receive `(page, surface, shot)`**, where `shot` is
  `{ viewport, size, theme, capture }`. `capture(suffix, { fullPage? })` writes a
  further PNG mid-flow — `<name>-<suffix>-<viewport>` — for a surface with more
  than one state, such as a sheet opened and then streaming.
- **`document.fonts.ready` is awaited before `settle`** unless
  `waitForFonts: false`: a webfont wider than its fallback otherwise photographs
  as text overflowing its box.

## Testing

```bash
pnpm --filter @workers/spa-e2e run test
```

The suite covers the report's logic and the runner's loop against a fake
browser. It starts no Chromium.

## Composing app data mocks

Keep app-specific data mocks local and compose `installAuthMocks` for the auth
half, as in this sketch of a notes harness's mocks:

```js
import { installAuthMocks, buildSession, fulfillJson } from '@workers/spa-e2e';

export async function installNotesMocks(page, { notes = [], now = new Date() } = {}) {
  await installAuthMocks(page, { session: buildSession({ now }) }); // /api/auth/**
  await page.route('**/api/notes**', (route) => fulfillJson(route, { notes })); // notes-specific
}
```

## Invariants and gotchas

- **`@playwright/test` is a dependency of this package**, so `chromium` resolves directly, with no
  `createRequire` indirection.
- **A fixture must satisfy the shared Zod schemas.** A mocked answer that fails validation renders
  the app's error state, which photographs as a finished screen.
