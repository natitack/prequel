# @workers/react-ui

The **shared design system** for every frontend app in this monorepo;
[notes-app-worker](../../workers/notes-app-worker/) and the [design lab](../../lab/ui/README.md)
consume it. Dependency-closed, theme-token-driven React components plus the `cn()`
class-merging utility, the OKLCH theme engine (`@workers/react-ui/theme`), the
design-token CSS (`@workers/react-ui/styles/tokens.css`), and a safe markdown renderer
(`MarkdownView`).

> **Design-system guides** — theming, styling, responsive design, components —
> live in [`docs/`](./docs/). This README is the package **API/contract**
> reference.

## Source-first (no build step)

This package ships **TypeScript/TSX source directly** — `exports` points at
`./src/index.ts` and there is no `dist/`. Only bundler-based consumers (Vite)
are supported; Workers and Node runtimes cannot import it. That keeps the
edit-test loop instant and component code single-sourced.

Each consuming app adds one CSS import immediately after Tailwind's own:

```css
@import 'tailwindcss';
@import '@workers/react-ui/styles/app.css';
```

`app.css` pulls in `tokens.css` (the pre-JS `:root` fallbacks, shadcn
single-token aliases, and the Tailwind v4 `@theme` utility mapping) **and** a
package-relative `@source '../'` that makes Tailwind v4 scan this package's
components — v4 does not follow package symlinks, so this replaces each app
hand-writing `@source "../../../packages/react-ui/src"`. The dynamic side of the
tokens is written at runtime by `applyTheme()`.

## Entry points

- `@workers/react-ui` → `src/index.ts` — components, their CVA variant
  functions and prop types, `cn()`, the portal helpers, the z-index constants
- `@workers/react-ui/theme` → the OKLCH engine plus the React binding. The
  engine files (`oklch.ts`, `presets.ts`, `signature.ts`, `types.ts`) stay pure
  or DOM-writing; the provider is the state layer on top of them and calls the
  engine's `applyTheme`. Keep it that way — React state in an engine file makes
  the engine unusable from anything that is not a component.
- `@workers/react-ui/settings` → the shared appearance panel, and the frame of any settings page:
  `SettingsLayout`, `SettingsPanel`, `SettingRow`, `TimeZoneSetting`
- `@workers/react-ui/files` → `FileBrowser`, a file manager over one flat listing, its pieces,
  `FileTree`, the same listing as an editor's project panel draws it (folders open in place, one
  menu for whatever is right-clicked, names edited in place, files dropped from the desktop through
  `onDropFiles`, `useFileTreeState(key, scope, history)` keeping each tree's open folders), `FileGallery`, and `CompactFileList` for a few files beside other things. Thumbnails, names and
  actions arrive as props. `openAt` shows a file where it is: highlighted, in view and focused,
  with nothing selected. `useFileBrowserState(key, scope)` keeps the folder and search per tree.
  `useFileLayer` makes what the reader opens an entry in the app's history, so back closes it.
  Select heads every file menu; on a coarse pointer the checkboxes fold away, as below `md`, and a
  tile's menu sits by its name
- `@workers/react-ui/press` → `lib/press.ts`, the press thresholds `usePress` and `useHoldRepeat`
  read
- `@workers/react-ui/test-setup` → the helpers every UI suite shares (see
  [Development](#development))
- `@workers/react-ui/styles/tokens.css` and `/styles/app.css`

`theme`, `settings` and `files` are separate entries because `src/index.ts` imports nothing from
any of them: folding them in would pull all of it into the module graph of every
consumer of a single primitive, such as an app whose only use is a `Spinner`.

## Theme engine (`@workers/react-ui/theme`)

The OKLCH theme engine generates 12-step color scales from any hue angle and
writes them — plus radius and font tokens — onto `document.documentElement`. The
`--density-*` tokens go on too, but they are not an argument: `resolveDensity()`
derives them from the viewport, because density is the design system's decision
rather than the user's.

```ts
import { applyTheme, getResolvedMode, getAccentColor9 } from '@workers/react-ui/theme';

applyTheme('system', 140, 59, 19, 'tetradic', { radius: 0.5 });

// Optional 7th argument — the secondary accent (design language rule 9).
// Defaults to `{ source: 'off' }`, which writes no `--secondary-*` at all.
applyTheme('system', 140, 59, 19, 'tetradic', {}, { source: 'custom', hue: 320, lock: true });
```

The entry also exports the scale generators (`generateAccentScale`,
`generateGrayScale`, `generateHarmonyPalette`, `computeStepHex`, …), color
helpers (`oklchToHex`, `parseColorInput`, `getContrastColor`,
`wcagContrastRatio`, …), constants (`PRESET_HUES`, `HARMONY_PRESETS`,
`SEMANTIC_HUES`, `DEFAULT_LIGHTNESS`, `DEFAULT_CHROMA`, …), the shadcn-matched
`THEME_PRESETS`, and the React binding: `ThemeProvider`, `useTheme`,
`useThemeSignature`, `bootTheme`, `createLocalStorageThemeAdapter`.

## Components

Every component exports its CVA variant function (`buttonVariants`,
`cardVariants`, …) and its prop types alongside it. `src/index.ts` is the
authoritative list; [docs/COMPONENTS.md](./docs/COMPONENTS.md) annotates each one
with its Base UI primitive and source path.

- **Actions** — `Button`, `IconButton` (icon-only, required label, 44px floor),
  `ConfirmButton` (two-step destructive confirmation), `Chip` (a pill for a row of choices: a
  toggle with `pressed`, a menu or list trigger with `chevron`), `SelectionToolbar`
  (the count, the cancel and the actions for a live selection)
- **Search** — `SearchField` (the glyph inside the field, a clear button, Escape clears); `Combobox`
  composes its variants, so a search reads the same in a picker as on a page
- **Surfaces** — `Card` (+ `CardHeader`, `CardContent`, `CardFooter`,
  `CardAction`), `SectionCard` (a card titled with a heading; `info` puts its caveats behind an
  ⓘ), `InfoTip` (that ⓘ on its own), `Alert`, `Badge`, `ToneBadge` (a status word in one of five
  tones, quiet when `ok`), `HistoryStrip` (a row of status cells, oldest first; a `null` cell is
  hollow), `Spinner`, `Separator`, `Kbd`, `Collapsible` (`chevron` on its trigger leads it with
  one that turns), `DisclosureCard` (a boxed disclosure whose closed face is a label, a badge and
  a one-line preview; `nested` for one inside another)
- **Data states** — `LoadingState`, `EmptyState`, `ErrorState` (one place for the 401 / 403 / 503
  copy), `InlineError`, and `QueryBody`, which picks between them for a query it takes
  structurally (`QueryLike`), so no data library is imported
- **Navigation** — `NavigationMenu` (a `<nav>` of links, the current one marked; links only, so
  it is complete as server-rendered HTML)
- **Disclosure** — `Accordion` (sections that open and close; a closed panel stays in the DOM,
  hidden until found), `PreviewCard` (a link whose preview shows on hover or focus)
- **Layout** — `SidebarShell` (single-screen frame: sidebar rail at `lg`, a `Drawer` below it;
  owns the skip link and `<main>`), `PaneHeader` (the header row of a pane or a page: one height,
  one safe-area rule, one title shape) and `PaneToggle` (the one collapse glyph, a disclosure at
  every width), `SkipLink` (that link, for any other shell), `DockedSheet` (a
  sheet in the page's flow at the foot of a column, resting at snap points), `PageContainer` (page max-width + gutter, defined once),
  `PageHeader` (a page's `<h1>`, its one-line summary and its page-wide controls),
  `PageSection` (vertical rhythm preset), `StatGrid` (KPI tiles, capped at four
  across) and `StatTile` (one KPI: label, figure, context line), `ScrollRail` (horizontal overflow with an edge fade and arrow keys),
  `ChartFrame` (a figure whose height follows its width, via a render prop), `AppShell`,
  `SidePanel`, `Breadcrumbs`
- **Content** — `CodeBlock` (`<pre><code>` with a language label and a copy button), `CopyButton`
  (that button on its own: a glyph that copies `text`, and a polite "Copied" beside it),
  `MarkdownView` (see [Markdown](#markdown)), `TextLink`, `Thumbnail`, `Lightbox`, `Listings`,
  `Skeleton`, `DisclosureRow`
- **Data** — `DataTable` (+ `ColumnDef`, `ColumnRole`, `DataTableMobileMode`):
  sortable, with cards / summary / scroll mobile presentations
- **Forms** — `Input`, `InlineEdit` (a name edited in place, checked as it is typed), `Textarea` (auto-resizing), `Checkbox`, `Switch`,
  `RadioGroup` (+ `.Item`, `.Swatch`), `NumberField` (typed or stepped), `Meter` (a value in a
  range), `Slider` (range + tick marks), `ToggleGroup` (two-state buttons sharing one value),
  `SegmentedControl` (a `ToggleGroup` with exactly one selected), and the `Select` listbox
  compound (`SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem`,
  `SelectGroup`, `SelectGroupLabel`), portalled at `Z_LISTBOX`, and `Combobox` (searchable
  single-select for a long list: popover at `md` and up, `BottomSheet` below; a `field`, `icon`
  or `chip` trigger)
- **Overlays** — `Dialog`, `AlertDialog` (+ `Cancel`/`Action`), `Popover`,
  `Menu` (+ `CheckboxItem`, `SubMenu`, `Group`, `Label`, `Shortcut`), `ContextMenu`, `Tooltip`,
  `BottomSheet`, `Drawer` (modal side sheet), `FilterSheet` (sheet below `md`, popover above)
- **Navigation** — `Tabs`, `TabList`, `Tab`, `TabPanel`: controlled through
  `value`/`onValueChange` or uncontrolled through `defaultTab`; `keepMounted`
  holds a hidden panel's state
- **Feedback** — `ToastProvider` + `useToast`, over Base UI's toast — a
  persistent polite live region that never steals focus
- **Utilities** — `cn(...inputs)`, `useBreakpoint` + `BREAKPOINTS` (an SSR-safe
  `matchMedia` subscription, and a last resort), `useRouteFocus(key, mainId?)` and
  `useDocumentTitle(title, appName?)` (route effects that take a string, not a router), `downloadBlob` /
  `toFilenameStem`, the portal helpers and the z-index constants, `usePress` and
  `useHoldRepeat` (a hold, a tap, a drag, a stepper that repeats while held; their
  thresholds are `lib/press.ts`, which is also the `./press` entry)

`cn()` is `clsx` plus a customized `extendTailwindMerge` that registers this
project's OKLCH scale names (`primary`, `destructive`, `warning`, `info`,
`neutral` steps 1–12, plus `-foreground`/`-contrast`) into the color class
groups, so consumer `className` overrides win correctly.

## Development

```bash
pnpm --filter @workers/react-ui run test           # Vitest, happy-dom; pool is forks in CI, vmThreads locally
pnpm --filter @workers/react-ui run test:coverage  # With coverage thresholds
pnpm --filter @workers/react-ui run typecheck      # tsc --noEmit
```

**Never snapshot a class string.** Tailwind's output is not behaviour: a
reordered `cva` variant or a renamed token fails such a snapshot while nothing
a user can see has moved, and a component that renders the right classes in the
wrong place passes it. Assert the specific token the class string guarantees —
the variant's role token, the size's min-height class, the disabled-state class —
with `toHaveClass` or `toContain` on the substring, and keep the surrounding
tag/role/text assertions.

Tests live in `test/` and use Testing Library. The helpers every UI suite shares
(browser mocks, `installMatchMedia`, `installPortalRoot`, `routeFetch`) are in
`src/test-setup.ts`, exported as `@workers/react-ui/test-setup`. [`@lab/ui`](../../lab/ui/README.md) is where you iterate on a
component — every preview renders live with HMR against the real theme engine.

---

## Invariants and gotchas

### Quick Reference

| Item      | Value                                                                                                |
| --------- | ---------------------------------------------------------------------------------------------------- |
| Purpose   | Shared React UI primitives + `cn()` + OKLCH theme engine + design tokens + settings panel            |
| Build     | None, source-first. `exports` → `./src/index.ts` and the entries under [Entry points](#entry-points) |
| Consumers | Vite builds only (notes-app-worker, `@workers/client-runtime`, `@lab/ui`)                            |
| Tests     | Vitest + happy-dom, `pool: CI ? 'forks' : 'vmThreads'` (WSL2 vs CI isolation)                        |

---

### Rules

- **Never snapshot a class string** — the testing guidance under
  [Development](#development) says what to assert instead, and the one exception.
- **Dependency-closed**: components here may depend only on each other,
  `./lib/cn`, `./theme`, `@base-ui/react`, `class-variance-authority`, `clsx`,
  `tailwind-merge`, `lucide-react`, `katex` (imported only lazily, by
  `src/markdown/katex.ts`) and React. Never import from workers (router, auth,
  portal/z-index) and never from `@workers/shared`: the theme entry
  re-declares `ThemeMode`/`ColorHarmony` as local structurally-identical unions
  for this reason. An import from the main barrel reaches every consumer, and
  nothing in CI catches a heavy one: `scripts/oracles/check-bundle-size.sh` skips SPA workers.

- **Export everything from `src/index.ts`**: components, their CVA variant
  functions, and their prop types, except the subtrees that have their
  own entry (see [Entry points](#entry-points)).

  `settings` exports at two granularities, deliberately:
  **field controls** (`ThemeModeControl`, `PresetSwatches`, `ColorSliders`,
  `ThemeSlider`), for an app that owns its own layout; and **card sections**
  (`…Section`, `ThemePreview`), for one that wants the finished block. Every theme
  control in `settings` calls `useTheme()`, so none renders without a
  `ThemeProvider` above it; `SettingsLayout`, `SettingsPanel`, `SettingRow` and `TimeZoneSetting`
  frame any setting and read no theme. Composition stays app-side: one app's panel can be a plain
  `SettingRow` panel and another's a single header slot, and that difference is
  legitimate rather than something to paper over with a prop.

- **Styling contract**: Tailwind classes against the OKLCH / density / radius
  tokens. The static token CSS (`:root` fallbacks + shadcn aliases + the
  Tailwind v4 `@theme` map) lives at `src/styles/tokens.css`; runtime values are
  written by `applyTheme()`. Consumers import `app.css`, never `tokens.css`
  directly — see [Source-first](#source-first-no-build-step).

- **A narrower viewport never resolves to a taller row, and `DataTable` defaults
  to `mobile="summary"`.** Otherwise a phone is shown less data in more vertical
  space than a laptop: `cards` stacks every non-`detail` column with a label of
  its own while omitting every `detail` column with no disclosure at all. Two
  consequences bind anything changed here:
  - **A control that binds its height to `--density-row-height` must carry
    `min-h-11 md:min-h-0 pointer-coarse:min-h-11`.** Below `md` the tier is
    `compact` (32px), under WCAG 2.5.5's 44px target — which `lab/ui/audit.mjs`
    asserts at 390px, and which is a floor a density tier may not go under.
    `Button`, `Input`, `IconButton`, `Checkbox`, `SegmentedControl`, `Select`'s
    trigger and options, `Menu` items and `DataTable`'s summary row all do.
    min-height beats height, so the floor holds for touch and the density
    preference holds for a mouse.
  - **`mobile="cards"` is an opt-in, and it loses data.** It is right only where
    a record genuinely reads as a card and no column is marked `detail`.
    `summary` never drops a column — that invariant has its own tests.
  - **Every summary row is a subgrid of the one grid that holds the header
    row.** The tracks are set once, on the list, so a column's values line up
    under its label from record to record. A row laid out on its own sizes each
    cell to its own content: no two records align, and a long secondary squeezes
    the primary to a glyph. A cell wraps (`wrap-anywhere`) and never truncates.
    A clickable row's disclosure is the last track, a target of its own.

- **Theme state is shared; persistence _shape_ stays app-side.** The shared
  `ThemeProvider` owns state, the apply call, OS-follow, debounce, and sync
  orchestration. Each app injects a `ThemeStorageAdapter` (its localStorage key,
  serialization, and legacy migration) and, if it has a preferences API, a
  `ThemeSyncAdapter` (for example one that GETs and PUTs `/api/preferences`, where
  the app's `@workers/shared` Zod usage lives). Two things stay app-side and are not injectable: `@fontsource` font loading, and the
  per-app anti-FOUC boot script — a shared provider cannot inject it, so it
  must read exactly the key and shape the adapter writes.

  That script is **`public/theme-boot.js`, external, not inline**: the SPA CSP
  has no `'unsafe-inline'` in `script-src`, and `pnpm run spa-headers:check`
  fails the push if an inline `<script>` appears in any `index.html`. It is
  **generated**, by `pnpm run gen:app-icons` from the product's `themeStorage`
  in `@workers/product-manifest` (`app-icons:check` fails on a stale copy), and
  each app's `test/theme-boot.test.ts` runs it against what its adapter saves —
  so a changed `storageKey` or `persist` is a manifest edit plus a regenerate.

- **`applyTheme` writes `<meta name="theme-color">`, and there must be exactly
  one such tag with no `media` attribute.** `PAGE_BACKGROUND` in
  `src/theme/theme-color.ts` is the single definition of the page ground;
  `applyTheme` sets `--color-background` and the meta from the same read, so the
  mobile toolbar and the overscroll canvas cannot drift.

  The trap is the "helpful" light/dark `media` pair. The UA uses the first
  `theme-color` whose `media` matches, so with a pair a dark-mode user reads the
  second tag while every runtime update writes the first: the updates are silently dead,
  and the pair follows the OS while the app follows the user's explicit `mode`.
  A user on a light OS who picks dark in-app would get a white toolbar over a
  black app. `syncThemeColorMeta` strips `media` defensively.

  Each `theme-boot.js` restates `PAGE_BACKGROUND.dark` because it runs before
  any module loads; it is rendered from this constant, and
  `pnpm run app-icons:check` fails when a copy no longer matches.

- **Files' entries go through the app's history, a `FileHistory`** the app passes in, never
  `window.history.pushState`: TanStack Router reads a raw entry's pop as a jump of no known length.
  Each entry carries what every layer opened there (`__files`, by scope), so a move is read off the
  entry landed on and one that changes nothing a layer opened is left to its own. Back passes over
  an entry whose closing shows nothing, as a folder in a closed drawer, and forward onto an item
  since deleted returns to the entry before: no press is dead. Only a reader's press pushes.
- **Keep `pool: process.env.CI ? 'forks' : 'vmThreads'`** in `vitest.config.ts`.
  Forks and threads pools flake on this WSL2 devcontainer, but vmThreads shares
  the external-module cache across test files in a worker, so module state leaks
  between files and CI goes red. Local gets vmThreads, CI gets properly-isolated
  forks.
- Coverage thresholds live in `vitest.config.ts`.

---

### ErrorBoundary

`src/components/ErrorBoundary.tsx` is the root boundary for a SPA to mount, and
the only fallback there is: TanStack Router installs a catch boundary only
when a route sets `errorComponent`, and without a root boundary a render throw
unmounts the whole tree and leaves a blank page recorded nowhere.

**Reporting is a prop, not an import.** `onError` is where the SPAs pass
`reportClientError` from `@workers/client-runtime/errors`. Keeping it injected is
what stops this package growing a transport (see the dependency-closed rule
above) and lets a test assert what would have been reported with no network stub.

**The load-bearing property is that a throwing reporter cannot blank the page.**
`onError` fires during React's own error handling, so a throw there escalates
past this boundary, the failure the component exists to prevent.
`componentDidCatch` wraps the call; `test/ErrorBoundary.test.tsx` pins it.

It renders `error.message` and never the stack: a stack can carry a filesystem
path or a query string, and this renders on a user's screen.

### Markdown

`src/markdown/` renders untrusted markdown as React: `MarkdownView` draws it, and
`parseBlocks` / `parseInline` (with `safeHref`) are the parsers it draws from. A `:::` directive
parses, but no directive kind is registered, so one renders as nothing.

- **The XSS invariant is the whole design**: never `dangerouslySetInnerHTML`,
  never a DOM node built from a string, and no parsed value in any attribute
  except a scheme-checked `href`. Everything is React children, so source markup
  renders as visible text. A `no-restricted-syntax` block in `eslint.config.js`
  bars both here, and `test/markdown/markdown-xss.test.tsx` runs a payload
  battery against it.
- **`Math.tsx` is the one exception, by name**: KaTeX's only output is an HTML
  string, so this island injects `katex.renderToString` with `trust: false`,
  which refuses `\href`, `\url`, `\includegraphics` and `\html*` and escapes all
  other source. The lint block exempts that file alone, and the XSS battery runs
  hostile TeX through it. Never pass `trust: true`, and never widen the exemption.
- **Math is Pandoc's `$` rule**, since KaTeX has none: `$` opens before a
  non-space and closes after one, never before a digit, so `$5 and $10` stays a
  price; `\$` is a literal dollar. `$$…$$`, a tight `\(…\)` and `\[`/`\]` fence
  lines are math too; with `literalDollar` (a person's message) only a tight
  `$$x$$` and fence lines are. KaTeX and its CSS are one chunk (`katex.ts`), so
  an app without math pays nothing; raw TeX shows until it loads or fails. A
  wide inline formula wraps.
- **Bold, italic and struck text read code, math and links inside**, in the
  line's math mode, and wikilinks when on. One level deep: emphasis inside
  emphasis stays text, so delimiters never compose further.
- **No markdown library, on purpose.** `marked`/`markdown-it` return HTML, which
  needs `dangerouslySetInnerHTML` and a sanitizer; `react-markdown` puts
  unified/remark/micromark in every SPA bundle that renders markdown.
- `parseBlocks`/`parseInline` return **data, not JSX**, so the branch-dense half
  is tested in `node` and holds the branch threshold.
- An unterminated ``` fence, `:::` directive or `$$` block consumes to end of
  input: streamed text reaches the renderer half-received on nearly every chunk. A `$$` block shows as its text until it closes.
- A fenced block is `CodeBlock`, with its copy button.
- **A table scrolls in its own box and breaks cells between words only**
  (`[overflow-wrap:normal]`), so a host's `overflow-wrap: anywhere` cannot shrink
  it to a letter a line.
- Images are never rendered: an image URL in untrusted text is a beacon, so it renders as text.

### Downloads

`src/lib/download.ts` is the one way this repo saves a file from the browser:

```tsx
import { downloadBlob, toFilenameStem } from '@workers/react-ui';

downloadBlob(new Blob([csv], { type: 'text/csv' }), `${toFilenameStem(title, 'export')}.csv`);
```

`downloadBlob` appends the anchor before clicking (some browsers ignore a click
on a detached one) and defers `revokeObjectURL` by a macrotask (revoking
synchronously races the browser's read and fails for large files).
`toFilenameStem` lowercases, hyphenates, strips characters no filesystem
accepts, and falls back rather than yielding a bare extension.

It is not in `@workers/shared`: this is
DOM-only, and shared drags `hono`/`better-auth` into every SPA bundle. To fetch
a file under the SPA's credential/CSRF contract use `requestBlob` from
`@workers/client-runtime/api` — never a plain `<a href>`, because those
endpoints return JSON on failure and a link navigates the browser onto it. This
package cannot import client-runtime without a cycle. Bytes-to-disk here,
network there.

### Overlays and the z-index contract

`BottomSheet`, `Drawer`, the overlays (`Dialog`, `AlertDialog`, `Popover`, `Menu`,
`Tooltip`, `ConfirmButton`), the form primitives (`Select`, `Textarea`,
`Checkbox`, `Switch`, `Slider`, `Collapsible`, `Separator`, `Kbd`), the portal
helpers (`getPortalContainer` / `getPortalContainerRef` in `lib/portal.ts`), and
the z-index contract (`Z_DIALOG` / `Z_POPOVER` / `Z_TOOLTIP` / `Z_LISTBOX` in
`lib/z-index.ts`; `Z_LISTBOX` is the topmost value so an open `Select` listbox
clears the modal stack even when opened from inside a dialog/modal) are all
imported from `@workers/react-ui`. Overlays portal via `getPortalContainerRef()`
and stamp one of those z-index constants as an inline style.
