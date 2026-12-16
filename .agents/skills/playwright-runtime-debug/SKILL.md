---
name: playwright-runtime-debug
description: >-
  Use Playwright to debug runtime behavior in the browser: capture console
  output, intercept API responses, inspect DOM state, and trace React
  component lifecycle issues.
  Trigger: "debug this", "why isn't this working", "check the console",
  "intercept API responses", "inspect the DOM", "trace the state",
  "capture console output", "check API responses", "debug this behavior",
  "why is this broken", "trace this bug", "what errors are showing",
  "check what the browser sees", "runtime issue".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

# Playwright Runtime Debugging

Use Playwright as a runtime debugger: capture console output, intercept API responses, inspect DOM
state and trace React behavior, without a person at the browser.

## Quick start

There is no capture helper: write a short script with the techniques below as a scratch `.mjs` file
inside the app's `e2e/` directory (so `@workers/spa-e2e` resolves), run it with `node`, and delete it
afterwards.

- **The app**: start its Vite server. Notes is `pnpm --filter notes-app-worker run dev:vite`, at
  http://localhost:5179. Against the full stack instead (`pnpm run dev`), the front door is
  http://notes.localhost:1910.
- **The browser**: `openBrowser()` from `@workers/spa-e2e`. In the dev container, start Chromium once
  with `scripts/dev/screenshot-chrome.sh start` and set
  `PLAYWRIGHT_CDP_ENDPOINT=http://localhost:9222` ([why](../../../lab/ui/docs/screenshot-capture.md)).
- **Sign-in, with no backend**: before the first `page.goto`, `installAuthMocks(page, { session })`
  from the kit (`session: null` for signed-out, `buildSession()` for signed-in), plus a
  `page.route('**/api/notes**', …)` answered with `fulfillJson` for the notes themselves.

```js
import { openBrowser, installAuthMocks, buildSession, fulfillJson } from '@workers/spa-e2e';

const browser = await openBrowser();
const page = await (await browser.newContext()).newPage();
await installAuthMocks(page, { session: buildSession() });
await page.route('**/api/notes', (route) => fulfillJson(route, { notes: [] }));
page.on('console', (msg) => console.log(`[${msg.type()}] ${msg.text()}`));
page.on('pageerror', (err) => console.error('Page error:', err.message));
await page.goto('http://localhost:5179/');
await browser.close();
```

## Techniques

### 1. Console capture

Filter `page.on('console')` for a prefix when the app logs a lot:

```js
page.on('console', (msg) => {
  if (msg.text().includes('MY_PREFIX')) console.log(`[${msg.type()}] ${msg.text()}`);
});
```

### 2. API response interception

```js
page.on('response', async (res) => {
  if (res.url().includes('/api/')) {
    const body = await res.text().catch(() => '');
    console.log(`${res.status()} ${res.url()}\n  ${body.substring(0, 500)}`);
  }
});
```

### 3. DOM inspection

```js
const info = await page.evaluate(() => {
  const el = document.querySelector('header');
  return { childCount: el?.children.length, html: el?.innerHTML?.substring(0, 500) };
});
```

### 4. React state

The fiber tree hangs off the root element (`__reactFiber$…`). Component names are minified in
production builds, so inspect the dev server, or search by rendered output rather than by name.

### 5. Source-level instrumentation

The most powerful technique: add a temporary `console.info('[DEBUG_TAG] …')` on the code path, re-run
against the Vite server (which serves the edited source), filter for the tag, fix the root cause, and
remove the logging. `console.info` stands apart from the app's own logging, and ESLint allows it.

## Workflow

Run autonomously; do not pause for feedback between iterations unless stuck.

```
1. HYPOTHESIZE → a theory from the symptoms
2. INSTRUMENT  → the simplest technique that could confirm it
3. CAPTURE     → run the script
4. ANALYZE     → find the signal in the output
5. FIX         → edit the source at the root cause
6. VERIFY      → re-run the capture
7. CLEANUP     → remove instrumentation and the scratch script
```

Start with console capture and API interception; they often settle it.

**Stop and report when** the root cause is fixed; after five iterations without progress (say what
blocks); when the issue does not reproduce under Playwright; or when the expected behavior is unclear.

## Key references

| File                                            | Purpose                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| `packages/spa-e2e` (`@workers/spa-e2e`)         | `openBrowser`, `installAuthMocks`, `buildSession`, `fulfillJson`         |
| `workers/notes-app-worker/e2e/screenshot.mjs`   | A working script that opens Chromium and drives the SPA with auth mocked |
| `workers/notes-app-worker/src/lib/notes-api.ts` | The `/api/notes` calls the SPA makes                                     |

Sibling skills: [.agents/README.md](../../README.md#skills).
