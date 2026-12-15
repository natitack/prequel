# Composing screens with the Build It design system

The other guides in this directory describe the system. This one is about
**building a screen out of it** — which classes to type, which props are named
what, and the specific mistakes that produce a visibly wrong render.

Draft new screens in [the design lab](../../../lab/ui/README.md)
(`pnpm --filter @lab/ui dev`), where every component and every composition
hot-reloads against the real theme engine.

Everything comes from three entry points:

```tsx
import { Button, Card, CardHeader, CardContent } from '@workers/react-ui';
import { ThemeProvider, createLocalStorageThemeAdapter } from '@workers/react-ui/theme';
import { AppearanceSection, ColorSliders } from '@workers/react-ui/settings';
```

The split is load-bearing, not cosmetic: the root barrel exports **none** of the
settings or theme symbols. Importing `ThemeProvider` from `@workers/react-ui` is
a type error.

## Providers: none for styling, two for behaviour

**Render components directly — nothing needs wrapping to be styled.** The OKLCH
palette is written onto `<html>` as custom properties, and `tokens.css` carries
static fallbacks, so components are correctly themed the moment they mount. Dark
mode is already wired: a `.dark` class on a container, or the viewer's OS
preference, switches every scale.

Two providers exist, and both are about behaviour rather than appearance:
`ThemeProvider` for changing the theme at runtime, and `ToastProvider` for
transient notifications. Neither is needed to make an ordinary component look
right.

`ThemeProvider` you need only to change the theme at runtime — or to use
anything from `@workers/react-ui/settings`, none of which renders without one.
It takes two required props: `adapter` (use
`createLocalStorageThemeAdapter({ storageKey, defaults })`) and `defaultState`.
Mind the ordering, which is easy to get wrong: the provider seeds its state from
`adapter.load()`, so the **adapter's own `defaults`** are what render first;
`defaultState` is the _reset_ target. It also writes onto `<html>`, so only one
theme can be live per page — two providers with different states do not coexist.
Build the adapter **once**, at module scope: an adapter created inline in JSX is
a new object every render, which changes the identity of every setter derived
from it and makes anything with `setValues` in a dependency array loop forever.

`ToastProvider` is the other one, and it is the opposite shape: **no required
props at all.** Wrap the app root once, then call `useToast()` anywhere below it.

```tsx
import { ToastProvider, useToast, Button } from '@workers/react-ui';

function SaveButton() {
  const { toast } = useToast();
  return <Button onClick={() => toast({ title: 'Workout saved', variant: 'accent' })}>Save</Button>;
}

<ToastProvider>
  <SaveButton />
</ToastProvider>;
```

`timeout` (default 5000ms; `0` never auto-dismisses) and `limit` (default 3
visible) are the only knobs. `className` lands on the fixed viewport, not on a
toast — the case it exists for is an app with bottom chrome, where
`className="pb-20 lg:pb-4"` lifts the stack clear of a tab bar.

Reach for a toast only when the message is transient and the user does not have
to act on it. Anything that must stay on screen — a validation summary, a
failure the user has to resolve — is an `Alert`, which is laid out in the page
and does not disappear.

`@workers/react-ui/settings` ships at two deliberate granularities, and you pick
by how much layout you want to own. _Field controls_ — `ThemeModeControl`,
`PresetSwatches`, `ColorSliders`, `ThemeSlider` — are bare
inputs you drop into your own rows. _Card sections_ — `AppearanceSection`,
`ColorSection`, `SecondarySection`, `TypographySection`, `ShapeSection`,
`IconsSection` — are complete `SettingsCard`s with header,
icon and optional reset. Don't rebuild a section out of field controls, or wrap
a section in another card. `ThemePreview` (with `PalettePreview` and
`ComponentShowcase`) is the live specimen column that shows the theme being
edited. Every one of them reads and writes through `ThemeProvider` context —
none takes a `value`/`onChange` pair. `ThemeSlider` is the one exception: a
plain controlled numeric input, reusable for any preference.

A settings area with more than one concern is sub-pages, not one long page:
`SettingsLayout` takes the `sections`, the `current` one and a `linkComponent`
wrapping your router's link, and each section is its own route. It reads no
theme, so it is the one export of `/settings` that needs no `ThemeProvider`.

A setting is a `SettingRow` inside a `SettingsPanel`, both from
`@workers/react-ui/settings`: the row names and describes the control it holds,
so a `Switch`, a `NumberField` or a `Textarea` in one needs no `id` and no
`aria-label`. Pass `nativeLabel={false}` when the control is a `Select` or a
`Combobox`, so a click on the label focuses the trigger and does not press it.
A line about the whole panel is its `description`, which heads an untitled panel
too — not a `<p>` above it. A panel whose action deletes something takes
`tone="destructive"` and an `AlertTriangle` icon. A panel with a reset is a
`SettingsCard` with `showReset` and `onReset`, the one reset control — do not
put a `Button` in `action` for it. The theme row is labelled "Theme", which is
also `ThemeModeControl`'s own name, and the colour row "Color", the spelling
the package's copy uses. An Account sub-page is `AccountPanel` from
`@workers/client-runtime/auth-ui`: who is signed in, and `SignOutButton`.
A screen that loads data
renders it through `QueryBody`, which shows `LoadingState`, `ErrorState` or
`EmptyState` until there is data — do not write that ladder, or the copy for a
401, 403 or 503, in an app.

**Copy says what the control cannot.** A sentence that restates a control —
what a theme switch does, which key sends a message, what an empty list is for —
is removed, not shortened. Helper text earns its place by naming a consequence
the user cannot see from the control: why it is disabled, what a destructive
action removes. A figure the user rarely needs (a quota with plenty left) lives
on a settings page and surfaces as a dismissible `Alert` only when it matters.
A control has one home: a theme switch in settings is not also in a menu.

## The styling idiom: Tailwind utilities over 12-step OKLCH scales

Six scales, **steps 1–12**, each available as `bg-`, `text-`, `border-`, `ring-`:

| Scale         | Use for                                                  |
| ------------- | -------------------------------------------------------- |
| `primary`     | brand colour — buttons, links, focus rings, active state |
| `neutral`     | text, surfaces, borders (tinted toward the brand hue)    |
| `destructive` | errors and destructive actions                           |
| `warning`     | warnings, degraded state                                 |
| `info`        | informational emphasis                                   |
| `yellow`      | drafts, unsaved-change indicators                        |

Steps carry fixed meaning — **use the step, don't pick a colour**:

| Step | Use for                        |
| ---- | ------------------------------ |
| 1–2  | page and card backgrounds      |
| 3    | resting UI element background  |
| 4–5  | hovered / pressed background   |
| 6    | subtle non-interactive border  |
| 7–8  | interactive border, focus ring |
| 9–10 | solid fills (buttons, badges)  |
| 11   | secondary text                 |
| 12   | primary text                   |

## Design language

Nine rules govern radius, elevation, surfaces, motion, focus, semantics and the
secondary accent. Full text: [DESIGN-LANGUAGE.md](./DESIGN-LANGUAGE.md). Rules
1, 2 and 4 are machine-enforced by `pnpm run tokens:check`, so violating them
fails the push. The parts that change which class you type:

**Radius is a hierarchy, never a stock Tailwind value.** Three tiers, assigned
by element scale and nothing else:

| Class             | For                                                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rounded-control` | button, icon button, icon tile, input, checkbox, badge, chip, nav item, segment, kbd, menu item, select item, inline `<code>`, `<mark>`, skeleton bar |
| `rounded-surface` | card, panel, table, media, chart figure, alert, fenced `<pre>`, message bubble                                                                        |
| `rounded-window`  | dialog, sheet, drawer, menu, popover                                                                                                                  |
| `rounded-full`    | Only a genuine circle: avatar, status dot, thumb                                                                                                      |

An element the table does not name, and why the tiers scale with the user's radius preference:
[rule 1](./DESIGN-LANGUAGE.md#1-radius-is-a-hierarchy-not-a-value).

Do **not** use `rounded-md` / `-lg` / `-xl`. They are unrelated to this system
and silently opt the element out of the user's radius preference. Do not reach
for `rounded-[var(--radius)]` either: `--radius` is the seed the three tiers are
derived from, so using it directly picks a fourth radius no element role maps to.

**Shadow is only for things that float.** Two tokens, both overlays:
`shadow-overlay` (menu, popover, tooltip, select listbox) and `shadow-window`
(dialog, sheet). Anything in normal document flow — cards, rows, thumbs, sticky
headers — has **no shadow** and separates by tone or border instead. Never
`shadow-sm` / `-md` / `-lg` / `-xl`.

**Surfaces separate tonally.** Prefer the named roles over raw neutral steps for
Resting surfaces: `bg-surface-page` (neutral-1) → `bg-surface-chrome`
(neutral-2: rails, app bars, table headers) → `bg-surface-control` (neutral-3:
resting controls, selected rows). Borders likewise:
`border-border-structural` (neutral-6: dividers, card edges) and
`border-border-interactive` (neutral-7: inputs, outline buttons).
A state on a step that has a role names the role (`hover:bg-surface-control`,
not `hover:bg-neutral-3`): [rule 4](./DESIGN-LANGUAGE.md#4-surfaces-separate-tonally).

**Interaction changes colour, never size.** No `hover:scale-*`, no
`hover:translate-*`, no hover-driven `transition-transform`. Duration and easing
are already tokens, so write a bare `transition-colors` — never your own
`duration-*` or `ease-*`.

**One focus ring.** `focus:outline-none focus-visible:ring-2
focus-visible:ring-offset-2 focus-visible:ring-primary-8` — identical on every
focusable element, never per-colour, never removed. Error state is carried by
the border.

**Numbers get `tabular-nums`** — every metric, table cell, duration and
timestamp.

So: `bg-neutral-1` page, `bg-neutral-2` subtle panel, `text-neutral-12` headings,
`text-neutral-11` secondary copy, `border-neutral-6` dividers, `bg-primary-9` a
solid brand fill. **On any step-9/10 fill use the paired foreground token**
(`text-primary-foreground`, `text-destructive-foreground`) — it is contrast-checked
per theme; a hand-picked `text-white` will fail on some themes.

Semantic single tokens also exist: `bg-background`, `text-foreground`, `bg-card`,
`text-card-foreground`, `bg-popover`, `bg-muted`, `text-muted-foreground`,
`bg-accent`, `border-border`, `bg-input`, `ring-ring`.

**`bg-secondary` is not the quiet button surface.** `secondary` names a real
second accent scale (rule 9): the neutral-3 surface is `bg-surface-control`, and
its text `text-neutral-12`.

**Secondary accent (rule 9): primary commands, secondary classifies.**
`{bg,text,border,ring}-secondary-{2,3,6,7,9,10,11,12}` plus
`text-secondary-foreground`. Eight steps, not twelve — 4, 5 and 8 are
hover/pressed/strong-border, and interaction is always primary. Use it for a
second chart series, category and provenance chips, a comparison baseline, or a
section mark. **Never** for a button, link, focus ring, hover/selected surface,
or anything a semantic scale owns. One solid `secondary-9` fill per view; past
that, tints. The product default is `secondarySource: 'harmony'`, so
`applyTheme()` writes `--secondary-*` at runtime and `--chart-2` already follows
it. Note the deliberate consequence: when a product has **not** opted in, those
custom properties do not exist at all, so `bg-secondary-9` renders as nothing
rather than as a silent grey. `Badge` carries the idea as a first-class value:
**`color="category"`** is the built-in category chip.

Charts: `bg-chart-1`…`bg-chart-5` with `text-chart-N-contrast`, plus `-3/-6/-10/-11`
step variants. When a secondary is set, `--chart-2` follows it, so a chart series
and a category chip are the same colour.

Type helpers: `text-display`, `text-heading`, `text-subheading` (responsive scale).
Otherwise `text-xs…text-4xl`, `font-medium/semibold/bold`.

**Layout glue** is standard Tailwind: flex/grid, `gap-*`, `space-y-*`, padding and
margin, `max-w-*`, and `sm:`/`md:`/`lg:` variants.

Two cautions about arbitrary values (`w-[437px]`, `bg-[#ff0000]`). They **do**
compile — Tailwind scans real source files here. But:

- an arbitrary **radius** (`rounded-[7px]`) is banned by `tokens:check` T2 and
  will fail the push, for the reason in the radius section above;
- an arbitrary value that dereferences a custom property which is never declared
  — `px-[var(--typo)]` — is not an error and does not fall back: it computes to
  **0px**. `tokens:check` cannot catch that one, so
  check the property exists in [tokens.css](../src/styles/tokens.css).

## API traps that will cost you a broken screen

These are real, and each one produced a visibly wrong render in practice:

- **Size prop is `scale`, not `size`,** on `Input`, `Textarea` and `SelectTrigger`.
  (`Button`, `Badge`, `Checkbox`, `Switch`, `Slider`, `Spinner` do use `size`.)
- **The danger intent is spelled differently per component**: `Button` and
  `ConfirmButton` take `color="danger"`; `Badge` takes `color="error"`. **`Alert`
  spells it on a different prop entirely** — `variant="error"`, not `color`
  (its full set is `info | warning | error | draft`).
- **There is no `success` colour.** It resolved to the primary scale, so it was
  pixel-identical to `accent` — it has been removed rather than aliased, and
  passing it is a type error. Use `accent` for brand emphasis, `info` for
  informational, `draft` for provisional/unsaved. Where the meaning genuinely is
  "this succeeded", use `accent` **and pair it with a word** — status is never
  colour alone.
- **`ConfirmButton`'s `children` is a slot, not a label.** Pass a single
  `<Button>` element; a string renders an unstyled bare `<button>`.
- **`AlertDialog` needs `tone` and the action's colour.** `tone="danger"` only
  tints the panel border; `<AlertDialog.Action>` defaults to green. Destructive
  confirmations need `tone="danger"` _and_ `<AlertDialog.Action color="danger">`.
- **`Menu.Label` must be inside `Menu.Group` or `Menu.RadioGroup`.** Anywhere else
  it throws and silently blanks the entire menu.
- **`Menu.Trigger` owns its element — and takes yours.** Base UI's trigger
  renders its own `<button>`. `Menu.Trigger`
  forwards a single element child to Base UI's `render` prop, so
  `<Menu.Trigger><Button>Actions</Button></Menu.Trigger>` produces **one**
  `<button>` carrying your classes and Base UI's wiring. Passing `render`
  explicitly still works. The same is not true of `FilterSheet`'s popover
  trigger; see [Known gaps](./README.md#known-gaps).
- **`useToast()` outside a `ToastProvider` throws**, with the same consequence:
  the whole card goes blank and nothing on screen says why. There is no silent
  no-op fallback, deliberately — a notification that never appears is worse than
  a crash you can see. Wrap once, at the root.
- **A toast fired while a modal is open is seen but may not be announced.** It
  paints above the dialog (the toast viewport outranks the modal layer), but a
  modal marks the rest of the document `aria-hidden` and the viewport is outside
  it — so a screen-reader user may not hear it until the dialog closes. Fire the
  ones that matter after it closes.
- **A toast's `title` is required, and there is no `success` variant.** "This
  worked" is said with `variant="accent"`; the three are `accent`, `warning`,
  `error`. So there is no icon-only toast and no way to signal status with
  colour alone.
- **A toast's `action` is one text button — "Undo" — and choosing it closes the toast.**
  `toast({ title, action: { label, onClick } })`. A toast leaves by itself, so the action is
  a second way to do something, never the only one.
- **`Tabs` with `value` but no `onValueChange` is a frozen tab set.** It is not a
  type error — the tabs simply never move, and it dev-warns rather than failing.
  Pass the callback even as a no-op, or use `defaultTab` (or neither, which
  selects the first tab).
- **`CardAction` only right-aligns inside a flex row.** Wrap the title and the
  action together: `<CardHeader><div className="flex items-center gap-3">…`.
- **`Dialog.Description` has no padding** — put it inside `Dialog.Body`.
- **`Select` needs an `items` value→label map** (so the closed trigger can show the
  label) and that object **must be a stable reference** — define it at module
  scope or memoize it, or React throws "Maximum update depth exceeded".
- **Validation styling comes from `aria-invalid`** on `Input`/`Textarea` (there is
  no `invalid` prop); `SelectTrigger` does take `invalid`.
- **Icon props** (`leftIcon`, `rightIcon`, `icon`) accept a component _or_ any
  node. Import glyphs from `lucide-react`.
- **`Tooltip` and `Select` cannot be opened programmatically** — no `open` prop.
  `Dialog`, `AlertDialog`, `BottomSheet`, `Drawer`, `Popover` and `Menu` can
  (`open`, `isOpen`, or `defaultOpen`).
- **`Drawer` and `BottomSheet` take `isOpen` / `onClose`, not `open` /
  `onOpenChange`,** and `title` is a required string. `Drawer`'s `hideTitle`
  hides the title visually; it never removes the accessible name.
- **Their swipe takes the pointer on a press**, so a mouse click inside reaches
  only a button, link, form field, label, `Switch` or `Checkbox`. Any other
  control a press should reach carries `data-base-ui-swipe-ignore`.
- **A modal opened from inside another draws its own backdrop,** so a `Dialog`
  opened from a `Drawer` dims the drawer too. Base UI skips a nested backdrop
  unless it is forced, so a hand-built Base UI modal needs `forceRender` on its
  `Backdrop`. `Drawer` and `Dialog` focus a `[data-autofocus]` descendant on open.
- **`ChartFrame`'s `children` is a function, not a node.** It must measure before
  it can size a figure, so it calls you back with
  `{ width, height, ticks, maxBars }`. Passing an element renders nothing.
- **`IconButton` requires `label`.** It is the `aria-label`; an icon-only control
  has no text, so this is the only thing a screen reader can announce.
- **A link that looks like a button is `render`, not `buttonVariants()`.**
  `<IconButton label="Settings" icon={Settings} render={<Link to="/settings" />} />`
  keeps the href, the 44px floor and the focus ring, and a ghost one with
  `aria-current="page"` is drawn selected. A disabled or loading link leaves the
  tab order and swallows its click.
- **`ScrollRail` requires `label` too** — its scroller is focusable, so it needs
  an accessible name.
- **`DataTable` columns declare a `role`, not visibility.** `primary` /
  `secondary` / `detail`, plus `mobile="summary|cards|scroll"` on the table. No
  column is ever dropped by viewport width — `detail` means "behind the
  disclosure". The old `mobileHide` still works as an alias for `role: 'detail'`
  but it deleted data on a phone, so do not reach for it in new work.
- **A `DataTable` row that opens is a keyboard stop.** With `onRowClick`, each
  row (and each card) takes Tab, and Enter or Space opens it; `rowLabel` names
  what opening does ("Open Alice"), or the row is named by its cells. A click or
  key on a link or button inside a cell stays that control's.
- **`w-N max-w-full` does not shrink.** A percentage `max-width` is ignored when
  computing an element's min-content contribution, so `w-72 max-w-full` still
  demands 288px and overflows a 390px page. Write `w-full max-w-72`. This is the
  sibling of the `px-[var(--undeclared)]` → 0px trap above: legal Tailwind,
  silently wrong geometry, and invisible to every gate but
  `pnpm --filter @lab/ui run audit`, which finds page overflow at 390px.

## Where the truth is

Read these rather than guessing:

- **[tokens.css](../src/styles/tokens.css)** — every token that actually exists,
  in three layers: `:root` fallbacks, semantic aliases, and the `@theme` map that
  turns each one into a utility.
- **[the design lab](../../../lab/ui/README.md)** — every component rendered
  live, with the props each story uses. Faster than reading a `.d.ts`, and it
  cannot be out of date.
- **`packages/react-ui/src/components/<Name>.tsx`** — the exact props, and the
  exported `<name>Variants` CVA function that lists every variant.
- **[DESIGN-LANGUAGE.md](./DESIGN-LANGUAGE.md)** — the nine rules in full, and
  the authority when this summary and your instinct disagree.
- **[THEMING.md](./THEMING.md)**, **[STYLING.md](./STYLING.md)**,
  **[RESPONSIVE.md](./RESPONSIVE.md)**, **[COMPONENTS.md](./COMPONENTS.md)**.

## An idiomatic composition

```tsx
import { Badge, Button, Card, CardContent, CardFooter, CardHeader } from '@workers/react-ui';

<div className="mx-auto flex max-w-2xl flex-col gap-4 bg-background p-6">
  <h1 className="text-heading text-neutral-12">This week</h1>

  <Card>
    <CardHeader>
      <div className="flex items-center gap-3">
        <h3 className="text-lg font-semibold text-neutral-12">Morning run</h3>
        <Badge variant="outline" color="accent">
          Synced
        </Badge>
      </div>
    </CardHeader>
    <CardContent>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-bold tabular-nums text-neutral-12">8.2</span>
        <span className="text-sm text-muted-foreground">km at 5:12 /km</span>
      </div>
    </CardContent>
    <CardFooter>
      <div className="flex items-center justify-end gap-3">
        <Button variant="outline" color="neutral" size="sm">
          Export
        </Button>
        <Button variant="solid" color="accent" size="sm">
          View activity
        </Button>
      </div>
    </CardFooter>
  </Card>
</div>;
```

## Layout primitives

Use these instead of retyping a container, a KPI grid or an overflow row:

| Need                                              | Use                                                             |
| ------------------------------------------------- | --------------------------------------------------------------- |
| Page max-width + gutter (and the app bar's inset) | `PageContainer size="sm\|md\|lg\|full"`, `as` for the landmark  |
| Vertical rhythm between sections                  | `PageSection size="none\|sm\|md\|lg"`                           |
| A row of KPI tiles                                | `StatGrid` — two across, four at `md`, capped                   |
| Things to buy or visit, each with its own page    | `Listings` — one card each, never a table a phone cuts off      |
| Files by path, folders and all                    | `FileBrowser` from `/files` — recents, folder pills, then files |
| Files as an editor's tree, beside other work      | `FileTree` from `/files` — dense rows, a right-click menu       |
| A picture in a frame of its own size              | `Thumbnail` — lazy, a glyph on failure, a button with `onClick` |
| A picture opened in a window, and its actions     | `Lightbox` — its children replace the picture for anything else |
| A row that overflows horizontally                 | `ScrollRail label="…"` — edge fade, snap, arrow keys            |
| A chart whose height should follow its width      | `ChartFrame` (render prop)                                      |
| An icon-only control                              | `IconButton label="…" icon={…}`                                 |
| A filter behind one trigger                       | `FilterSheet` — sheet below `md`, popover above                 |
| One choice from a list too long to scan           | `Combobox label="…"` — search above the list; else `Select`     |
| Code, or what a program printed                   | `CodeBlock code="…"` — copy button, scrolls inside itself       |
| A copy action for text that is not code           | `CopyButton text="…" label="…"` — says "Copied" once it lands   |
| A panel that slides in from the side              | `Drawer title="…" side="start\|end"`                            |
| The header row of a pane or a page                | `PaneHeader title="…"` — one height, one inset, one title       |
| Hiding or showing a pane                          | `PaneToggle side="start\|end" paneLabel="…"`                    |
| One screen with a sidebar, filling the viewport   | `SidebarShell` — rail at `lg`, the same sidebar in a `Drawer`   |
| A placeholder for content still loading           | `Skeleton radius="control\|surface\|full"`                      |
| A titled section of a page                        | `SectionCard title="…"` — heading, description, action          |
| A number the user steps                           | `NumberField` — typed or stepped; left empty, shows `value`     |
| A share of a budget or a limit                    | `Meter label="…" valueText="…"` — the words carry the status    |
| One choice from a few, all visible                | `RadioGroup` — `.Item`, or `.Swatch` for a colour               |
| A hold, a tap or a drag on a row                  | `usePress({ onHold, onTap, onDrag })` — owns `touch-action`     |
| A bar over the things now selected                | `SelectionToolbar count={n} onCancel={…}` — nothing at zero     |

**`Select` or `Combobox`?** `Select` while the options fit on screen and each is
a word or two: it opens on the selected option and type-ahead reaches the rest.
`Combobox` once the user has to search — past about fifteen options, or when a
row carries more than a label (a slug, a price, badges), which `renderItem`
draws. `Combobox` takes the items themselves (`items`, `itemToString`,
`itemToKey`) and hands back the item, where `Select` trades in string values;
`label` is required and is also the sheet's title below `md`.

**A screen must not render its own `<main>`.** Every product shell already wraps
its pages in one, so `PageContainer as="main"` inside a screen nests two
landmarks — which is a real accessibility defect and the kind nothing type-checks.
Use the default `div`; the shell supplies the landmark. `PageContainer`'s `as`
prop is for the shell itself, which is the one caller that should pass it.
`SidebarShell` is a shell too: it renders the skip link and the `<main>`, so
nothing inside it renders either.

**Pick the side sheet by what it holds.** A `Drawer` is for something with a
place of its own beside the page — navigation, a conversation list, a detail
panel — and a `BottomSheet` for a short choice made about the thing on screen.
Do not hand-roll `hidden lg:flex` beside a sheet to get a responsive sidebar:
that mounts the sidebar twice, so its scroll position and any state inside it
exist twice. `SidebarShell` mounts it once.

**A pane's control has one name at every width.** Hiding and showing a pane —
a sidebar rail, a details panel — is one act, so it is one disclosure: "Hide
conversations" while the pane is there, "Show conversations" while it is not,
with `aria-expanded` to match and `aria-controls` only while there is an element
to point at. `PaneToggle` is where that name and that glyph live, and it is the
only place in this repo that decides what a collapse glyph looks like: `side`
picks the pair (`paneCollapseIcon` / `paneExpandIcon`) and `rtl:-scale-x-100`
mirrors it, rather than a second table of icons that drifts the first time a row
of it is edited. The row it sits in is `PaneHeader`, which `Drawer`, `SidePanel`
and `SidebarShell`'s rail all draw, so a pane's name does not change size
between its docked and its drawer presentation.

**`Skeleton` is a real component, so do not hand-roll the
`bg-neutral-4 rounded-control animate-pulse` triplet.** Size it with `className`
and pick `radius` from what it stands in for. (`animate-pulse` on a live-status
DOT is a different thing, and this does not replace it.)

Two rules these encode, worth stating because they are easy to violate by hand:
**every interactive target is at least 44px for touch** — below `md`, and on a
coarse pointer at every width — and **nothing is hidden by viewport width**: a
narrow screen reorganises, it never truncates. A new primitive that shrinks at
`md` restores its size under `pointer-coarse:`
([RESPONSIVE.md](RESPONSIVE.md#touch-targets)); `test/touch-floor.test.ts`
fails one that does not, and `pnpm --filter @lab/ui run audit` measures a real
render.
