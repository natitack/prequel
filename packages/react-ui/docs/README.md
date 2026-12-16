# Design System (`@workers/react-ui`)

The single source of truth for theming, styling, responsive design, and shared
components across every frontend app in this monorepo. Today that is
[notes-app-worker](../../../workers/notes-app-worker/), the notes SPA, which consumes
`@workers/react-ui` (components + OKLCH theme engine + design tokens); a new product's SPA
consumes it the same way.

> The package **contract, API surface and invariants** are in the package
> [README.md](../README.md). These `docs/` files are the narrative
> design-system guides.

---

## Working on this package

```bash
pnpm --filter @lab/ui dev      # http://localhost:5198
```

**The [design lab](../../../lab/ui/README.md) is the way to iterate on react-ui**,
and the way to draft a new screen before it becomes product code. Every component
and every story renders live with HMR against the real theme engine, with the
settings components below as a theme drawer, and alt-clicking any element copies
its `file:line`.

Two rules the lab enforces rather than suggests: `pnpm run preview-coverage:check`
fails if a component here has no preview, and `pnpm run tokens:check` covers the
lab's previews and screens, so a draft violating the design language fails at the
push that introduces it.

---

## Guides

| Doc                                        | Covers                                                                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [DESIGN-LANGUAGE.md](./DESIGN-LANGUAGE.md) | **Read first.** The nine rules: radius, borders, elevation, surfaces, motion, focus, semantics, type, secondary accent                        |
| [THEMING.md](./THEMING.md)                 | OKLCH color engine, 12-step scales, contrast utilities, dark mode, presets                                                                    |
| [STYLING.md](./STYLING.md)                 | Tailwind v4 conventions, component patterns, states, spacing, z-index                                                                         |
| [RESPONSIVE.md](./RESPONSIVE.md)           | Breakpoints, responsive typography, touch targets, mobile-first layout                                                                        |
| [COMPOSING.md](./COMPOSING.md)             | **Building a screen out of the system**: which class to type, which prop is named what, and the API traps that produce a visibly wrong render |
| [COMPONENTS.md](./COMPONENTS.md)           | Component inventory, Base UI wrapping conventions, CVA variant authoring (`variant`/`size`/`color`, `cn()`)                                   |

---

## What lives where

**Shared — in `@workers/react-ui`** (import from the package):

| Concern                       | Location                                                                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme engine                  | `@workers/react-ui/theme` → `src/theme/{oklch,index,presets,signature}.ts`                                                                      |
| Design tokens CSS             | `@workers/react-ui/styles/tokens.css` + `app.css` (`src/styles/`)                                                                               |
| Components                    | `@workers/react-ui` → `src/components/` (Button, Card, Alert, Spinner, Badge, DataTable, Tabs, Input, SegmentedControl, BottomSheet)            |
| Markdown                      | `MarkdownView`, `parseBlocks`, `parseInline` (`src/markdown/`)                                                                                  |
| Utilities                     | `cn()`, portal helpers (`src/lib/`)                                                                                                             |
| Theme provider/hooks          | `@workers/react-ui/theme` → `ThemeProvider` / `useTheme` / `useThemeSignature` / `bootTheme` + adapters (`src/theme/{provider.tsx,adapter.ts}`) |
| Responsive typography classes | `.text-display` / `.text-heading` / `.text-subheading` in `src/styles/app.css`                                                                  |

**Per-app, not shared** (each app has its own):

| Concern                          | Where it lives per app                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Storage/sync adapter + picker UI | each app's `lib/theme*` adapter (plus a server-sync adapter where it has one) and its settings UI; the anti-FOUC `public/theme-boot.js` |
| `@fontsource` loading            | each app imports Plex statically in `main.tsx` (no picker)                                                                              |

The overlay and form primitives (Dialog, AlertDialog, Popover, Menu, Tooltip,
Select, Textarea, Checkbox, Switch, Slider, Collapsible, Separator, Kbd,
ConfirmButton) live in this package, not in an app. Import them from
`@workers/react-ui`.

---

## How an app wires this up

Each app's entry CSS (`src/index.css`) imports Tailwind, then the shared entry:

```css
@import 'tailwindcss';
@import '@workers/react-ui/styles/app.css'; /* tokens + package-relative @source */
```

`app.css` pulls in `tokens.css` (`:root` fallbacks + shadcn aliases + the
design-language tokens + the Tailwind v4 `@theme` map) and a package-relative
`@source '../'` so Tailwind v4 scans this package's components (it does not
follow package symlinks). Runtime color/density/radius/type values are written
onto `document.documentElement` by `applyTheme()` from `@workers/react-ui/theme`.

Each app also imports the Plex faces at its entry point
([rule 8](./DESIGN-LANGUAGE.md#8-numbers-get-a-numeric-ramp)):

```ts
import '@fontsource-variable/ibm-plex-sans/wght.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
```

---

## Known gaps

The shared `ThemeProvider` and every overlay and form primitive live in this package. What
remains is optional:

- **Base UI subcomponents not yet wrapped**, because nothing needs them yet:
  `PopoverAnchor`, `Dialog`/`AlertDialog` `Trigger`, and `Slider`
  `orientation="vertical"` (Base UI supports it; it needs visual verification).
- **`FilterSheet`'s popover trigger is announced twice.** It does not yet forward a single child
  to Base UI's `render` prop the way `Menu.Trigger` does.
- **`ChartFrame`'s tick budget is advisory.** It computes the right x-axis tick
  count for the width it measured; using it is up to whatever the render prop draws.
- **Fold the duplicated `body` base rules** (font-family/background) into
  `app.css`. `--font-sans` has a static value in `tokens.css`, so an app's inline
  `var(--font-sans, ui-sans-serif, …)` fallback list is dead code rather than the thing
  selecting the face.
