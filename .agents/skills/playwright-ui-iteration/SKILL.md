---
name: playwright-ui-iteration
description: >-
  Capture Playwright screenshots to visually verify frontend changes and
  iterate on design. Use after modifying React components, CSS, or page content.
  Trigger: "screenshot", "take a screenshot", "show me what this looks like",
  "check how this looks", "verify my changes", "how does this look on mobile",
  "check responsive", "make this look better", "iterate on the design",
  "polish the UI", "capture the UI", "did that fix work", "visually refine this".
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

# Playwright UI Iteration

Capture screenshots of the running app at several viewports, evaluate the rendered UI, and iterate on
fixes without waiting for feedback.

## First: component work, or a product's screen?

**A component, or a screen still being drafted: use the design lab.**

```bash
pnpm --filter @lab/ui dev      # http://localhost:5198
```

`lab/ui` renders every `@workers/react-ui` component and every drafted screen live, with HMR, against
the real theme engine. It needs no backend, no auth and no build, so the loop is edit, look
([lab/ui/README.md](../../../lab/ui/README.md)). Draft in `lab/ui/screens/`, then promote the file into
the worker. Alt-click any element in the lab or an SPA dev server to copy its `file:line`. The whole
catalogue at once: `pnpm --filter @lab/ui run shots`.

**This skill is for a product's screen**: a real route of a real SPA, with the app's own mocks, when
the question is "does this page look right".

## Capture works in the dev container over CDP

A local `chromium.launch()` there never produces a composited frame, so `page.screenshot()` hangs.
Run Chromium in a container and connect to it: every harness opens its browser through the kit's
`openBrowser()`, which connects over CDP when `PLAYWRIGHT_CDP_ENDPOINT` is set and launches locally
otherwise, so CI is untouched ([lab/ui/docs/screenshot-capture.md](../../../lab/ui/docs/screenshot-capture.md)).

```bash
scripts/dev/screenshot-chrome.sh start          # once per session; idempotent
export PLAYWRIGHT_CDP_ENDPOINT=http://localhost:9222
```

Three traps that look like broken capture:

1. **A cold Vite server** can exceed the 30s `page.goto` budget while it optimizes dependencies. Warm
   it with one navigation, or re-run, before believing a timeout.
2. **A failed load can still log `✓`.** A `settle()` that swallows selector timeouts captures a blank
   white PNG; `createShotReport` fails the run on a blank or duplicate file. Still `Read` the PNG.
3. **Never use `--base http://<ip>:<port>`.** The dev servers send `upgrade-insecure-requests`, and
   Chromium exempts only `localhost`, so every module is upgraded to `https://<ip>` and fails with
   `ERR_SSL_PROTOCOL_ERROR`: a blank page with a correct title. `localhost` is already right.

## Capturing a screen

Each SPA has an `e2e/screenshot.mjs` on the `@workers/spa-e2e` kit, exposed as its `screenshots`
script. It mocks `**/api/auth/**` (and any app data) at the browser boundary, so it needs only the
app's Vite server.

```bash
pnpm --filter notes-app-worker run dev:vite        # http://localhost:5179, in another terminal
pnpm --filter notes-app-worker run screenshots     # → workers/notes-app-worker/e2e/.screenshots/
# flags: node e2e/screenshot.mjs --base http://localhost:5179 --out /tmp/shots --only home
```

`--only` is a substring filter over surface names. Read the PNGs it writes with the Read tool.

The Notes harness starts small: it mocks auth only, so the signed-in shell renders with no notes. To
verify a screen with data, add a surface and a `page.route('**/api/notes**', …)` mock whose body the
`@workers/shared/notes` schemas accept; a body they refuse renders an error state that photographs as
a finished screen. Keep mocks in the app's `e2e/fixtures.mjs`
([packages/spa-e2e/README.md](../../../packages/spa-e2e/README.md)).

## Viewports

| Name    | Width  | Breakpoint | Matches         |
| ------- | ------ | ---------- | --------------- |
| mobile  | 375px  | base       | Small phones    |
| tablet  | 768px  | `md:`      | Tablet portrait |
| desktop | 1280px | `lg:/xl:`  | A laptop        |

## Iteration loop

Run autonomously; do not pause for feedback between iterations unless stuck.

```
1. CAPTURE   → every viewport
2. EVALUATE  → read each screenshot against the design-system docs below
3. DIAGNOSE  → the single highest-impact problem
4. IMPLEMENT → edit components or CSS
5. RECAPTURE → screenshot again
6. COMPARE   → better? any regressions?
7. REPEAT    → until the goal is met, or five iterations
```

Fix structure before details, spacing before color. Feature components never import
`@base-ui/react/*` directly: wrap it first, in `packages/react-ui/src/components/` when shared or the
app's `src/components/ui/` otherwise ([COMPONENTS.md](../../../packages/react-ui/docs/COMPONENTS.md)).

**Stop and report when** the goal is met; after five iterations without progress; when a change made
things worse and you reverted it; or when the design direction needs a decision.

### Design-system references

- [STYLING.md](../../../packages/react-ui/docs/STYLING.md): color steps, typography, spacing, states
- [COMPONENTS.md](../../../packages/react-ui/docs/COMPONENTS.md): the inventory, Base UI wrapping
- [THEMING.md](../../../packages/react-ui/docs/THEMING.md): the OKLCH color system, contrast
- [RESPONSIVE.md](../../../packages/react-ui/docs/RESPONSIVE.md): breakpoints, touch targets

## Report

1. **What changed**: the files edited and the design decisions.
2. **What improved**: with before and after screenshots.
3. **What is still rough**: an honest assessment.
4. **Next direction**: where further iteration would help.

Name the visual problem solved, not "looks better".

Sibling skills: [.agents/README.md](../../README.md#skills).
