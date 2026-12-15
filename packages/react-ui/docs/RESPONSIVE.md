# Responsive Design

## Overview

This design system uses a **mobile-first responsive strategy**, shared across the
frontend apps that consume `@workers/react-ui`:

- **Typography CSS classes** (`.text-display`, `.text-heading`, `.text-subheading`) for text sizing
- **Tailwind utilities** for component-level responsive behavior
- **Layout primitives** (`PageContainer`, `PageSection`, `StatGrid`, `ScrollRail`, `ChartFrame`) for page structure
- **`useBreakpoint`** for the rare decision CSS cannot make — a last resort, not the pattern

This approach:

- **Centralizes responsive patterns** in reusable classes and components
- **Simplifies page templates** with consistent structure
- **Follows DRY principle** - define once, use everywhere

---

## Breakpoint System

Uses **Tailwind CSS v4 default breakpoints**:

| Breakpoint | Min Width | Target Devices              |
| ---------- | --------- | --------------------------- |
| (base)     | 0px       | Mobile phones               |
| `sm:`      | 640px     | Large phones, small tablets |
| `md:`      | 768px     | Tablets                     |
| `lg:`      | 1024px    | Laptops, desktops           |
| `xl:`      | 1280px    | Large desktops              |
| `2xl:`     | 1536px    | Ultra-wide screens          |

**Mobile-first approach**: Base styles target mobile, then enhance for larger screens.

---

## Layout Components

All of these live in `@workers/react-ui` and are imported from its root entry.

### PageContainer

The horizontal half of page layout: a max-width and the gutter that keeps
content off the viewport edge.

```tsx
import { PageContainer } from '@workers/react-ui';

<PageContainer size="md">{/* Content with responsive padding and max-width */}</PageContainer>;
```

**Size variants** — the gutter is `px-4 sm:px-6 md:px-8` for **every** size:

| Size           | Max Width      |
| -------------- | -------------- |
| `sm`           | 42rem (672px)  |
| `md` (default) | 56rem (896px)  |
| `lg`           | 72rem (1152px) |
| `full`         | none           |

One gutter, not four, is the point: an app bar, a banner and the content
column can only stay aligned if they share the same inset.

**Props:**

- `size?: 'sm' | 'md' | 'lg' | 'full'` - Container width preset
- `centered?: boolean` - Center horizontally (default: true)
- `as?: 'div' | 'main' | 'header' | 'footer' | 'section' | 'nav'` - Element to render (default `div`).
  A container is frequently the page's own `<main>` landmark or the inner row of
  a full-bleed sticky `<header>`; without this, every such call site wraps the
  container in the element it wanted to be.
- `className?: string` - Additional classes

---

### PageSection

Responsive vertical padding for page sections.

```tsx
import { PageSection } from '@workers/react-ui';

<PageSection size="md">{/* Section with responsive vertical padding */}</PageSection>;
```

**Size variants:**

| Size           | Padding                |
| -------------- | ---------------------- |
| `none`         | No padding             |
| `sm`           | py-4 sm:py-6           |
| `md` (default) | py-6 sm:py-8 md:py-12  |
| `lg`           | py-8 sm:py-12 md:py-16 |

**Props:**

- `size?: 'none' | 'sm' | 'md' | 'lg'` - Vertical padding preset
- `as?: 'section' | 'div' | 'article' | 'main'` - HTML element
- `className?: string` - Additional classes

---

### StatGrid

One reflow story for a row of KPI tiles: two across up to `md`, then four — and
it **caps** at four, so a fifth tile wraps rather than shrinking a number below
legibility.

```tsx
import { StatGrid } from '@workers/react-ui';

<StatGrid>
  <StatTile label="Sessions" value="4" />
  <StatTile label="Active" value="3h 12m" />
</StatGrid>;
```

`tabular-nums` sits on the grid, so every figure in every descendant inherits
it (rule 8). Pass `as="dl"` when the tiles are `dt`/`dd` pairs.

**Props:** `as?: 'div' | 'dl'`, `className?: string`.

Deliberately variant-less. It replaced three divergent spellings
(`md:grid-cols-4`, `sm:grid-cols-3`, `sm:grid-cols-4`) whose only difference was
that nobody had decided; adding a `columns` option would reintroduce exactly
that.

---

### ScrollRail

Horizontal overflow **with an affordance**. A bare `overflow-x-auto` hides its
own scrollbar on touch devices, so a rail whose fourth item is clipped at 390px
simply looks like a rail with three items.

```tsx
import { ScrollRail } from '@workers/react-ui';

<ScrollRail label="Metrics">
  {metrics.map((m) => (
    <button key={m.id}>{m.label}</button>
  ))}
</ScrollRail>;
```

Adds an edge fade that paints **only** when there is more in that direction,
scroll-snap, and `ArrowLeft`/`ArrowRight`/`Home`/`End` scrolling. Arrow keys are
ignored when focus is inside a child control, so operating a chip never scrolls
the rail out from under you.

**Props:** `label` (**required** — the scroller is focusable, so it must have an
accessible name), `snap?: 'start' | 'center' | 'none'`, `gap?: 'sm' | 'md'`,
`surface?: 'page' | 'chrome' | 'control'` (which surface role the fade blends
into), `scrollerClassName?: string`.

---

### ChartFrame

Makes a figure's height follow its width, and reports how much data that width
can carry. `children` is a **function**, not a node: the frame must measure
first.

```tsx
import { ChartFrame } from '@workers/react-ui';

<ChartFrame ratio="auto">
  {({ height, maxBars }) => <BarFigure rows={rows.slice(-maxBars)} height={height} />}
</ChartFrame>;
```

`ratio="auto"` is 4:3 below `md` and 16:9 at or above. The metrics object is
`{ width, height, ticks, maxBars }`.

This exists because a fixed `height={240}` carrying ninety bars is a legible
chart at 1280px and a grey smear at 390px, and no stylesheet can drop rows.
**`ticks` is advisory**: using it is up to whatever the render prop draws (see
[docs/README.md](./README.md#known-gaps)).

**Props:** `ratio?: 'tall' | 'wide' | 'auto'`, `variant?: 'bare' | 'framed'`,
`minHeight?`, `maxHeight?`, `minBarWidth?`.

---

### IconButton

A square button whose only content is a glyph, with `Button`'s touch floor,
focus ring and colours — and a **required** `label` that becomes its
`aria-label`.

```tsx
import { IconButton } from '@workers/react-ui';

<IconButton label="Dismiss insight" icon={X} variant="ghost" />;
```

Every icon-only control that opts out of `Button` also opts out of what `Button`
guarantees. Reach for this instead of `<button className="p-1">`, and for an
icon-only link pass `render={<Link to="…" />}` rather than composing
`iconButtonVariants()` onto it: the link keeps the same 44px square.

**Props:** `label` (**required**), `icon`, `size?: 'sm' | 'md' | 'lg'`, plus
everything `Button` takes (`render` among them) except
`size`/`leftIcon`/`rightIcon`/`fullWidth`/`children`.

| Size           | Touch | Mouse from `md` |
| -------------- | ----- | --------------- |
| `sm`           | 44px  | 32px            |
| `md` (default) | 44px  | 40px            |
| `lg`           | 48px  | 48px            |

---

### FilterSheet

One trigger, two presentations: a `BottomSheet` below the breakpoint, a
`Popover` at or above it.

```tsx
import { FilterSheet } from '@workers/react-ui';

<FilterSheet title="Date range" content={<RangeOptions />}>
  <Button>{currentRangeLabel}</Button>
</FilterSheet>;
```

A popover anchored near the top of a 390px screen is out of thumb reach; a modal
drawer covering a 1280px desktop to change one filter is absurd. The right
answer depends on the viewport, so the component owns it.

**Props:** `children` (the trigger), `content`, `title` (**required** — the
sheet's accessible name), `open?`, `onOpenChange?`,
`breakpoint?: Breakpoint` (default `md`), `side?`, `align?`.

---

### Drawer and SidebarShell

`Drawer` is a modal side sheet; `SidebarShell` is the frame that decides when a
sidebar needs one.

```tsx
import { SidebarShell } from '@workers/react-ui';

<SidebarShell
  sidebar={<ConversationList />}
  sidebarLabel="Conversations"
  sidebarOpen={open}
  onSidebarOpenChange={setOpen}
>
  <ChatHeader onOpenSidebar={() => setOpen(true)} />
  <Thread />
  <Composer />
</SidebarShell>;
```

At `lg` and up the sidebar is a persistent `w-72` rail, a `<nav>` named by
`sidebarLabel`. Below `lg` the rail is not rendered and the same `sidebar` node
is shown in a `Drawer` titled `sidebarLabel` while `sidebarOpen` is true. The
main column renders the button that opens it, hidden at `lg` with `lg:hidden`.
When the viewport reaches `lg` with the drawer open, the shell calls
`onSidebarOpenChange(false)`.

`collapsed` is the other axis, read only at `lg` and up: with
`onCollapsedChange`, the rail grows a header row holding one `PaneToggle`, and
collapsing **unmounts** the rail rather than narrowing it to a strip of
unlabelled glyphs. The state is the consumer's, which is what lets it be
persisted, and the consumer's own header renders the control that brings the
rail back — `useSidebarRailShown(collapsed)` says whether it has to. When the
`PaneToggle` pressed unmounts, the rail and a docked `SidePanel` move focus to
their own toggle as they show and back to a closed `PaneToggle` for their side
as they hide, so that control is a `PaneToggle` too.
`sidebarHeader` draws in that row, and in the drawer's header row in place of
its title: the product's name, or a control naming where the sidebar is. No row
draws `sidebarLabel` itself: it is already the region's name, so the rail's row
has the same shape a docked `SidePanel`'s header does.

The frame is `h-dvh` and clips its overflow, so the page itself never scrolls:
give the scrolling region inside `min-h-0 flex-1 overflow-y-auto`. It is for a
product that is one screen. A product with several destinations wants a tab bar
and a rail of links, which is `AppShell`.

**`SidebarShell` props:** `sidebar`, `sidebarLabel`, `sidebarOpen`,
`onSidebarOpenChange`, `collapsed?` (default `false`, `lg` and up only),
`onCollapsedChange?` (omitted, the rail renders no collapse control),
`sidebarHeader?`, `children` (the main column), `skipLinkLabel?` (default
"Skip to content"), `mainId?` (default `main`), `className?`.

A product on another shell renders `SkipLink` once, before everything else, and
gives its `<main>` the id the link targets and `tabIndex={-1}`.
`useRouteFocus(pathname)` then moves focus to that region on a route change,
unless focus is already inside it.

**`Drawer` props:** `isOpen`, `onClose`, `title` (**required** — the accessible
name), `hideTitle?`, `header?` (drawn in place of the visible title, which
stays the name), `side?: 'start' | 'end'` (default `start`),
`width?: 'sm' | 'md' | 'lg'` (18 / 20 / 24rem, and the full viewport width below
that), `surface?: 'page' | 'chrome'` (default `page`; `chrome` for a drawer
standing in for a rail), `closeLabel?` (default "Close"), `className?`. The
close glyph is `paneCollapseIcon(side)` and is not a prop: every drawer here is
a pane that collapses to the edge it is anchored to.

### Pane headers line up

`PaneHeader` is the header row of a pane or a page, and `Drawer`, `SidePanel`
and `SidebarShell`'s rail all draw it — so a pane's name is the same size, wraps
the same way and sits at the same height wherever that pane is shown. Three
things it owns that are easy to get wrong by hand:

- **The top safe-area inset is paid once.** `topInset="safe"` (the default)
  grows the row by `env(safe-area-inset-top)` so a home-screen app starts below
  the clock. `topInset="none"` is for a header inside a surface that has already
  paid it — `Drawer`'s popup does, and two insets down one edge push the row a
  status bar's height into the panel.
- **One edge, one owner.** The header pays the inline-start gutter and the
  trailing one (`end="control"` beside a 44px control, `end="gutter"` beside
  words); `SidePanel`'s dock pays neither, and its body pays its own.
- **A long name wraps rather than pushing a control off a phone**
  (`titleLines={2}` plus `[overflow-wrap:anywhere]`). `titleLines={1}`
  truncates, which is what a drawer's single-line title uses.
- **The title takes the row's remaining width, and alignment is the pane's.**
  `titleClassName` is the heading's own classes: a header whose two edges reserve
  equal slots can centre its title (`text-center`), and one whose edges differ
  must not, or a two-line name reads as ragged rather than centred.

`PaneToggle` is the control that hides and shows one: an `IconButton` with
`aria-expanded`, named "Hide …" / "Show …" from `paneLabel`, so it reads as one
disclosure at every width. `size="sm"` is 44px for touch, and `lab/ui/audit.mjs`
holds every `[aria-expanded]` element to a 52px ceiling at 390px.

**Viewport height is `dvh`.** `Drawer`, `SidebarShell` and `BottomSheet` all
size against the dynamic viewport. On a phone `100vh` is the viewport with the
browser toolbar retracted, so a `vh` frame puts its last row under the toolbar.
`Drawer` also pads by `env(safe-area-inset-*)` on the edges it touches, and
`BottomSheet`'s scrolling body pads its foot clear of the home indicator.

---

### DockedSheet

A sheet docked to the foot of a column, in the page's flow, resting at one of
several snap points. A message composer is the canonical use.

```tsx
import { DockedSheet } from '@workers/react-ui';

<DockedSheet
  snapPoints={[
    { id: 'compact', label: 'Message only' },
    { id: 'options', label: 'With options' },
    { id: 'tall', label: 'Tall', free: true, height: 'min(70dvh, 40rem)' },
  ]}
  snap={snap}
  onSnapChange={setSnap}
  handleLabel="Message box size"
>
  {() => (
    <>
      <Field />
      <DockedSheet.Reveal at="options">
        <Options />
      </DockedSheet.Reveal>
    </>
  )}
</DockedSheet>;
```

It is in flow, not an overlay. The column above it (`min-h-0 flex-1`) gives way
as the sheet grows, so nothing is covered, and it stays inside whatever landmark
holds it. It never takes more than 90% of its column. A
snap is its content's height; the last may be `free`, a height the content
fills (`flex-auto` children), set wherever a drag above the snap below it lets
go, and opened by a key at its `height`. The snap is the consumer's state, and
`rest` names where it rests, so a phone and a desktop can rest on different ones.

The handle is the WAI-ARIA window splitter: a focusable `separator` whose
`aria-valuetext` is the snap's `label`. A tap, Enter or Space toggles around
rest: from it to the snap above (below, from the largest), and from any other
snap back to it, so the next tap undoes one that left rest. Escape goes back to
rest, and at rest is left to whatever holds the sheet. The arrow keys, Home and
End step. A drag moves the sheet as one pane: its content keeps its whole
height and rides the top edge, every `Reveal` laid out so the edge uncovers it,
and the bottom edge clips the rest. A release lands on the snap whose height is
nearest, a flick on the next one in its direction, and past the snaps' bounds
the edge gives a quarter as far. The hit area rises above the sheet's edge, so
no row is spent on it: 44px, or 32px for a mouse from `md`, both ending 20px
below that edge, so pad the sheet's content by at least `pt-5`.

**Props:** `snapPoints` (smallest first: `id`, `label`, `free?`, `height?`), `snap`,
`onSnapChange`, `rest?` (a snap `id`, the first by default), `handleLabel`,
`children` (or a function of `{ snap, dragging }`), `className?`. **`.Reveal`:** `at`, `children`, `className?` — hidden, not
unmounted, below its snap, and shown while the sheet moves.

---

### SettingsLayout

Below `md`, a settings area given `renderSection` is one page: every section
under its own heading, in order, so a phone opens on settings rather than a
list of where they are. An address naming a section scrolls to it, so a link
to `/settings/usage` still lands on Usage. At `md` and up it is the side nav
beside the open section (`children`), and the bare path moves on to the first
section through `onSelectDefault`. Without `renderSection`, below `md` is an
index and then a section with a way back. A section's `description` is a line
under its name in that index, and `group` labels a run of sections in either.

---

## useBreakpoint — CSS first, this last

```tsx
import { useBreakpoint } from '@workers/react-ui';

const isDesktop = useBreakpoint('md'); // flips at the same pixel as `md:`
```

An SSR-safe `matchMedia` subscription that mirrors Tailwind's `min-width`
prefixes exactly. **It is a last resort.** A class costs nothing at runtime and
cannot desynchronise from the stylesheet; a hook re-renders the tree on resize.

Three sanctioned uses, all of them decisions React owns rather than CSS paints:

1. **Which component mounts** — `FilterSheet`'s two presentations are different
   Base UI trees, not one tree in two skins, and `SidebarShell` mounts its
   sidebar in a rail or a `Drawer`, never both. `useSidePanelDocked` and
   `useSidebarRailShown` are that same decision read from outside, for the
   consumer's header: whether the pane is in the page decides which element
   mounts there too.
2. **A number handed to a non-CSS layout engine**: `ChartFrame`'s `height`, passed to a drawing
   library as a spec input, not a style.
3. **How much data to render** — `maxBars`. No stylesheet can drop rows.

`useMediaQuery(query)` is the same subscription for any query, under the same
rule, for a decision no width can make, such as what Enter does in a message field
when `(hover: hover) and (pointer: fine)` says a hardware keyboard is likely.

Anything expressible as a class belongs in a class.

Returns `false` during a non-browser render: mobile-first, so hydration widens
the layout rather than narrowing it. `BREAKPOINTS` is exported for the raw
pixel values.

---

## DataTable on mobile

`DataTable` has three narrow-screen presentations, chosen with `mobile`:

| Mode                | Below `md`                                                                  |
| ------------------- | --------------------------------------------------------------------------- |
| `summary` (default) | One tappable row per record, aligned under a header row; the rest on expand |
| `cards`             | One card per row, every non-`detail` column labelled                        |
| `scroll`            | No mobile view — the table scrolls horizontally                             |

In `summary`, the shown columns share one grid: the header row's labels sit over
their values and sort the table, and a long value wraps inside its own column.
A sortable column the header row does not show sorts from a chip above it.

Columns declare a `role` rather than hiding themselves:

| Role        | Where it appears below `md`                     |
| ----------- | ----------------------------------------------- |
| `primary`   | Always in the summary row, first. One per table |
| `secondary` | Up to two ride along in the summary row         |
| `detail`    | Behind the disclosure                           |

**No column is ever dropped by viewport width.** That is the invariant, and it
has its own test. The old `mobileHide?: boolean` is deprecated: it deleted data
on a phone, so a value was unreachable by scrolling, tapping or rotating. It
still works as an alias for `role: 'detail'`, and `compactMobile` as an alias
for `mobile="scroll"`.

---

## Typography Classes

The responsive typography utilities below are defined once in the shared
`@workers/react-ui/styles/app.css` (imported by every app), so the scale is
identical across all frontends. Use these for consistent responsive text sizing.

### `.text-display`

For main page titles. Scales from 30px (mobile) to 48px (desktop).

```tsx
<h1 className="text-display text-neutral-12">Page Title</h1>
```

| Breakpoint | Font Size       | Line Height |
| ---------- | --------------- | ----------- |
| Mobile     | 1.875rem (30px) | 2.25rem     |
| sm (640px) | 2.25rem (36px)  | 2.5rem      |
| md (768px) | 3rem (48px)     | 1.2         |

### `.text-heading`

For section titles. Scales from 24px (mobile) to 30px (desktop).

```tsx
<h2 className="text-heading text-neutral-12">Section Title</h2>
```

| Breakpoint | Font Size       | Line Height |
| ---------- | --------------- | ----------- |
| Mobile     | 1.5rem (24px)   | 2rem        |
| sm (640px) | 1.875rem (30px) | 2.25rem     |

### `.text-subheading`

For descriptions and lead text. Scales from 16px (mobile) to 18px (desktop).

```tsx
<p className="text-subheading text-neutral-11">Description text here</p>
```

| Breakpoint | Font Size       | Line Height |
| ---------- | --------------- | ----------- |
| Mobile     | 1rem (16px)     | 1.5rem      |
| sm (640px) | 1.125rem (18px) | 1.75rem     |

---

## UI Component Responsive Behavior

### Touch Targets

Every interactive element is at least **44px** for touch (WCAG 2.5.5): below `md`, and on a coarse
primary pointer at every width, so a touch tablet gets a phone's targets. A mouse from `md` gets the
denser sizes.

```typescript
const sizeStyles = {
  sm: 'min-h-11 md:min-h-8 pointer-coarse:min-h-11', // 44px touch, 32px mouse
  md: 'min-h-11 md:min-h-10 pointer-coarse:min-h-11', // 44px touch, 40px mouse
  lg: 'min-h-12', // 48px everywhere
};
```

**No stacked variant is needed.** Tailwind emits `pointer-coarse:` after every breakpoint, so at
equal specificity it beats `md:`. `test/touch-floor.test.ts` gives every breakpoint size below
44px in `src/` a `pointer-coarse:` size on the same axis, apart from an allowlist of non-targets.

**Opting out takes both classes.** tailwind-merge reads `pointer-coarse:` as its own modifier, so a
caller's `min-h-0` leaves the coarse floor in place; `min-h-0 pointer-coarse:min-h-0` removes it,
and the caller owns the tap target.

**`variant="link"` is not an exception.** It suppresses the size key, so it carries its own
`min-h-11 md:min-h-0 pointer-coarse:min-h-11`. `Button` renders a `<button>`, an action rather
than navigation; prose links are the markdown renderer's `display: inline` anchors, which
`lab/ui/audit.mjs` exempts. Inside prose, use an anchor.

**`Switch` and `Checkbox` separate the hit target from the paint.** The root carries the floor and
draws nothing; the track or box inside keeps its designed size at every width.

### iOS Safari Zoom Prevention

Inputs use **16px font size on mobile** to prevent iOS Safari from auto-zooming when focused.

### Focus and the on-screen keyboard

A focused text field raises the on-screen keyboard, which covers half the
screen. So a picker or a filtered list — something whose point is **choosing** —
leaves its search field unfocused when a finger or a stylus opened it, and the
user taps the field to type. `Combobox` does this in the sheet and the popover
alike, reading how it was opened (the tap's `pointerType`, Base UI's open type)
rather than the width: a tablet gets the popover, and a narrow desktop window
the sheet. A mouse or keyboard open lands in the field. A sheet whose point is
**typing** — a rename, a single-field form — may `autoFocus` its field.

Where there is no open to read, `useHardwareKeyboard()` answers whether a mouse
or trackpad drives the page, so a hardware keyboard is likely: a message composer can
send on Enter there and break the line on a touch screen.

---

## Usage Examples

### Standard Page Layout

```tsx
import { PageContainer, PageSection } from './components/layout';

export function MyPage() {
  return (
    <PageContainer>
      <PageSection>
        <h1 className="text-display text-neutral-12 mb-2">Page Title</h1>
        <p className="text-subheading text-neutral-11 mb-4 sm:mb-6">
          Description that scales with viewport
        </p>
        {/* Page content */}
      </PageSection>
    </PageContainer>
  );
}
```

### Full-Width Background Section

```tsx
<div className="bg-neutral-2 border-t border-neutral-6">
  <PageContainer>
    <PageSection>
      <h2 className="text-heading text-neutral-12">Section Title</h2>
      {/* Section content */}
    </PageSection>
  </PageContainer>
</div>
```

### Hero Section

```tsx
<PageContainer className="flex-1 flex flex-col justify-center">
  <PageSection size="lg">
    <div className="text-center max-w-2xl mx-auto">
      <h1 className="text-display text-neutral-12 mb-4">Hero Title</h1>
      <p className="text-subheading text-neutral-11 mb-8">Hero description</p>
      <Button size="lg">Get Started</Button>
    </div>
  </PageSection>
</PageContainer>
```

### Stacking Form Elements on Mobile

```tsx
<form>
  {/* Stack vertically on mobile, horizontal on sm+ */}
  <div className="flex flex-col sm:flex-row gap-2">
    <Input className="flex-1" placeholder="Enter value..." />
    <Button className="w-full sm:w-auto">Submit</Button>
  </div>
</form>
```

### A settings row

`SettingRow` (from `@workers/react-ui/settings`) is label then control on one
line from `sm` up. Below `sm` its label keeps 12rem, so a control that does not
fit beside it — a 176px select, a stepper — drops under the label, and one that
does — a switch — stays at the trailing edge. `layout="stacked"` puts the label
above the control at every width.

### Responsive Grid

```tsx
{
  /* 1 column on mobile, 2 on sm+ */
}
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
  <Card>Tool 1</Card>
  <Card>Tool 2</Card>
</div>;
```

---

## Testing Checklist

### Viewport Testing

Test at these widths in browser DevTools:

| Width  | Device                  |
| ------ | ----------------------- |
| 320px  | iPhone SE               |
| 375px  | iPhone 12/13/14         |
| 414px  | iPhone Plus/Max         |
| 768px  | iPad portrait           |
| 1024px | iPad landscape / laptop |
| 1280px | Desktop                 |

### Checklist

- [ ] Typography scales smoothly across breakpoints
- [ ] Container has appropriate padding at each breakpoint
- [ ] Forms stack correctly on mobile
- [ ] Buttons are full-width on mobile, auto-width on desktop
- [ ] No iOS Safari zoom on input focus
- [ ] Content is readable without horizontal scrolling
- [ ] **No column, metric or record is hidden by width** — reorganised, never truncated
- [ ] **Every interactive target is at least 44px for touch**, including icon-only controls

---

## Design Decisions

| Decision                             | Rationale                                                                  |
| ------------------------------------ | -------------------------------------------------------------------------- |
| **Components over CSS utilities**    | Type-safe, easier to use, self-documenting                                 |
| **Mobile-first breakpoints**         | Most traffic is mobile, progressive enhancement                            |
| **44px touch targets**               | Apple HIG accessibility requirement                                        |
| **16px mobile input font**           | Prevents iOS Safari auto-zoom behavior                                     |
| **Semantic class names**             | `.text-display` clearer than arbitrary sizes                               |
| **Reorganise, never truncate**       | A phone with less data is a worse phone, not a simpler one                 |
| **`useBreakpoint` is a last resort** | Classes cannot desynchronise from the stylesheet; a resize hook re-renders |

---

## Related Documentation

- [Theming](THEMING.md) - Color system and dark mode
- [Tailwind CSS v4](https://tailwindcss.com/docs) - Utility class reference
