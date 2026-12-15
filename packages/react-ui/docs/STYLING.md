# Styling Guidelines

This document covers Tailwind CSS best practices and the shared design system's styling conventions.

## Table of Contents

- [CSS Reset](#css-reset-tailwind-v4-preflight)
- [Color System](#color-system)
- [Responsive Design](#responsive-design)
- [Component Patterns](#component-patterns)
- [Typography](#typography)
- [Spacing Conventions](#spacing-conventions)
- [Interactive States](#interactive-states)
- [Dark Mode](#dark-mode)
- [Performance Tips](#performance-tips)
- [Common Mistakes](#common-mistakes)

---

## CSS Reset (Tailwind v4 Preflight)

The design system relies on Tailwind v4's built-in **Preflight** reset, which each consuming app applies via `@import 'tailwindcss';` in its entry CSS (immediately before `@import '@workers/react-ui/styles/app.css';`). There is no custom `* { padding: 0 }` rule.

Tailwind v4's layer system ensures utilities always override Preflight (`@layer utilities` > `@layer base`), so **no `!important` prefix is needed** on padding or margin classes. Use standard Tailwind utilities directly:

```tsx
<div className="p-6 bg-surface-page rounded-surface">
<div className="p-4 sm:p-6">
<button className="px-4 py-2">
<nav className="p-4">
```

---

## Color System

The scales, what each of the 12 steps is for, and the `-foreground` / `-contrast` text utilities
for a solid fill are [THEMING.md](THEMING.md#color-system); which intent maps to which scale is
[rule 7](./DESIGN-LANGUAGE.md#7-semantics-are-exclusive), the same in every component.

---

## Responsive Design

Mobile-first, on Tailwind's default breakpoints: the breakpoint table, touch targets and the layout
primitives are [RESPONSIVE.md](RESPONSIVE.md).

---

## Component Patterns

> **Full component reference**: See [COMPONENTS.md](COMPONENTS.md) for the complete component inventory, Base UI integration guide, and wrapping patterns.

### Card Pattern

Prefer the `<Card>` component. When hand-rolling, use the surface and border
roles — not raw neutral steps — and **no shadow**: a card sits in normal flow and
cannot be dismissed, so it does not float
([rule 3](./DESIGN-LANGUAGE.md#3-shadow-is-only-for-things-that-float)).

```tsx
<div className="bg-surface-page border border-border-structural rounded-surface p-4 sm:p-6">
  {/* Card content */}
</div>
```

### Interactive Card Pattern

Hover moves colour, never elevation or geometry.

```tsx
<Link
  className="group bg-surface-page border border-border-structural rounded-surface p-6
             hover:border-border-interactive transition-colors"
>
  <div className="group-hover:text-primary-11">{/* Content that changes on hover */}</div>
</Link>
```

### Icon Container Pattern

```tsx
<div className="p-2 bg-primary-3 rounded-control">
  <Icon className="w-5 h-5 text-primary-11" />
</div>
```

### Form Field Pattern

```tsx
<div className="space-y-2">
  <label className="text-sm font-medium text-neutral-12">Label</label>
  <Input placeholder="Enter value..." />
  <p className="text-xs text-neutral-11">Helper text</p>
</div>
```

### Section Header Pattern

```tsx
<div className="flex items-center gap-3 mb-4">
  <div className="p-2 bg-primary-3 rounded-control">
    <Icon className="w-5 h-5 text-primary-11" />
  </div>
  <h2 className="text-heading text-neutral-12">Section Title</h2>
</div>
```

---

## Typography

### Custom Typography Classes

Use these responsive typography classes:

| Class              | Use For                 |
| ------------------ | ----------------------- |
| `.text-display`    | Main page titles        |
| `.text-heading`    | Section headings        |
| `.text-subheading` | Descriptions, subtitles |

> These utilities are defined once in the shared
> `@workers/react-ui/styles/app.css` (imported by every app), so the scale is
> identical everywhere. Breakpoints are the Tailwind v4 defaults (640 / 768).

### Text Color Hierarchy

```tsx
// Primary text (most important)
<h1 className="text-neutral-12">

// Secondary text (supporting content)
<p className="text-neutral-11">

// Accent text (links, interactive)
<a className="text-primary-11 hover:text-primary-12">

// Muted text (metadata, timestamps)
<span className="text-neutral-9">
```

### Font Weight Scale

| Weight | Class           | Use For                   |
| ------ | --------------- | ------------------------- |
| 400    | `font-normal`   | Body text                 |
| 500    | `font-medium`   | Buttons, emphasized text  |
| 600    | `font-semibold` | Subheadings, labels       |
| 700    | `font-bold`     | Headings, strong emphasis |

---

## Spacing Conventions

### Consistent Spacing Scale

Prefer these spacing values for consistency:

| Size | Value | Use For                    |
| ---- | ----- | -------------------------- |
| 1    | 4px   | Tight gaps (icon + text)   |
| 2    | 8px   | Small gaps, inline spacing |
| 3    | 12px  | Medium gaps                |
| 4    | 16px  | Standard padding, gaps     |
| 6    | 24px  | Section padding            |
| 8    | 32px  | Large spacing              |

### Gap vs Margin

Prefer `gap` over margins for flex/grid layouts:

```tsx
// GOOD - using gap
<div className="flex items-center gap-3">
  <Icon />
  <span>Text</span>
</div>

// AVOID - using margins
<div className="flex items-center">
  <Icon className="mr-3" />
  <span>Text</span>
</div>
```

### Stack Spacing

Use `space-y-*` for vertical stacks:

```tsx
<div className="space-y-4">
  <Card />
  <Card />
  <Card />
</div>
```

---

## Interactive States

### State Order

Apply states in this order: base, hover, focus, active, disabled

```tsx
<button className="
  bg-primary-9 text-primary-foreground  // Base — never hardcode text-white
  hover:bg-primary-10                   // Hover  — one background step
  focus-visible:ring-2 focus-visible:ring-primary-8  // Focus — always this ring
  active:bg-primary-11                  // Active — two steps
  disabled:opacity-50                   // Disabled
">
```

### Focus Visible

Use `focus-visible` instead of `focus` for keyboard-only focus:

```tsx
// Shows focus ring only for keyboard navigation
<button className="focus-visible:ring-2 focus-visible:ring-primary-8">
```

### Transition Best Practices

Duration and easing are tokens (`--motion-fast`, `--motion-ease`) wired into
Tailwind's transition defaults, so a bare `transition-colors` already means
120ms on the design curve. **Do not write your own `duration-*` or `ease-*`.**

```tsx
// Correct — inherits 120ms / cubic-bezier(0.2, 0, 0.38, 1)
<button className="transition-colors">

// Correct — an explicit property list, still on the token timing
<div className="transition-[color,background-color,border-color,box-shadow]">

// WRONG — geometry never moves on hover (rule 5). Scaling a control nudges
// every sibling's optical alignment in a toolbar.
<div className="transition-transform hover:scale-105">
```

A transform driven by **state** rather than hover is fine — the switch thumb's
position _is_ its state. See
[rule 5](./DESIGN-LANGUAGE.md#5-interaction-changes-colour-never-size).

### Disabled States

```tsx
<button className="
  disabled:opacity-50
  disabled:cursor-not-allowed
  disabled:pointer-events-none
">
```

---

## Dark Mode

How the mode is applied, and when a `dark:` variant is still right: [THEMING.md](THEMING.md#dark-mode).

---

## Performance Tips

### Avoid Dynamic Class Generation

```tsx
// BAD - Tailwind can't detect this
<div className={`p-${size}`}>

// GOOD - Use explicit classes
<div className={size === 'lg' ? 'p-6' : 'p-4'}>
```

### Use Object Syntax for Conditional Classes

```tsx
// Clean conditional classes
const className = ['base-styles', isActive && 'active-styles', isDisabled && 'disabled-styles']
  .filter(Boolean)
  .join(' ');
```

### Prefer Utility Classes Over Custom CSS

```tsx
// GOOD - Tailwind utilities
<div className="flex items-center justify-between p-4">

// AVOID - Custom CSS when utilities exist
<div style={{ display: 'flex', padding: '16px' }}>
```

---

## Common Mistakes

### 1. Using Wrong Color Step

```tsx
// BAD - step 9 is for solid backgrounds, not text
<p className="text-primary-9">

// GOOD - step 11 is for text
<p className="text-primary-11">
```

### 2. Hardcoding Colors

```tsx
// BAD - doesn't respect theme
<div className="bg-white text-black">

// GOOD - uses theme colors
<div className="bg-neutral-1 text-neutral-12">
```

### 3. Missing Responsive Prefixes

```tsx
// BAD - padding too large on mobile
<div className="p-8">

// GOOD - responsive padding
<div className="p-4 md:p-8">
```

### 4. Inconsistent Rounding

Radius is a three-tier hierarchy (`rounded-control` / `-surface` / `-window`) assigned by element
scale, never `rounded-md` / `-lg` / `-xl`: [rule 1](./DESIGN-LANGUAGE.md#1-radius-is-a-hierarchy-not-a-value).

### 5. Z-Index Conflicts

Never hand-write an overlay z-index. The contract is five named constants in
`packages/react-ui/src/lib/z-index.ts`:

| Constant    | Value | Use for                                                                                                         |
| ----------- | ----- | --------------------------------------------------------------------------------------------------------------- |
| `Z_POPOVER` | 40    | Transient positioners — Popover, PreviewCard                                                                    |
| `Z_DIALOG`  | 50    | Modal surfaces — Dialog, AlertDialog, BottomSheet                                                               |
| `Z_TOOLTIP` | 60    | Floats above every other overlay                                                                                |
| `Z_TOAST`   | 55    | The toast viewport — above modals so a confirmation fired over a sheet is visible, below tooltips and listboxes |
| `Z_LISTBOX` | 70    | An open `Select` or `Combobox` listbox, or an open `Menu` — topmost, clears the modal stack                     |

The listbox tier is deliberately **above** the modal tier: a `Select` or a
`Menu` opened inside a dialog or a drawer must render over it. Putting either at
`Z_POPOVER` is the specific bug this ordering exists to prevent. See
[COMPONENTS.md](COMPONENTS.md#z-index).

---

## Component Checklist

When creating or modifying components, verify:

- [ ] Colors use semantic scale (neutral-11 for text, not neutral-6)
- [ ] Touch targets are 44px+ below `md` and on a coarse pointer
- [ ] Focus states are visible
- [ ] Transitions are a bare `transition-colors` — 120ms on the design curve, with no
      `duration-*` or `ease-*` of the component's own
      ([rule 5](DESIGN-LANGUAGE.md#5-interaction-changes-colour-never-size)). Accordion and
      Collapsible height transitions are layout, not colour, and stay as they are.
- [ ] Works in both light and dark mode
- [ ] Responsive on all breakpoints
