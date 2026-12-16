# The design lab

Every `@workers/react-ui` component, live, hot-reloading, against the real theme
engine — plus a place to draft new screens before they become product code.

```bash
pnpm --filter @lab/ui dev      # http://localhost:5198
```

`@lab/ui` deploys nothing and is in no deploy-path filter, so iterating here
costs no deploy. CI runs the browser-free suite below on every diff, and the
audit as a report when the lab or what it renders changes.

## Layout

| Path           | What                                                                           |
| -------------- | ------------------------------------------------------------------------------ |
| `previews/`    | One module per component; each named export is a story. The only story corpus. |
| `screens/`     | Whole compositions — drafts on their way to becoming product screens.          |
| `screens/<x>/` | The components one screen is built from, kept together so they port together.  |
| `fixtures/`    | Realistic data typed against the real API shapes, shared by screens.           |
| `src/`         | The lab shell: nav, stage, theme drawer, and the bare `preview.html` stage.    |
| `index.html`   | The lab.                                                                       |
| `preview.html` | One subject, no chrome. What `shots.mjs` drives.                               |

## The view lives in the URL

```
?c=Button&story=Variants&mode=dark&hue=280&radius=1&font=geist
```

`c`, `story`, `compare`, `bare`, `mode`, `hue`, `lightness`, `chroma`, `radius`,
`font`. There is no `density` — it is viewport-derived, so the width selector is
what changes it. Two consequences worth knowing: a lab view is a shareable link,
and the screenshot matrix is a plain list of URLs rather than a driver that has
to click things.

**`states=1` shows one pane per forced interaction state** — `:hover`,
`:focus-visible` and `:disabled`, side by side. It is a class swap rather than
CDP's `Emulation.setEmulatedPseudoState`, because CDP is a DRIVER capability and
a page cannot send it to itself. `src/force-state.ts` rewrites the document's own
rules, turning `.hover\:bg-primary-10:hover` into
`[data-force-state~='hover'] .hover\:bg-primary-10`, leaving the originals alone
so a real pointer still behaves normally. Each pane is its own document, so a
forced `:hover` cannot leak into the pane beside it.

**`compare=<story>` splits the stage in two**, rendering that story beside
`story` for the same component. It is the only way to get `Loading` and
`Default` on screen together — the one comparison a skeleton exists to pass —
because a screen preview needs `layout: 'single'`, and four page compositions in
a grid are 300px wide each and unjudgeable.

Each pane keeps its own **full** frame width rather than half of one, so a
comparison is judged at the same viewport as a single view: at the Mobile
setting both panes report `window.innerWidth === 375` and the rail scrolls. The
picker offers the stories minus the one already showing, so a split can never be
one thing beside itself, and choosing **All** clears the pair.

URL theme keys beat stored ones, so a "dark" capture cannot quietly contain the
light page, **and are not persisted** — otherwise one `?mode=dark` run would
change what every later session opens with.

## Adding a component

Add `previews/<Name>.tsx`. Each `export function` is a story; the JSDoc above it
becomes the caption. That is the whole registration step — there is no manifest
to update and no config to edit.

`pnpm run preview-coverage:check` enforces it in both directions: a component
`@workers/react-ui` exports with no preview fails, and so does a preview naming
an export that has been renamed away.

Optional framing, co-located rather than in a central list:

```tsx
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single', // 'grid' (default) | 'column' | 'single'
  primaryStory: 'Open', // default 'Default'
  minHeight: 700,
};
```

`layout: 'single'` is not cosmetic. Use it for subjects that **own the page**:
overlays that portal to `#app-portal-root` (Dialog, AlertDialog, BottomSheet,
Menu, Popover, ToastProvider) stack on top of each other otherwise, and each
settings component mounts its own `ThemeProvider`, which writes onto `<html>`.

## Drafting a screen

`screens/*.tsx` holds whole compositions rather than single components. Same
module shape as a preview: named exports are stories, `meta` frames them. Start
from `screens/ExampleWeeklySummary.tsx`, which is the idiomatic composition from
[COMPOSING.md](../../packages/react-ui/docs/COMPOSING.md) — layout primitives
rather than hand-rolled containers, role tokens rather than raw neutral steps,
`tabular-nums` on every metric.

**Draft against the real types.** Add `@workers/shared` to `@lab/ui`'s
devDependencies (`pnpm --filter @lab/ui add -D @workers/shared@workspace:*`)
when a screen first needs one, and `import type` the shapes the promoted
component will actually be handed:

```tsx
import type { Note } from '@workers/shared/notes';
import { SMALL_WORKSPACE } from '../fixtures/files';
```

**Type-only, and an eslint rule enforces it.** `@workers/shared` is a
Workers-side package that pulls in `hono` and `better-auth`. A type import
erases and reaches no bundle; a value import from the same specifier would drag
that whole tree into the lab's dev bundle. `no-restricted-imports` with
`allowTypeImports`, scoped to `screens/` and `fixtures/`, permits the first and
refuses the second — with the reason in the error message.

`fixtures/` holds realistic typed data so no draft has to invent 45 plausible
workout rows again. Its dates are fixed constants, never `Date.now()`, so a
screen renders identically today and in six months and two `shots` runs are
comparable.

The promotion path:

1. Draft in `lab/ui/screens/`, iterate with HMR and the theme drawer.
2. Check it at all three widths and in both modes. The width selector is a real
   viewport, so `sm:`/`md:` gates resolve against it — no browser resizing.
   Then run `pnpm --filter @lab/ui run audit -- --only <Screen>`.
3. **Port the composition** into the product worker's `src/`: the JSX and its
   classes move, the imports do not. A screen imports `../src/registry` for its
   `meta`, takes `useThemeSignature` from a different entry point than an app
   does, and reads from `fixtures/` rather than a query hook — so this is a
   copy of the markup into a component wired to real data, not a `git mv`.
   Drafting against the real types is what makes that port mechanical instead of
   a re-model: the shapes already agree.

`tokens:check` covers `screens/`, and this is the earliest point it can: a draft
reaching for `rounded-lg` fails at the push that introduces it, not at the push
that promotes it into a worker.

**A screen made of several components keeps them in `screens/<name>/`.** The
registry globs `screens/*.tsx` only, so a folder is never a story: `screens/<Name>.tsx`
frames `screens/<name>/`, whose components are functions of props typed against
`@workers/shared` and import nothing from the lab. That folder moves into the
product worker's `src/` as it is, and its `fixtures/` stand-in for the API and its
tests move to the worker's `test/`.

Delete a screen once it has been promoted. This directory is a workbench, not a
second copy of the product.

## The screenshot matrix

```bash
pnpm --filter @lab/ui dev                          # in one shell
scripts/dev/screenshot-chrome.sh start             # once — see "Screenshot capture" below
PLAYWRIGHT_CDP_ENDPOINT=http://localhost:9222 pnpm --filter @lab/ui run shots
pnpm --filter @lab/ui run shots -- --only Button
pnpm --filter @lab/ui run shots -- --dry-run       # navigate + assert, no capture, no container needed
```

Output lands in a gitignored `.screenshots` directory, one PNG per subject × mode
× viewport, driven through `runScreenshots` from `@workers/spa-e2e` — the same
harness the SPA apps use. Because the lab's view state is in the URL, `shots.mjs`
is a list of URLs rather than a driver: it never clicks a nav item or opens the
drawer.

Three things it does that are easy to get wrong:

- **It waits for the stage, not the page.** `[data-lab-ready]` means the dynamic
  preview import resolved and its stories rendered. It also appears on the
  failure state, carrying `[data-lab-error]` — so `settle()` checks for that and
  throws, rather than happily capturing a red "No preview named …" panel and
  filing it as a screenshot of Button.
- **It fails on what it did not write.** The shared runner catches a per-surface
  failure, logs `✗` and carries on, so a browser that cannot capture at all
  would "succeed" having written nothing. `shots.mjs` passes a
  `createShotReport`: a missing or blank PNG exits non-zero, and a run that
  wrote none says capture is broken in this environment. Byte-identical PNGs
  pass, since a preview that owns the theme draws both modes alike.
- **It recycles the browser context every 24 surfaces** (`contextEvery`). A Vite
  dev server serves one page as hundreds of module requests, and a single
  long-lived page runs out: the walk reaches roughly 120 surfaces and then fails
  with `ERR_INSUFFICIENT_RESOURCES`, while every one of those surfaces passes
  under `--only`. A retry would hide a real regression too.

`--dry-run` exercises the whole matrix except the byte-write, so the URL list and
the readiness contract stay verifiable without the screenshot container running
at all.

## The browser-free suite

```bash
pnpm --filter @lab/ui run test    # no dev server, no browser, seconds
```

The audit below is the half that needs a browser. This is the half that does
not. `test/registry.test.ts` asserts

| Check              | Assertion                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| registry integrity | every `previews/*.tsx` and `screens/*.tsx` module loads and offers at least one story           |
| glob vs directory  | `COMPONENT_NAMES`/`SCREEN_NAMES` (Vite's `import.meta.glob`) equal the `readdirSync` view       |
| primary story      | where `meta.primaryStory` names a story that exists, `loadPreview` puts it first                |
| suppression ledger | every `meta.audit` key is one `audit.mjs` honours, and carries a real reason string             |
| round trip         | `meta.audit` survives the `JSON.stringify` → `JSON.parse` hop `Stage.tsx` and `audit.mjs` make  |
| corpus agreement   | `check-preview-coverage.mjs --json` is clean AND walked the same number of previews the lab did |

A drafted screen's own tests sit beside it in `test/`: one pins what its contract
means on screen, and one drives its behaviour — what Enter sends, what a click
calls, which state is drawn. A file that needs a DOM opts into happy-dom with a
`@vitest-environment` docblock; the suite's default stays `node`.

**The geometry checks stay in `audit.mjs` and must not move here.** A simulated
DOM has no layout engine — `getBoundingClientRect()` answers zero for
everything, so a tap-target assertion against it is not a weaker check but one
that cannot fail. Same for overflow, and the console rule wants a real React
render.

It runs in CI with every other workspace suite, as `test:lab-ui`. The lab deploys nothing, so
`ci-test-split:check` is what keeps it claimed by a CI job.

## The audit

```bash
pnpm --filter @lab/ui dev                          # in one shell
pnpm --filter @lab/ui run audit                    # every subject, 4 passes
pnpm --filter @lab/ui run audit -- --only Button
pnpm --filter @lab/ui run audit -- --width 390
pnpm --filter @lab/ui run audit -- --mode dark
pnpm --filter @lab/ui run audit -- --json audit.json   # the machine-readable report
```

The screenshots are for a human to look at. This is the half that looks by
itself. It walks the same URL list at **390 / 768 / 1280**, and at **1024 with
a touch pointer**, and asserts six things about every subject:

| Check       | Assertion                                                          |
| ----------- | ------------------------------------------------------------------ |
| overflow    | the document is not wider than the viewport                        |
| tap targets | below `md`, no interactive element is under 44px tall              |
| touch taps  | at 1024px with a touch pointer, the same 44px floor                |
| landmark    | the subject renders no `<main>` — every shell already supplies one |
| ceiling     | at 390px, no record row is taller than 52px                        |
| console     | no errors, and no React or Base UI warnings                        |

All six are geometry or runtime behaviour at a width nothing else renders at,
which is why `typecheck`, `tokens:check`, `knip`, the unit suites and the
route-mocked E2E see none of them.

**A report, never a gate.** It needs a running dev server, so it fails
AGENTS.md's oracle bar (fast / deterministic / local) at the first hurdle, and
neither a hook nor a CI job runs it: run it yourself after touching `lab/**` or
`packages/react-ui/**`. `--report-only` makes findings exit 0, for a caller that
wants the report (`--json`) rather than a verdict; it still fails when nothing
could be audited — no dev server within `--wait`, or no surface rendered. The
flags, findings and report live in
`src/audit-report.ts`, which the browser-free suite pins; `audit.mjs` keeps only
what needs Chromium.

**The verdict is whatever `pnpm --filter @lab/ui run audit` prints on your
tree** — do not record one here. Nothing
checks a verdict written into this file (`docs:check` reads this file's markdown,
never another file's contents), so a stale one reads as live work and gets
re-filed. The 52px ceiling is derived from classes rather than measured; see
`src/height-check.ts`.

Four things it does that are easy to get wrong:

- **It drives `preview.html`, not the lab.** It captures the subject bare, with
  no story card around it. The lab's own stage embeds that same entry in an
  iframe with `bare=0`, so what you click and what is captured come from one
  renderer.
- **Element queries are scoped to `[data-lab-ready]`**, never to `main` — the
  lab shell _is_ a `<main>`, so scoping there measures the chrome.
- **An overflow culprit under a clipping ancestor is not a culprit.** Any
  ancestor whose computed `overflow-x` is not `visible` scrolls or clips
  instead, so without that filter every `overflow-hidden` child is reported and
  the real cause is buried.
- **An `inline` element is text, not a target.** A link inside a paragraph is as
  tall as its line box by definition; the fix for a hard-to-hit prose link is
  spacing, never height.

A preview that breaks a rule **on purpose** says so in its own `meta`, and the
value is the reason:

```tsx
export const meta: PreviewMeta = {
  audit: { tap: 'the TouchTarget story renders a 24px button ON PURPOSE' },
};
```

`IconButton` (a deliberate counter-example), `PageContainer` (it demonstrates
`as="main"`) and `ErrorBoundary` (it cannot be previewed without a child that
throws) use it. Every honoured suppression is printed on every run, so a stale
one is visible rather than silent.

**Not a pixel-diff baseline suite, deliberately.** Pixel diffs mislead whenever
layout or framing legitimately differs, and a baseline committed wrong — a "dark"
one that is actually the light page — keeps the suite green. These PNGs are for a
human or an agent to look at.

## Alt-click any element to get its source

[@workers/ui-inspector](../../packages/ui-inspector/README.md) is wired into the
lab and into every SPA dev server. Alt-click and this lands on the clipboard:

```
/workspaces/prequel/lab/ui/previews/Button.tsx:16:5
<div>
class="flex flex-wrap items-center gap-3"
--r-control: calc(0.5rem * 0.375)  --density-row-height: 40px
```

Paste it to a coding agent. That is the whole product — it deliberately does not
write back to source; see the package README for why.

**`data-loc` is a plain DOM attribute, so automated use needs no clicking.**
`page.evaluate(el => el.getAttribute('data-loc'))` returns the same string the
alt-click puts on the clipboard — the fastest way for an agent with no pointing
device to get from "this element is wrong" to a file and line. `audit.mjs` prints
it beside every finding for exactly that reason.

**react-ui's internals DO carry a location.** `@workers/react-ui` is source-first
and symlinked, so it goes through our JSX transform like first-party code — the
lab's own width selector reports `SegmentedControl.tsx:136:11`. The "third-party
DOM has no location" rule is real but applies only to genuinely PRE-BUNDLED
dependencies such as Base UI, so alt-clicking your own composition can land you
_inside_ the design system, which is usually the less useful of the two answers.
Walk up if so.

**It is dev-only**: `data-loc` holds an absolute filesystem path, so
`apply: 'serve'` keeps it out of every build, asserted by that package's tests
and checked against a real `notes-app-worker` build.

## Things that will bite you

**The lab's port is `external`, and `dev-kill.sh` must keep treating it so.** The
lab binds 5198, listed in `config/product-topology.json`'s `ports.reserved` so
the product scaffolder can never allocate it. Reserved entries carry `boundBy`,
and 5198 is `external`: never swept, never preflighted, and **named** in
`dev:kill`'s output when it is up — read as "a port my dev stack binds" instead,
it gets `kill -9`d without a word every time anyone starts a dev stack, and a
sibling worktree's lab blocks `pnpm run dev` here over a port that stack never
binds. It is also `slotShifted: false`, because `lab/ui/vite.config.ts` hardcodes
`port: 5198, strictPort: true` and does not go through `@workers/client-config`
— so unlike every product's Vite port it is 5198 on every dev slot. If you move
the lab onto the shared config, that flag moves with it.

**A theming preview owns the whole document while it is on screen.**
`applyTheme()` writes inline custom properties onto `<html>`, so the last
provider to run wins — there is no scoping. The lab re-asserts its own theme
whenever you change subject (`setValues({})` in `Lab.tsx`), which is why
navigating away from `ThemePreview` does not leave the lab wearing that story's
colours.

**Build a `ThemeStorageAdapter` once, at module scope.** Created inline in JSX it
is a new object every render, so `commit` — and every setter derived from it,
including `setValues` — changes identity every render, and anything with
`setValues` in a dependency array loops forever. The symptom is a lab that
renders correctly but never goes idle, and a `page.screenshot()` that hangs
waiting for it to settle.

**Previews use deep lucide imports; products use the barrel.** Products
`import { Plus } from 'lucide-react'` and Vite tree-shakes it. The previews use
`lucide-react/dist/esm/icons/plus.mjs` (kebab-case filename, **default** export),
where the 4014-module barrel turns an 0.8s compile into a multi-minute stall.
Either works here. The cost of the deep form is that lucide ships no declaration
files beside those modules, so `types/lucide-deep-imports.d.ts` declares the
wildcard.

**`previews/ToastProvider.tsx` is the one preview that runs an effect**, because
a toast's state cannot be reached with props — nothing appears until something
calls `toast()`. Two things in it are load-bearing: the `toasts` arrays are
module-scope constants (a fresh literal each render re-runs the effect forever),
and every toast carries an explicit `id` (re-firing an id updates in place rather
than stacking), which is what makes it survive `StrictMode`. **Do not copy this
pattern**; every other preview is declarative, which is what makes it
inspectable.

**Overlays measure 0px in their own subtree.** Dialog, AlertDialog and
BottomSheet portal out and are then `position: fixed`, so the stage cell they
came from has no height even though the overlay paints correctly. That is why
they carry `layout: 'single'` and a `minHeight`. Popover and Menu do not — they
are positioned against their trigger, so they contribute measurable height.

**The width selector is a real viewport.** The stage is an `<iframe>` onto
`preview.html`, so the subject's media queries resolve against the SELECTED
width — Mobile is a true 375px viewport and Tablet a true 768px one, whatever the
browser window is doing. The frames are `content-box` on purpose: border-box
would put the 1px border inside and leave 766px at the 768 setting, so `md:`
would read false at exactly the breakpoint the frame is named after. The rail
scrolls horizontally rather than squeezing the frame, because a device frame that
shrinks to fit the window is not a viewport at all.

`preview.html?c=<Name>&story=<Story>` is the bare stage — no nav, no story card —
and is what `shots.mjs` drives. The lab embeds that same entry with `bare=0`,
which keeps the story cards. One subject renderer, one code path.

**Inotify does not work in this devcontainer, so the watcher polls.** The
checkout is a 9p drvfs mount of the Windows host — `findmnt` reports
`C:\ on /workspaces/prequel type 9p` — and 9p delivers no inotify events: a
bare `fs.watch()` on a file in this tree never fires. `vite.config.ts` therefore
sets `server.watch.usePolling`, and `packages/client-config/vite.js` carries the
same setting for the SPA dev servers.

Do not remove it as dead weight. Without it a module is transformed on its FIRST
request and served from cache forever, and the failure is **silent in the worst
possible way**: Tailwind v4's plugin does its own `@source` scanning, so
`hmr update /src/index.css` keeps arriving on every save. You watch CSS
hot-reload, conclude the loop is fine, and spend the session reviewing the first
version you ever loaded — a correct fix gets re-diagnosed as broken because the
browser never saw it.

**A screen must not render its own `<main>`.** The stage is a `<main>`, and every
product shell already wraps pages in one, so `PageContainer as="main"` in a
screen nests two landmarks. Use the default `div`; the shell supplies the
landmark on promotion.

## Screenshot capture in this devcontainer

A local `chromium.launch()` in this devcontainer never produces a composited
frame, so `page.screenshot()` hangs forever while navigation and `page.pdf()`
succeed. Run Chromium in a container and connect over CDP instead:

```bash
scripts/dev/screenshot-chrome.sh start                                    # once per session
PLAYWRIGHT_CDP_ENDPOINT=http://localhost:9222 pnpm --filter @lab/ui run shots
```

The harnesses open their browser through `openBrowser()` from `@workers/spa-e2e`,
which connects over CDP when `PLAYWRIGHT_CDP_ENDPOINT` is set and launches
otherwise, so CI is untouched. What was measured, why `--network host` is
load-bearing, and three ways capture looks broken when it is not are in
[docs/screenshot-capture.md](./docs/screenshot-capture.md).
