# Theme Customization

## Overview

The design system uses **Base UI** for headless components and **Tailwind CSS v4** for styling, shared across every frontend app (today notes-app-worker) through **`@workers/react-ui`**. Colors are generated algorithmically using an **OKLCH color engine** (`packages/react-ui/src/theme/oklch.ts`, exported from `@workers/react-ui/theme`) that produces 12-step scales from any hue angle (0-360°).

The theme is applied at runtime by `applyTheme()` which sets CSS variables on the document root. All theme colors are dynamic — no hardcoded color values in CSS.

---

## Color System

### OKLCH Color Engine

Colors are generated using the [OKLCH perceptual color space](https://bottosson.github.io/posts/oklab/) which provides uniform appearance across all hues. The pipeline is:

```
OKLCH(Lightness, Chroma, Hue) → OKLab → Linear sRGB → sRGB → Hex
```

Out-of-gamut colors are clamped to sRGB via binary search (reducing chroma while preserving lightness).

### 12-Step Color Scale

Each color scale has 12 steps designed for specific use cases:

| Step | Use Case                         | Example Class                        |
| ---- | -------------------------------- | ------------------------------------ |
| 1-2  | App/component backgrounds        | `bg-primary-1`, `bg-primary-2`       |
| 3    | Normal UI element backgrounds    | `bg-primary-3`                       |
| 4    | Hovered UI element backgrounds   | `hover:bg-primary-4`                 |
| 5    | Pressed/selected backgrounds     | `bg-primary-5`                       |
| 6    | Subtle borders (non-interactive) | `border-primary-6`                   |
| 7    | Interactive component borders    | `border-primary-7`                   |
| 8    | Strong borders, focus rings      | `border-primary-8`, `ring-primary-8` |
| 9    | Solid backgrounds (buttons)      | `bg-primary-9`                       |
| 10   | Hovered solid backgrounds        | `hover:bg-primary-10`                |
| 11   | Low-contrast text                | `text-primary-11`                    |
| 12   | High-contrast text               | `text-primary-12`                    |

### Foreground Text on Solid Backgrounds (Steps 9-10)

Every color scale has a paired text utility that automatically provides the
correct text color for solid backgrounds, determined by computing actual WCAG
contrast ratios against both white and a dark candidate and picking whichever
wins.

**The suffix differs by scale**, and this trips people up:
`primary`, `neutral` and `destructive` use **`-foreground`**; `warning`, `info`,
`yellow` and the chart scales use **`-contrast`**. (`applyTheme` remaps the
engine's internal `error` key to the CSS name `destructive`, and switches its
suffix at the same time — `src/theme/index.ts:259-267`.)

**Available contrast utilities:**

| Utility                       | Usage                                       |
| ----------------------------- | ------------------------------------------- |
| `text-primary-foreground`     | On `bg-primary-9` / `bg-primary-10`         |
| `text-destructive-foreground` | On `bg-destructive-9` / `bg-destructive-10` |
| `text-warning-contrast`       | On `bg-warning-9` / `bg-warning-10`         |
| `text-info-contrast`          | On `bg-info-9` / `bg-info-10`               |
| `text-yellow-contrast`        | On `bg-yellow-9` / `bg-yellow-10`           |
| `text-neutral-foreground`     | On `bg-neutral-9` / `bg-neutral-10`         |

```tsx
// Always pair bg-{scale}-9 with its -foreground or -contrast utility
<button className="bg-primary-9 text-primary-foreground">Save</button>
<button className="bg-destructive-9 text-destructive-foreground">Delete</button>
<div className="bg-yellow-9 text-yellow-contrast">Unsaved</div>
```

**Anti-patterns — never do these:**

```tsx
// WRONG: hardcoded text-white may fail WCAG at high lightness
<button className="bg-destructive-9 text-white">Delete</button>

// WRONG: hardcoded step-12 may fail WCAG at low lightness
<div className="bg-warning-9 text-warning-12">Warning</div>

// CORRECT: always use the contrast utility
<button className="bg-destructive-9 text-destructive-foreground">Delete</button>
```

Note: chart colors DO have contrast utilities — `--color-chart-1-contrast`
through `--color-chart-5-contrast` are declared in `@theme`, so
`text-chart-N-contrast` is valid. Use them when labelling a filled mark.

### Color Scales

All scales are generated dynamically from hue angles:

- **`primary`** — brand color, configured via the primary hue (0-360°)
- **`neutral`** — neutral tones, subtly tinted with the primary hue for harmony
- **`destructive`** (hue 25°) — error states, destructive actions. Note the
  engine's `SEMANTIC_HUES` key is still `error`; only the emitted CSS name is
  `destructive`
- **Warning** (hue 55°) — Warning states, caution indicators
- **Info** (hue 235°) — Informational alerts, secondary actions
- **Yellow** (hue 85°) — Draft status, unsaved changes indicators

### Chart Colors

A tetradic palette is generated by rotating the accent hue by 90°, 180°, 270°, and 45°. These are available as `--chart-2` through `--chart-5` CSS variables, each with extended steps (3, 6, 10, 11). `chart-1` is always the accent colour.

```tsx
// Chart legend badges
<span className="bg-chart-1 text-chart-1-contrast px-2 py-0.5 rounded-control">Series A</span>
<span className="bg-chart-2 text-chart-2-contrast px-2 py-0.5 rounded-control">Series B</span>

// Available step variants per chart color:
// bg-chart-N      — step 9 (solid fill)
// bg-chart-N-3    — step 3 (light background)
// bg-chart-N-6    — step 6 (border)
// bg-chart-N-10   — step 10 (hover solid)
// bg-chart-N-11   — step 11 (text/stroke)
// text-chart-N-contrast — accessible text on bg-chart-N
```

---

## Customizing the Accent Color

### Via Settings UI

Open **Settings > Theme** to change the accent color:

1. Pick from 12 **preset hue swatches** (Rose, Coral, Amber, Yellow, Lime, Forest, Teal, Sky, Ocean, Indigo, Purple, Magenta)
2. Or use the **continuous hue slider** (0-360°) for any color

Changes apply immediately; an app with server-side preference sync also persists them to the account.

### Programmatically

```typescript
// The shared `@workers/react-ui/theme` entry exports both the runtime engine
// (applyTheme, generators) AND the React binding: `ThemeProvider` / `useTheme`.
const { setPrimaryHue, setMode, setLightness, setChroma } = useTheme();

// Set accent to ocean blue
setPrimaryHue(235);

// Set to dark mode
setMode('dark');

// Set lightness (0-100, maps to OKLCH L 0.0-1.0 for step 9)
setLightness(70);

// Set chroma/saturation (0-40, maps to OKLCH C 0.00-0.40 for step 9)
setChroma(25);
```

### Preset Hues

| Name   | Hue  | Name    | Hue  |
| ------ | ---- | ------- | ---- |
| Rose   | 0°   | Teal    | 175° |
| Coral  | 25°  | Sky     | 210° |
| Amber  | 55°  | Ocean   | 235° |
| Yellow | 90°  | Indigo  | 265° |
| Lime   | 125° | Purple  | 295° |
| Forest | 145° | Magenta | 330° |

---

## OKLCH Seed Controls (Lightness & Saturation)

The theme engine accepts any OKLCH value as a starting/seed color for step 9 (the hero color). Three sliders control the three OKLCH axes:

### Hue (H): 0-360°

Controls the color identity. Already documented above.

### Lightness (L): 0-100

Maps to OKLCH lightness 0.0-1.0 for step 9. Default: **59** (L=0.59).

- Affects steps 9 and 10 only — other steps keep fixed lightness to preserve the UI hierarchy
- Step 10 tracks step 9 with a small offset (hover state)
- In **dark mode** the rendered step 9 lightness is `max(L, 1-L)`: a low seed mirrors upward so a
  dark accent (like the shadcn base presets at L 20-22) becomes near-white instead of vanishing
  against the dark page. Seeds at L >= 50 render identically in both modes.
- Higher lightness triggers dark contrast text via WCAG contrast ratio comparison
- **lightness=59** (default) — all hues use white contrast text
- **lightness=90** — all hues use dark contrast text

### Saturation / Chroma (C): 0-40

Maps to OKLCH chroma 0.00-0.40 for step 9. Default: **19** (C=0.19). Other steps scale proportionally.

- **chroma=0** — fully grayscale palette
- **chroma=19** (default) — current baseline saturation
- **chroma=40** — maximum saturation (gamut mapping clamps for some hues)

### Usage

Adjust via **Settings > Theme** sliders, or programmatically:

```typescript
const { setLightness, setChroma } = useTheme();
setLightness(70); // Brighter step 9
setChroma(25); // Higher saturation
```

Preferences are stored in localStorage (and, in an app with a sync adapter, synced to the account). Migrating an older stored shape is the app's storage adapter's job.

---

## Secondary Accent

A second brand hue, off by default. Full rules in
[DESIGN-LANGUAGE.md](./DESIGN-LANGUAGE.md#9-primary-commands-secondary-classifies)
— this is the engine half.

`applyTheme`'s optional 7th argument is a `SecondaryPreference`:

```ts
import { applyTheme, resolveSecondary, checkHueCollision } from '@workers/react-ui/theme';

// 'off' (the default) writes nothing. 'harmony' takes the first rotation of the
// selected preset. 'custom' takes a hand-picked hue.
applyTheme('light', 263, 59, 19, 'triadic', {}, { source: 'custom', hue: 320, lock: true });
```

It writes `--secondary-{2,3,6,7,9,10,11,12}` (eight steps — 4, 5 and 8 are
interaction states, which are always primary) plus an AA-checked
`--secondary-foreground`, and repoints `--chart-2` so a chart series and a
category chip share a colour. `--chart-3…5` and `--chart-palette-size` are
untouched.

Lightness and chroma inherit from the primary unless `lock: false`, and then
only within ±8 L / ±6 C — only hue is genuinely free, so the two accents cannot
fight for weight.

**The guardrail is advisory, and lives here rather than in the engine's write
path.** It checks three things: the four semantic hues (`getSemanticHues` shifts
error / warning / info / yellow up to 15° _toward_ the primary, so unsafe hues
move per product), the primary itself, and every harmony rotation that still
owns a `--chart-3…5` slot.

```ts
checkHueCollision(23, 263, 'triadic');
// { ok: false, conflict: 'error', delta: 13, suggestion: 346 }

// The same hue can be safe under one preset and not another, because the
// surviving rotations differ. 320° clears everything under triadic:
checkHueCollision(320, 263, 'triadic');
// { ok: true, conflict: null, delta: 180, suggestion: null }

// …but under tetradic the fourth rotation (308°) owns --chart-5:
checkHueCollision(320, 263, 'tetradic');
// { ok: false, conflict: 'chart-5', delta: 12, suggestion: 326 }
```

`harmony` is required, not optional, so a caller cannot get a partial verdict by
omitting it. A settings UI that renders one row per preset must pass **that
row's** harmony, not the currently selected one — picking the row switches to it.

The rotation threshold (`MIN_CHART_DELTA`, 18°) is deliberately looser than the
semantic one (24°): a semantic collision is a meaning failure, a rotation
collision is a legibility failure between two series that also differ by position
and legend label. The **first** rotation is never reported, because that is the
slot a resolved secondary overwrites.

At hue 263 **no** harmony preset clears, which is why a manual hue must be
selectable. `resolveSecondary` still returns whatever hue it was asked for —
auto-snapping would silently change a deliberate choice — so a UI that offers
the secondary must call `checkHueCollision` and surface the result.

---

## Dark Mode

Dark mode is controlled by the `mode` preference (`'light'`, `'dark'`, or `'system'`).

The `applyTheme()` function:

- Toggles the `.dark` class on `<html>`
- Generates dark-mode scales (inverted lightness curve)
- Sets `--color-background` to `#ffffff` (light) or `#111111` (dark)

When mode is `'system'`, changes to `prefers-color-scheme` are detected automatically via a `matchMedia` listener.

Colours adapt through the CSS variables in `@workers/react-ui/styles/tokens.css` (imported by
`styles/app.css`), so a component needs no `dark:` variant for colour. Use one only for a
difference beyond colour, such as a different border role. Elevation never needs one: the two
shadow tokens resolve through the same OKLCH alpha in either mode, and an element that seems to
want a mode-specific shadow should not have one
([rule 3](./DESIGN-LANGUAGE.md#3-shadow-is-only-for-things-that-float)).

---

## Theme Persistence

> Persistence **shape** is per-app: each app owns its own localStorage key,
> migration, and (optionally) server sync. The shared `ThemeProvider`
> (`@workers/react-ui/theme`) owns the state, the apply call, OS-follow and sync
> orchestration; each app injects a `ThemeStorageAdapter` for its own key and
> serialization (notes uses `notes:theme-mode`, the manifest's `themeStorage.storageKey`).

### API Sync

An app with a preferences API also injects a `ThemeSyncAdapter`. For authenticated users, preferences sync to `/api/preferences` with 1-second debouncing. Server preferences override localStorage on login.

---

## UI Components

> **Full component inventory**: See [COMPONENTS.md](COMPONENTS.md) for all components, Base UI integration status, and wrapping patterns.

Shared reusable components are exported from `@workers/react-ui`:

### Button

```tsx
import { Button } from '@workers/react-ui';
import { Save, Trash2, ArrowRight, Plus } from 'lucide-react';

// Variants: solid (default), outline, ghost, link
<Button variant="solid">Primary</Button>
<Button variant="outline">Secondary</Button>
<Button variant="ghost">Subtle</Button>
<Button variant="link">Link Style</Button>

// Colors: accent (default), danger, warning, info, neutral.
// There is no `success` — it resolved to the primary scale, so it rendered
// identically to `accent` (rule 7). Use `accent` and pair it with a word.
<Button color="accent">Default</Button>
<Button color="danger">Delete</Button>
<Button color="warning">Caution</Button>
<Button color="info">Learn More</Button>
<Button color="neutral">Cancel</Button>

// Combine variant + color
<Button variant="outline" color="danger">Cancel</Button>
<Button variant="ghost" color="info">Details</Button>

// Sizes: sm, md (default), lg
<Button size="sm">Small</Button>
<Button size="md">Medium</Button>
<Button size="lg">Large</Button>

// With icons (Lucide React)
<Button leftIcon={Save}>Save</Button>
<Button rightIcon={ArrowRight}>Continue</Button>
<Button leftIcon={Trash2} color="danger">Delete</Button>
<Button leftIcon={Plus} rightIcon={ArrowRight}>Add Item</Button>

// Loading state
<Button loading>Loading...</Button>
<Button loading loadingText="Saving...">Save</Button>

// Full width (for forms)
<Button fullWidth>Submit</Button>

// Icon-only buttons (requires aria-label for accessibility)
<Button leftIcon={Plus} aria-label="Add new item" />
<Button leftIcon={Trash2} color="danger" aria-label="Delete" />
```

**Button Props:**

| Prop          | Type                                                       | Default    | Description                                |
| ------------- | ---------------------------------------------------------- | ---------- | ------------------------------------------ |
| `variant`     | `'solid' \| 'outline' \| 'ghost' \| 'link'`                | `'solid'`  | Visual style                               |
| `color`       | `'accent' \| 'danger' \| 'warning' \| 'info' \| 'neutral'` | `'accent'` | Semantic color                             |
| `size`        | `'sm' \| 'md' \| 'lg'`                                     | `'md'`     | Button size                                |
| `loading`     | `boolean`                                                  | `false`    | Shows spinner, disables button             |
| `loadingText` | `string`                                                   | -          | Text during loading (defaults to children) |
| `leftIcon`    | `LucideIcon \| ReactNode`                                  | -          | Icon before text                           |
| `rightIcon`   | `LucideIcon \| ReactNode`                                  | -          | Icon after text                            |
| `fullWidth`   | `boolean`                                                  | `false`    | Makes button 100% width                    |

### Input

```tsx
import { Input } from '@workers/react-ui';

// Scale: sm, md (default), lg
<Input scale="lg" placeholder="Enter text..." />;
```

### Alert

```tsx
import { Alert } from '@workers/react-ui';

// Variants: info (default), warning, error, draft.
// The axis matches Badge's colours exactly — the same intent is the same scale
// in every component (rule 7). `success` was removed; `warning` moved off the
// yellow scale onto `warning`, which is what yellow's removal freed up.
<Alert variant="info">Sync runs every 15 minutes.</Alert>
<Alert variant="error">Something went wrong.</Alert>
<Alert variant="draft">You have unsaved changes.</Alert>
```

### Spinner

```tsx
import { Spinner } from '@workers/react-ui';

// Sizes: sm, md (default), lg
<Spinner size="lg" />;
```

### Card

Compound component for content sections with header, body, and footer.

```tsx
import { Card } from '@workers/react-ui';
import { Card, CardHeader, CardContent, CardFooter } from '@workers/react-ui';
import { User, Settings } from 'lucide-react';

// Basic card
<Card>
  <p>Simple content</p>
</Card>

// With header (icon + title)
<Card variant="subtle" radius="xl">
  <CardHeader icon={User}>
    <h2 className="text-heading text-neutral-12">Profile</h2>
  </CardHeader>
  <CardContent>
    <p>Card content goes here</p>
  </CardContent>
</Card>

// With footer
<Card variant="subtle">
  <CardHeader icon={Settings}>
    <h3 className="font-semibold text-neutral-12">Settings</h3>
  </CardHeader>
  <CardContent>
    <p>Configure your preferences</p>
  </CardContent>
  <CardFooter>
    <Button>Save Changes</Button>
  </CardFooter>
</Card>

// Variants: default, subtle. (`elevated` is deprecated and renders as
// `default`: a card is in normal flow and cannot be dismissed, so it does not
// float and casts no shadow — rule 3.)
<Card variant="default">Border, page surface</Card>
<Card variant="subtle">One step up the surface ladder — tonal, not elevated</Card>

// Sizes: sm, md (default), lg
<Card size="sm">Compact padding</Card>
<Card size="lg">Spacious padding</Card>

// Border radius tier: md = control, lg = surface (default), xl = window.
// All three derive from the user's --radius preference (rule 1).
<Card radius="xl">Window-scale corners</Card>
```

**Card Props:**

| Prop      | Type                                  | Default     | Description                                                       |
| --------- | ------------------------------------- | ----------- | ----------------------------------------------------------------- |
| `variant` | `'default' \| 'elevated' \| 'subtle'` | `'default'` | Visual style. `elevated` is **deprecated** — renders as `default` |
| `size`    | `'sm' \| 'md' \| 'lg'`                | `'md'`      | Padding preset                                                    |
| `radius`  | `'md' \| 'lg' \| 'xl'`                | `'lg'`      | Radius tier: control / surface / window                           |

`Card` has **no** compound statics — `CardHeader` / `CardContent` / `CardFooter` /
`CardAction` are standalone exports and must be imported by name.

**CardHeader Props:**

| Prop        | Type                                         | Default    | Description               |
| ----------- | -------------------------------------------- | ---------- | ------------------------- |
| `icon`      | `LucideIcon`                                 | -          | Icon in colored container |
| `iconColor` | `'accent' \| 'info' \| 'warning' \| 'error'` | `'accent'` | Icon container color      |

---

## Tailwind Utilities

Common patterns used throughout the app:

### Layout

```tsx
// Responsive container (recommended - see Responsive Design docs)
<div className="container-responsive">

// Fixed container
<div className="max-w-4xl mx-auto px-4">

// Flexbox
<div className="flex items-center justify-between gap-4">

// Grid (responsive)
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
```

### Typography

**Responsive typography classes** (recommended - see [Responsive Design](RESPONSIVE.md)):

```tsx
// Page titles (scales 30px → 48px)
<h1 className="text-display text-neutral-12">Page Title</h1>

// Section titles (scales 24px → 30px)
<h2 className="text-heading text-neutral-12">Section Title</h2>

// Descriptions (scales 16px → 18px)
<p className="text-subheading text-neutral-11">Description</p>
```

**Fixed typography** (use when responsive scaling not needed):

```tsx
// Fixed headings
<h1 className="text-4xl font-bold text-neutral-12">Title</h1>
<h2 className="text-2xl font-semibold text-neutral-12">Subtitle</h2>

// Body text
<p className="text-neutral-11">Secondary text</p>
<span className="text-sm text-neutral-11">Small text</span>

// Labels
<div className="text-xs font-bold text-neutral-11 uppercase">Label</div>
```

### Cards

Use the `Card` component for structured content or inline Tailwind for simple cases:

```tsx
// Recommended: Use Card component
import { Card } from '@workers/react-ui';

<Card variant="default">
  Card content
</Card>

// Alternative: Inline Tailwind (for one-off cases). Surface and border roles,
// not raw neutral steps; a card is in normal flow, so it has no shadow.
<div className="bg-surface-page border border-border-structural rounded-surface p-6">
  Card content
</div>
```

---

## Color Accessibility

The OKLCH engine is designed to meet **WCAG 2.1 AA** contrast requirements:

- Steps 11-12 pass contrast on steps 1-2 backgrounds
- Step 9 (solid) uses `text-{scale}-contrast` — dynamically computed via `wcagContrastRatio()` in `applyTheme()`
- All scales (accent, error, warning, info, yellow, gray) have contrast variables
- The contrast system compares actual WCAG ratios of both white and dark text candidates, always choosing whichever achieves higher contrast

**Contrast color resolution:**

| Scale            | Default (L=59, C=19) | High lightness (L=90) |
| ---------------- | -------------------- | --------------------- |
| Accent           | White text           | Dark text             |
| Error (hue 25)   | White text           | Dark text             |
| Warning (hue 55) | White text           | Dark text             |
| Info (hue 235)   | White text           | Dark text             |
| Yellow (hue 85)  | White text           | Dark text             |
| Gray             | White text           | Dark text             |

**Testing tools:**

- Chrome DevTools - Contrast checker
- [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/)
- `wcagContrastRatio(hex1, hex2)` utility in `packages/react-ui/src/theme/oklch.ts` (exported from `@workers/react-ui/theme`)

---

## Adding New Semantic Scales

To add a new semantic color scale:

1. **Add a hue entry** in `packages/react-ui/src/theme/oklch.ts` → `SEMANTIC_HUES`:

```typescript
export const SEMANTIC_HUES = {
  error: 25, // Red
  warning: 55, // Amber
  info: 235, // Blue
  yellow: 85, // Yellow
  success: 150, // Green (new)
} as const;
```

2. **Add Tailwind mappings** in `packages/react-ui/src/styles/tokens.css` → `@theme` block:

```css
@theme {
  --color-success-1: var(--success-1);
  --color-success-2: var(--success-2);
  /* ... steps 3-12 */
}
```

The `applyTheme()` function automatically generates all 12 steps for every key in `SEMANTIC_HUES`.

### Semantic Lightness/Chroma Clamping

Semantic colors are clamped to safe ranges to ensure they remain recognizable regardless of user settings:

- **Lightness**: clamped to `[45, 70]` (`SEMANTIC_LIGHTNESS_RANGE`) — prevents semantic colors from becoming too dark or too bright to distinguish
- **Chroma**: clamped to `[10, 25]` (`SEMANTIC_CHROMA_RANGE`) — ensures semantic colors are always visibly colored, never fully desaturated

This means if a user sets lightness=20 or chroma=0, semantic scales will still use L=45 and C=10 respectively.

### Semantic Hue Shifting

Each semantic hue shifts up to 15° toward the accent hue for visual cohesion while keeping colors recognizable. For example, with accent hue=200 (blue), the error hue shifts from 25° to 40° (still red, but slightly warmer).

3. **Use in components**:

<!-- doc-oracle: allow D6 reason="worked example of adding a scale that deliberately does not exist yet" expires=2027-01-31 -->

```tsx
<div className="bg-success-3 text-success-11 border border-success-7">Success message</div>
```

> `success` is the hypothetical being added by this walk-through — it is **not**
> a scale in the design system. The real semantic scales are
> `destructive`, `warning`, `info` and `yellow`.

---

## Key Source Files

**Shared design system (`@workers/react-ui`):**

| File                                       | Purpose                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------- |
| `packages/react-ui/src/theme/oklch.ts`     | OKLCH color engine — conversions, scale generation, contrast detection    |
| `packages/react-ui/src/theme/index.ts`     | Theme application — `applyTheme()`, `getResolvedMode()`, exports          |
| `packages/react-ui/src/theme/provider.tsx` | Shared React binding — `ThemeProvider` / `useTheme` / `useThemeSignature` |
| `packages/react-ui/src/theme/adapter.ts`   | Storage/sync adapters — `createLocalStorageThemeAdapter`, `bootTheme`     |
| `packages/react-ui/src/theme/presets.ts`   | `THEME_PRESETS` (shadcn-matched preset hues)                              |
| `packages/react-ui/src/styles/tokens.css`  | CSS variable fallbacks and Tailwind `@theme` mappings                     |
| `packages/react-ui/src/styles/app.css`     | Shared CSS entry: imports tokens + package-relative `@source`             |

**Per-app** — the provider is shared; each app injects its own storage/sync
adapter and picker UI (see [Theme Persistence](#theme-persistence)).

---

## Related Documentation

- [Responsive Design](RESPONSIVE.md) - Breakpoints, responsive utilities, touch targets
- [Styling Guidelines](STYLING.md) - Tailwind patterns and conventions
- [Components](COMPONENTS.md) - Component inventory and Base UI conventions
- [Design system index](README.md) - What lives where
- [@workers/react-ui README](../README.md) - Package API/contract reference
- [Tailwind CSS v4](https://tailwindcss.com/docs) - Utility class documentation
- [Base UI](https://base-ui.com) - Headless component documentation
