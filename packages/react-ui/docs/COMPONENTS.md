# UI Components

## Overview

This design system's **shared primitives** live in the `@workers/react-ui` package (`packages/react-ui/src/components/`) and are consumed by every frontend app (today notes-app-worker), which imports them from `@workers/react-ui` directly. Most components are built on **[Base UI](https://base-ui.com)** headless primitives with **Tailwind CSS** styling using the project's [OKLCH color system](THEMING.md).

**Before creating a new component**: Check if [Base UI has a component](https://base-ui.com/react/components) that provides the behavior you need. If it does, create a styled wrapper following the patterns below.

---

## Component Inventory

Every component below is imported from `@workers/react-ui`, except the ones under
`src/settings/` and `src/files/`, which come from `@workers/react-ui/settings`
and `@workers/react-ui/files`.

| Component            | Base UI                         | Source                                                  | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Button**           | `button`                        | `packages/react-ui/src/components/Button.tsx`           | Primary interactive button with variants, colors, sizes, icons, loading; `render={<Link />}` draws it on a link, which keeps its href and semantics                                                                                                                                                                                                                                                                                                                                                           |
| **Input**            | `input`                         | `packages/react-ui/src/components/Input.tsx`            | Text input with scale variants and validation styles                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Dialog**           | `dialog`                        | `packages/react-ui/src/components/Dialog.tsx`           | Modal dialog with Header/Body/Footer compound pattern                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **AlertDialog**      | `alert-dialog`                  | `packages/react-ui/src/components/AlertDialog.tsx`      | Confirmation dialog for destructive actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Tooltip**          | `tooltip`                       | `packages/react-ui/src/components/Tooltip.tsx`          | Hover/focus tooltip with keyboard shortcut display                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Popover**          | `popover`                       | `packages/react-ui/src/components/Popover.tsx`          | Controlled overlay with auto-positioning                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Menu**             | `menu`                          | `packages/react-ui/src/components/Menu.tsx`             | Dropdown menu with items, separators, radio groups                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **ContextMenu**      | `context-menu`                  | `packages/react-ui/src/components/ContextMenu.tsx`      | The menu a right-click, the menu key or a long press opens over an area: `Trigger` and `Content`, holding `Menu`'s own items, so one list serves it and a "⋯" `Menu`; first used by `FileTree`                                                                                                                                                                                                                                                                                                                |
| **Tabs**             | `tabs`                          | `packages/react-ui/src/components/Tabs.tsx`             | Tab navigation (Tabs/TabList/Tab/TabPanel); controlled via `value`/`onValueChange` or uncontrolled via `defaultTab`; `keepMounted` keeps a hidden panel's state; `keepLayout` its box too                                                                                                                                                                                                                                                                                                                     |
| **BottomSheet**      | `drawer`                        | `packages/react-ui/src/components/BottomSheet.tsx`      | Mobile slide-up sheet with swipe-to-dismiss; the sheet itself takes focus on open unless `initialFocus` names an element; `closeLabel` names the close control                                                                                                                                                                                                                                                                                                                                                |
| **Drawer**           | `drawer`                        | `packages/react-ui/src/components/Drawer.tsx`           | Modal side sheet on an inline edge (`side`), full dynamic-viewport height, swipe-to-dismiss; `title` is required and `hideTitle` hides it visually; `header` draws in its place and `title` stays the name. Its header is `PaneHeader`'s variants and its close glyph is `paneCollapseIcon(side)` — a pane collapses to the edge it is anchored to. `surface` picks `page` or `chrome`, `closeLabel` names the close control                                                                                  |
| **ToastProvider**    | `toast`                         | `packages/react-ui/src/components/ToastProvider.tsx`    | Transient notifications: wrap the app root, then call `useToast()`. `useToast()` outside a provider THROWS — there is no silent fallback. Variants `accent`/`warning`/`error` (no `success`); `title` required                                                                                                                                                                                                                                                                                                |
| **Checkbox**         | `checkbox`                      | `packages/react-ui/src/components/Checkbox.tsx`         | Checkbox with label and indeterminate support                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Switch**           | `switch`                        | `packages/react-ui/src/components/Switch.tsx`           | Toggle switch for on/off settings; the track keeps its size and the hit target is 44px for touch                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Slider**           | `slider`                        | `packages/react-ui/src/components/Slider.tsx`           | Range slider with custom track styling                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Collapsible**      | `collapsible`                   | `packages/react-ui/src/components/Collapsible.tsx`      | Expandable/collapsible section                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **DisclosureCard**   | `collapsible`                   | `packages/react-ui/src/components/DisclosureCard.tsx`   | Boxed disclosure: chevron, icon, label, badge, and a one-line preview while closed; `nested` drops the box                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Separator**        | `separator`                     | `packages/react-ui/src/components/Separator.tsx`        | Visual divider with ARIA semantics                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **NavigationMenu**   | `navigation-menu`               | `packages/react-ui/src/components/NavigationMenu.tsx`   | Row of navigation links in a `<nav>` landmark (`NavigationMenu` + `NavigationMenu.Link`, `current` marks the page); links only, so complete as static HTML                                                                                                                                                                                                                                                                                                                                                    |
| **TextLink**         | —                               | `packages/react-ui/src/components/TextLink.tsx`         | Underlined anchor for navigation, changing colour once visited; `textLinkVariants()` gives a router `Link` the same look, which keeps its colour                                                                                                                                                                                                                                                                                                                                                              |
| **SettingsLayout**   | —                               | `packages/react-ui/src/settings/SettingsLayout.tsx`     | Settings split into sub-pages: a side nav beside the section from `md`. Below it, with `renderSection` every section is drawn on one page under its heading (an address naming one scrolls there); without it, an index then a section with a way back named "All settings" (`backLabel`)                                                                                                                                                                                                                     |
| **PreviewCard**      | `preview-card`                  | `packages/react-ui/src/components/PreviewCard.tsx`      | A link whose preview shows on hover or focus (`preview` prop); the trigger is a real `<a href>`, so it works with no script                                                                                                                                                                                                                                                                                                                                                                                   |
| **Accordion**        | `accordion`                     | `packages/react-ui/src/components/Accordion.tsx`        | Sections that open and close (`Accordion` + `.Item` / `.Trigger` / `.Panel`); closed panels stay in the DOM, hidden until found                                                                                                                                                                                                                                                                                                                                                                               |
| **ToggleGroup**      | `toggle-group`, `toggle`        | `packages/react-ui/src/components/ToggleGroup.tsx`      | Two-state buttons sharing one value (`ToggleGroup` + `.Item`, `multiple` for several); one Tab stop entered at the pressed item, arrow keys within. `SegmentedControl` renders through it                                                                                                                                                                                                                                                                                                                     |
| **Select**           | `select`                        | `packages/react-ui/src/components/Select.tsx`           | Listbox select (portalled popup, keyboard nav, type-ahead) with a compound API                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Textarea**         | `field` (`Field.Control`)       | `packages/react-ui/src/components/Textarea.tsx`         | Multi-line text input; inside a `SettingRow` or any `Field`, the label names it and the description describes it. Outside one it is a plain `<textarea>`                                                                                                                                                                                                                                                                                                                                                      |
| **Card**             | —                               | `packages/react-ui/src/components/Card.tsx`             | Content container with Header/Body/Footer                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Alert**            | —                               | `packages/react-ui/src/components/Alert.tsx`            | Inline alert banner (info/warning/error/draft); `onDismiss` adds a close button, `role="status"` announces politely                                                                                                                                                                                                                                                                                                                                                                                           |
| **Badge**            | —                               | `packages/react-ui/src/components/Badge.tsx`            | Status indicator (solid/outline/dot variants)                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Spinner**          | —                               | `packages/react-ui/src/components/Spinner.tsx`          | Loading indicator                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **DataTable**        | —                               | `packages/react-ui/src/components/DataTable.tsx`        | Sortable table; three mobile presentations (cards / summary / scroll)                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Listings**         | —                               | `packages/react-ui/src/components/Listings.tsx`         | Things to buy, book or visit: one card each, a stretched link, optional thumbnail, price and facts                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Thumbnail**        | —                               | `packages/react-ui/src/components/Thumbnail.tsx`        | A picture in a frame the caller sizes: lazy, a glyph when it will not load, and a button with `onClick`                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Lightbox**         | —                               | `packages/react-ui/src/components/Lightbox.tsx`         | A picture, or whatever replaces it, opened in a window with a margin on every side, never the whole screen, its actions under it. Given `onPrevious` or `onNext` it is a gallery: buttons, arrow keys and a swipe. `Lightbox.Picture` sizes a picture for it, over a small copy.                                                                                                                                                                                                                              |
| **Breadcrumbs**      | —                               | `packages/react-ui/src/components/Breadcrumbs.tsx`      | Where something sits, each step above it a button; past `maxItems` the middle folds into a menu                                                                                                                                                                                                                                                                                                                                                                                                               |
| **DisclosureRow**    | —                               | `packages/react-ui/src/components/DisclosureRow.tsx`    | A section that is one line until asked for: its name, what it comes to, and a chevron                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Kbd**              | —                               | `packages/react-ui/src/components/Kbd.tsx`              | Keyboard shortcut display                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **ConfirmButton**    | —                               | `packages/react-ui/src/components/ConfirmButton.tsx`    | Two-step inline confirmation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **PageContainer**    | —                               | `packages/react-ui/src/components/PageContainer.tsx`    | Page max-width + gutter, defined once for app bar, banner and content                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **PageSection**      | —                               | `packages/react-ui/src/components/PageSection.tsx`      | Vertical rhythm preset, with `as` for the landmark                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **StatGrid**         | —                               | `packages/react-ui/src/components/StatGrid.tsx`         | KPI tile grid: two across, four at `md`, capped                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **ScrollRail**       | —                               | `packages/react-ui/src/components/ScrollRail.tsx`       | Horizontal overflow with an edge fade, snap and arrow-key scrolling `controls` adds previous and next buttons for a pointer that hovers.                                                                                                                                                                                                                                                                                                                                                                      |
| **ChartFrame**       | —                               | `packages/react-ui/src/components/ChartFrame.tsx`       | Height follows width by ratio; reports a tick/bar budget (render prop)                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **IconButton**       | —                               | `packages/react-ui/src/components/IconButton.tsx`       | Square icon-only button with a required label and the 44px touch floor; `text` adds words beside the glyph from `md` up; `render` makes it a link                                                                                                                                                                                                                                                                                                                                                             |
| **FilterSheet**      | `drawer` + `popover` (composed) | `packages/react-ui/src/components/FilterSheet.tsx`      | One trigger, two presentations: sheet below `md`, popover above                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Combobox**         | `combobox` (+ `BottomSheet`)    | `packages/react-ui/src/components/Combobox.tsx`         | Searchable single-select for a list too long for `Select`, rows through `renderItem`; popover from `md`, `BottomSheet` below; a touch open leaves the search unfocused, a mouse or keyboard open focuses it; `trigger="icon"` is a chevron for a value beside it, `trigger="chip"` a `Chip`; `footer` is a row under the list about the selected item, which an empty query leaves standing; `isItemDisabled` lists a row that cannot be picked; `finalFocus` says where focus goes on close                  |
| **CodeBlock**        | —                               | `packages/react-ui/src/components/CodeBlock.tsx`        | `<pre><code>` with an optional language label and a copy button; long lines scroll inside the block, or fold with `wrap`                                                                                                                                                                                                                                                                                                                                                                                      |
| **CopyButton**       | —                               | `packages/react-ui/src/components/CopyButton.tsx`       | A ghost `IconButton` that copies `text`, then says "Copied" in a polite status beside it for two seconds; claims nothing when the clipboard refuses. `statusPosition` puts the word before or after the glyph; the root carries `data-copied` meanwhile                                                                                                                                                                                                                                                       |
| **Chip**             | —                               | `packages/react-ui/src/components/Chip.tsx`             | A pill button for a row of small choices: `pressed` makes it a toggle (`aria-pressed`, the selected surface, the strong edge, and a check unless it has a glyph), `chevron` a menu or list trigger (`'md'` from `md` up); takes a `ref`, so it can be `Menu.Trigger`'s child; `trailing`, such as a count, follows the words outside their truncation; 44px for touch, where `sm` draws a 32px face inside the 44px button                                                                                    |
| **SearchField**      | —                               | `packages/react-ui/src/components/SearchField.tsx`      | A search box: the glyph inside the field, a clear button once there is text, Escape clears and then passes on; `Combobox`'s search is built from its variants                                                                                                                                                                                                                                                                                                                                                 |
| **DockedSheet**      | —                               | `packages/react-ui/src/components/DockedSheet.tsx`      | A sheet in the page's flow at the foot of a column, resting at snap points: content revealed a step at a time (`.Reveal at`), then a `free` height a drag sets. A drag moves it as one pane. The handle is a window-splitter separator: drag, Enter, arrows, Home, End                                                                                                                                                                                                                                        |
| **InlineEdit**       | —                               | `packages/react-ui/src/components/InlineEdit.tsx`       | A name edited where it is drawn: focused and selected on mount, Enter or blur commits, Escape cancels, an empty or unchanged name commits nothing; `actions` adds Save and Cancel, and blur then commits nothing; `select="stem"` selects a file's name up to its extension; `validate` says why a draft cannot be taken, under the field as it is typed                                                                                                                                                      |
| **SidebarShell**     | `drawer` (composed)             | `packages/react-ui/src/components/SidebarShell.tsx`     | Single-screen app frame: a sidebar rail at `lg`, the same sidebar in a `Drawer` below it; owns the skip link and the one `<main>`. `onCollapsedChange` gives the rail a header row with one collapse control and `sidebarHeader` draws in it and in the drawer's header row (a name or a place switcher), never `sidebarLabel`, which stays the region's name; `collapsed` unmounts the rail rather than narrowing it, and `useSidebarRailShown` says whether it is there                                     |
| **SidePanel**        | `drawer` (composed)             | `packages/react-ui/src/components/SidePanel.tsx`        | A panel beside the main column: docked into the page from `dockAt` (`lg`), the same node in an end-side `Drawer` below it. Its header is a `PaneHeader` with the `PaneToggle` that hides it; `hideTitle`, `headerLeading` and `headerTrailing` fill that row, and `header` takes the title's place docked or as a drawer; `flush` leaves the body unpadded and unscrolled, for content with a scroller of its own                                                                                             |
| **PaneHeader**       | —                               | `packages/react-ui/src/components/PaneHeader.tsx`       | The header row of a pane or a page: one min-height, one safe-area rule, one title shape. `level` picks `h1` or `h2`, `titleLines` truncates or clamps, `loading` stands a `Skeleton` in the title's place, `topInset="none"` is for a surface that already paid the inset, and `titleClassName` is the heading's own classes — an alignment only the pane can choose, such as a title centred between two equal edge slots. Its variants are exported because `Drawer` must render Base UI's own `Title` node |
| **PaneToggle**       | —                               | `packages/react-ui/src/components/PaneToggle.tsx`       | The one collapse glyph in the repo: an `IconButton` with `aria-expanded` and `aria-controls`, named "Hide …" / "Show …" from `paneLabel`. `side` picks the glyph (`paneCollapseIcon` / `paneExpandIcon`), and `rtl:-scale-x-100` mirrors it rather than a second icon table                                                                                                                                                                                                                                   |
| **SkipLink**         | —                               | `packages/react-ui/src/components/SkipLink.tsx`         | The page's first Tab stop: a link to the main region, off screen until focused. `SidebarShell` renders its own                                                                                                                                                                                                                                                                                                                                                                                                |
| **QueryBody**        | —                               | `packages/react-ui/src/components/DataStates.tsx`       | Picks loading, error, empty or loaded for a query it takes structurally. With `LoadingState`, `EmptyState`, `ErrorState` (`status` holds the 401 / 403 / 503 copy, `maintenance` its own) and `InlineError`: what a data surface shows with no data                                                                                                                                                                                                                                                           |
| **SectionCard**      | —                               | `packages/react-ui/src/components/SectionCard.tsx`      | A titled section of a page: a `Card` with a heading (`headingLevel`), a description, an action and `info` (caveats behind an ⓘ)                                                                                                                                                                                                                                                                                                                                                                               |
| **InfoTip**          | Popover                         | `packages/react-ui/src/components/InfoTip.tsx`          | The ⓘ beside a heading: a 44px `IconButton` opening a popover of caveats, selectable text                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **ToneBadge**        | —                               | `packages/react-ui/src/components/ToneBadge.tsx`        | A status word in one of five tones (`ok` quiet, `warn`/`bad`/`active` dotted, `unknown` outlined)                                                                                                                                                                                                                                                                                                                                                                                                             |
| **HistoryStrip**     | —                               | `packages/react-ui/src/components/HistoryStrip.tsx`     | A row of status cells, oldest first, for a table cell; a `null` cell is hollow, never ok                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **PageHeader**       | —                               | `packages/react-ui/src/components/PageHeader.tsx`       | A page's `<h1>`, a one-line summary and page-wide controls                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **NumberField**      | `number-field`                  | `packages/react-ui/src/components/NumberField.tsx`      | A number typed or stepped: an input between − and + (44px for touch), arrow keys, `min` / `max` / `step` / `format`; save from `onValueCommitted`. Left empty or unparseable it shows `value` again (`allowEmpty` makes empty `null`); out of range it shows the clamped value                                                                                                                                                                                                                                |
| **Meter**            | `meter`                         | `packages/react-ui/src/components/Meter.tsx`            | A measurement inside a known range. `valueText` is shown and read out and carries the status; `tone` only paints the fill                                                                                                                                                                                                                                                                                                                                                                                     |
| **RadioGroup**       | `radio-group`, `radio`          | `packages/react-ui/src/components/RadioGroup.tsx`       | One choice from a few (`RadioGroup` + `.Item`, or `.Swatch` for a choice that is drawn); one Tab stop, arrow keys move and select                                                                                                                                                                                                                                                                                                                                                                             |
| **SettingRow**       | `field`                         | `packages/react-ui/src/settings/SettingRow.tsx`         | One setting: label, description and control. The `Field` context names and describes the control it holds; `aside` ends the description's line outside it; `inline` wraps below `sm`, `stacked` always stacks. From `@workers/react-ui/settings`                                                                                                                                                                                                                                                              |
| **SettingsPanel**    | —                               | `packages/react-ui/src/settings/SettingsPanel.tsx`      | A subtle card of divided `SettingRow`s with an optional title, description, icon and action; `tone="destructive"` for a panel that removes something. `SettingsCard` adds its one reset. From `@workers/react-ui/settings`                                                                                                                                                                                                                                                                                    |
| **SelectionToolbar** | —                               | `packages/react-ui/src/components/SelectionToolbar.tsx` | The bar a list shows while a selection is live: the count worded from `noun`, in a polite live region, the cancel control first, and the `actions` at the end of one row that wraps, beside the status where they fit. `count === 0` with no `status` renders nothing, so an empty set means "not in selection mode" in the view as well as in the reducer                                                                                                                                                    |

`@workers/react-ui/settings` also exports **TimeZoneSetting** (`packages/react-ui/src/settings/TimeZoneSetting.tsx`): a controlled IANA time zone picker over a `Combobox`, where `detected` marks the device's zone and `timeZoneToAdopt` is the rule for writing it back.

The shared package also exports **SegmentedControl** (a horizontal control for switching between mutually-exclusive options — a `ToggleGroup` that always has exactly one selected), plus the `cn()` class-merge helper, the portal helpers (`getPortalContainer`, `getPortalContainerRef`), the `useToast()` hook and its `ToastOptions` type (neither gets a generated `.d.ts` — discovery keeps only PascalCase value exports, so this table is where they are documented) and the `useBreakpoint` hook (an SSR-safe `matchMedia` subscription — see [RESPONSIVE.md](./RESPONSIVE.md#usebreakpoint--css-first-this-last), it is deliberately a last resort) — all imported from `@workers/react-ui`.

### Gesture hooks

A press is decided from numbers alone, so the arithmetic is pure in
`packages/react-ui/src/lib/press.ts` (`HOLD_MS`, `MOVE_TOLERANCE_PX`,
`REPEAT_START_MS`, `REPEAT_FLOOR_MS`, `nextRepeatDelay`, `beginPress`,
`exceedsTolerance`, `releaseOutcome`) and the hooks below are the DOM binding over
it. That module is also the `@workers/react-ui/press` entry, which a Playwright
spec or a plain-node script imports to read a threshold without pulling the React
barrel behind it — so no test can assert a number the app does not use.

| Hook              | Source                                         | Purpose                                                                                                                                                                                                                                                                         |
| ----------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **usePress**      | `packages/react-ui/src/hooks/usePress.ts`      | Pointer events → a hold, a tap, a drag and a drag end, returned as a handler bag plus the `touch-action` the `axis` needs. Also binds `onClick`, so `Enter` and `Space` tap and a mouse press does not fire twice; correctness never depends on `setPointerCapture` retargeting |
| **useHoldRepeat** | `packages/react-ui/src/hooks/useHoldRepeat.ts` | A stepper that repeats, faster, while it is held: one step on press, then the `nextRepeatDelay` ramp to the floor, stopped by pointerup, pointerleave or pointercancel. A keyboard activation steps exactly once                                                                |

### Not yet wrapped

Base UI components with no wrapper here, and why. `Field`, `NumberField`, `Meter`
and `Radio` are wrapped: see `SettingRow`, `NumberField`, `Meter` and `RadioGroup`
above.

| Base UI                                                                 | Status                    |
| ----------------------------------------------------------------------- | ------------------------- |
| `fieldset`, `progress`, `checkbox-group`, `toolbar`                     | Later: no consumer yet    |
| `form`, `autocomplete`, `scroll-area`, `avatar`, `menubar`, `otp-field` | No fit for a product here |

Wrap one from the first row in the change that brings its first consumer, so the
wrapper is shaped by a real call site.

---

## Decision Tree: When to Use Base UI

```
Need an interactive UI component?
  │
  ├── Does Base UI have it? (https://base-ui.com/react/components)
  │   ├── YES → Create a styled wrapper (shared → packages/react-ui/src/components/, or app-local)
  │   └── NO  → Build custom component with Tailwind
  │
  ├── Is it a form control? (checkbox, switch, slider, select)
  │   ├── Base UI version → Better accessibility, keyboard nav
  │   └── Native HTML → Better mobile UX (platform pickers)
  │
  └── Is it an overlay? (dialog, popover, menu, drawer)
      └── ALWAYS use Base UI → Focus trapping, portals, positioning
```

**Always use Base UI for**: Overlays (dialogs, popovers, menus, drawers), tooltips, tabs, collapsible sections, switches, checkboxes, radio groups, sliders, number steppers, meters.

**Keep native HTML for**: Simple inputs. `Textarea` renders through Base UI's `Field.Control`, so a `SettingRow` names it, and is still a plain `<textarea>` outside a `Field`. (`Select` was a native `<select>` until the Wave 3 B9 parity build-out; it is now a Base UI listbox — see the inventory above.)

**No Base UI needed for**: Cards, alerts, badges, spinners, tables, static display components.

---

## Wrapping Pattern

All Base UI wrappers follow this pattern (reference: `Button`, `packages/react-ui/src/components/Button.tsx`; `Dialog`, `packages/react-ui/src/components/Dialog.tsx`):

### 1. Import with alias

```typescript
import { ComponentName as BaseComponentName } from '@base-ui/react/component-name';
```

### 2. Define semantic types

```typescript
type MyVariant = 'solid' | 'outline' | 'ghost';
type MySize = 'sm' | 'md' | 'lg';
```

### 3. Define style matrices

```typescript
const variantStyles: Record<MyVariant, string> = {
  solid: 'bg-primary-9 text-primary-foreground',
  outline: 'border border-primary-7 text-primary-11',
  ghost: 'text-primary-11 hover:bg-primary-3',
};
```

### 4. Build the component

```typescript
interface MyComponentProps {
  variant?: MyVariant;
  children: ReactNode;
  className?: string;
}

export function MyComponent({ variant = 'solid', className = '', ...props }: MyComponentProps) {
  const combinedClass = [baseStyles, variantStyles[variant], className].filter(Boolean).join(' ');
  return <BaseComponentName className={combinedClass} {...props} />;
}
```

### 5. Export types explicitly

```typescript
export type { MyComponentProps, MyVariant };
```

### Compound Components

For components with subparts (Dialog, Menu, Collapsible, AlertDialog):

```typescript
interface MyComponent {
  (props: RootProps): JSX.Element;
  Header: typeof MyHeader;
  Body: typeof MyBody;
}

function MyComponentRoot(props: RootProps) { ... }

export const MyComponent = MyComponentRoot as unknown as MyComponent;
MyComponent.Header = MyHeader;
MyComponent.Body = MyBody;
```

---

## Styling Conventions

### Colors and touch targets

Colour comes from the [12-step scales](THEMING.md#color-system): the step carries the meaning. For
the neutral scale, prefer the **named roles** over raw steps — the surface ladder
(`bg-surface-page` / `-chrome` / `-control`) and the two border roles
(`border-border-structural` / `-interactive`), [rules 2 and
4](DESIGN-LANGUAGE.md#2-one-border-colour-one-weight). Raw steps stay correct for hover and active
states, which are not surface roles. Every interactive element keeps the 44px touch floor
([RESPONSIVE.md](RESPONSIVE.md#touch-targets)).

### Variants: CVA

Every variant-driven component — shared here or kept locally by an app — authors its variants with
[`class-variance-authority`](https://cva.style/docs) and composes classes through `cn()` from
`@workers/react-ui`.

- **Three canonical keys, the same in every `cva(...)` call.** A component that does not need one
  omits it rather than inventing another.

  | Key       | Purpose                                       | Typical values                        |
  | --------- | --------------------------------------------- | ------------------------------------- |
  | `variant` | Structural / emphasis role                    | `default`, `outline`, `ghost`, `link` |
  | `size`    | Sizing tier                                   | `sm`, `md`, `lg`, `icon`              |
  | `color`   | Semantic color intent (OKLCH scale selection) | `primary`, `neutral`, `destructive`   |

- **Export the component and its `*Variants` function** (`export { Button, buttonVariants }`), so
  callers can compose variants outside it. A `<Link>` styled like a button is
  `<Button render={<Link … />}>` (or `IconButton`'s `render`), which brings the loading and
  disabled handling with it; compose `buttonVariants()` by hand only where no `render` reaches.
- **Route the final `className` through `cn()`**, so a consumer's override wins and conflicting
  Tailwind utilities coalesce:

```tsx
const buttonVariants = cva('inline-flex items-center justify-center rounded-control font-medium', {
  variants: {
    variant: { default: '', outline: 'border', ghost: '' }, // no shadow on an in-flow control
    size: { sm: 'h-8 px-3 text-sm', md: 'h-9 px-4', lg: 'h-10 px-6 text-base' },
    color: {
      primary: 'bg-primary-9 text-primary-foreground hover:bg-primary-10',
      neutral: 'bg-neutral-3 text-neutral-12 hover:bg-neutral-4',
      destructive: 'bg-destructive-9 text-destructive-foreground hover:bg-destructive-10',
    },
  },
  defaultVariants: { variant: 'default', size: 'md', color: 'primary' },
});

export function Button({ className, variant, size, color, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size, color }), className)} {...props} />;
}
```

### Z-Index

The overlay z-index contract is **canonical in this package** (`packages/react-ui/src/lib/z-index.ts`).

```typescript
import { Z_DIALOG, Z_POPOVER, Z_TOOLTIP } from '@workers/react-ui';

style={{ zIndex: Z_POPOVER }} //  40 — transient positioners (Popover, PreviewCard)
style={{ zIndex: Z_DIALOG }} //   50 — modal surfaces (Dialog, AlertDialog, BottomSheet, Drawer)
style={{ zIndex: Z_TOOLTIP }} //  60 — floats above every other overlay
```

`Z_TOAST = 55` sits between them — the toast viewport, above modals but below
tooltips and listboxes, because a toast is the one overlay the user did not ask
for. Like `Z_LISTBOX` below it is **not** on the barrel and so is deliberately
absent from that import: `ToastProvider` is its only consumer and it lives
inside this package, so exporting it would trip the knip gate.

`Z_LISTBOX = 70` is the fourth tier and the topmost, so an open `Select` listbox
or `Menu` clears the modal stack even when opened from inside a dialog or a
drawer. It is **not**
exported from the barrel — only `Select`, `Combobox` and `Menu` need it, and
exporting a constant nothing imports would trip the knip gate. Import it from
`../lib/z-index` if you are writing another listbox-like primitive _in this
package_; if you need it from outside, export it and give it a consumer in the
same change.

### Padding

Tailwind v4's Preflight already normalizes margins, padding, and `box-sizing` — there is **no** global `* { padding: 0 }` reset. Use normal padding utilities directly; do **not** add the `!` important suffix to override a reset that does not exist:

```typescript
className = 'px-4 py-2'; // normal utilities apply directly — no `!` needed
```

See [Styling](STYLING.md) for the full Preflight/reset details.

### Base UI Data Attributes

Style states using Base UI's `data-*` attributes:

```typescript
className = 'data-[checked]:bg-primary-9 data-[unchecked]:bg-neutral-1';
className = 'data-[highlighted]:bg-neutral-3'; // Menu item hover
className = 'data-[disabled]:opacity-50';
className = 'group-data-[panel-open]:rotate-90'; // A chevron child of a `group` trigger (or `chevron`)
```

---

## Testing

Follow the pattern in [Dialog.test.tsx](../test/Dialog.test.tsx) (shared components are tested in this package under `packages/react-ui/test/`):

- **Test behavior, not implementation** — don't check Base UI's internal CSS classes
- **Use `userEvent`** for interactions (`user.click()`, `user.hover()`)
- **Use `waitFor`** for async state changes (portal rendering, animations)
- **Check ARIA** — `role`, `aria-selected`, `aria-checked`, `aria-disabled`
- **Skip positioning tests** — Base UI handles Floating UI positioning internally

```typescript
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

it('opens on click', async () => {
  const user = userEvent.setup();
  render(<MyComponent>...</MyComponent>);
  await user.click(screen.getByRole('button'));
  await waitFor(() => {
    expect(screen.getByText('Content')).toBeInTheDocument();
  });
});
```

---

## Related Documentation

- [Theming](THEMING.md) — OKLCH color system, contrast utilities
- [Responsive Design](RESPONSIVE.md) — Breakpoints, touch targets
- [Styling](STYLING.md) — Tailwind patterns, z-index scale
- [Base UI Docs](https://base-ui.com/react/components) — Headless component API
