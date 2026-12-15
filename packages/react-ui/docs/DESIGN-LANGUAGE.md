# Design Language

Nine rules. The first eight exist because the library had no stated point of
view, so every component made its own local choice: one `--radius` with six
ad-hoc derivations layered on top, four different neutral steps all meaning "a
border", shadows on things that do not float, and a `success` colour that
resolved to the primary scale and so rendered identically to `accent`. The
ninth adds the one thing the palette was missing rather than removing an
ambiguity — a second hue that classifies.

Nothing here is a preference. Each rule replaces a judgement call with a lookup,
which is the whole point: **if two people can reasonably disagree about which
value to use, the rule is not finished.**

> Component authoring conventions are in [COMPONENTS.md](./COMPONENTS.md#variants-cva);
> the colour engine is in [THEMING.md](./THEMING.md); everything else in
> [STYLING.md](./STYLING.md).

---

## 1. Radius is a hierarchy, not a value

Three tokens, assigned by **element scale and nothing else**.

| Token         | Utility           | Value\* | Use for                                                                                                                                               |
| ------------- | ----------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--r-control` | `rounded-control` | 3px     | button, icon button, icon tile, input, checkbox, badge, chip, nav item, segment, kbd, menu item, select item, inline `<code>`, `<mark>`, skeleton bar |
| `--r-surface` | `rounded-surface` | 6px     | card, panel, table, media, chart figure, alert, fenced `<pre>`, message bubble                                                                        |
| `--r-window`  | `rounded-window`  | 10px    | dialog, sheet, drawer, menu, popover                                                                                                                  |

Circles (`rounded-full`) only where the thing genuinely is a circle — avatar,
status dot, slider thumb, switch thumb. Never as a "soft" look.

**When the table does not name your element**, three questions settle it, in
order:

1. **Is it a placeholder?** A skeleton takes the tier of the thing it stands in
   for. A shimmer bar standing in for a line of text is `control`; one standing
   in for a whole card is `surface`.
2. **Is it text-scale or block-scale?** Inline `<code>` and `<mark>` sit inside a
   line and take `control`; a fenced `<pre>` is a block and takes `surface`.
3. **Can you click it?** `control` is for things you operate. A message bubble
   holds content and is not interactive, so it is `surface` despite its size.

\* **The tiers derive from `--radius`, they are not hard-coded.** `--radius` is a
live user preference: `applyTheme()` writes it as an inline style on `<html>`
from the ShapeSection slider. The tiers are `calc(var(--radius) * 0.375 | 0.75 |
1.25)`, chosen so they evaluate to exactly 3 / 6 / 10px at the 0.5rem default.
Move the slider and the whole hierarchy scales with it, keeping its proportions.

Hard-coded 3/6/10px would leave the settings slider animating its own preview while
every real component ignored it.

**Never** write `rounded-md` / `rounded-lg` / `rounded-xl`. Those are stock
Tailwind values (0.375 / 0.5 / 0.75rem) with no relationship to this system —
using one silently opts that element out of the user's radius preference.

## 2. One border colour, one weight

1px, and two roles. Which applies is never a judgement call.

| Token                  | Utility                     | Scale step  | Use for                                            |
| ---------------------- | --------------------------- | ----------- | -------------------------------------------------- |
| `--border-structural`  | `border-border-structural`  | `neutral-6` | dividers, card edges, table lines, menu separators |
| `--border-interactive` | `border-border-interactive` | `neutral-7` | input rest, outline button, anything you can click |

Nothing in the system draws a border at any other neutral step.

Chromatic components express the same _roles_ on their own scale — an outline
danger button is `border-destructive-7`, because step 7 is the interactive-border
step and the colour carries the semantic, and a destructive `SettingsPanel`'s
edge is `border-destructive-6`, because a card edge is structural. The `neutral`
case names the role token directly, because there is no semantic to carry.

## 3. Shadow is only for things that float

Two tokens. Both are overlays. There is no third tier.

| Token                 | Utility          | Use for                                      |
| --------------------- | ---------------- | -------------------------------------------- |
| `--elevation-overlay` | `shadow-overlay` | menu, popover, tooltip, select listbox       |
| `--elevation-window`  | `shadow-window`  | dialog, alert dialog, bottom sheet, lightbox |

**If you cannot dismiss it, it has no shadow.** Anything in normal document flow
— cards, table rows, segmented-control thumbs, slider and switch thumbs, sticky
headers — separates by tone or by border, never by elevation.

## 4. Surfaces separate tonally

One ladder, shared by every product. It is most of why they read as related
even at different accent hues.

| Token               | Utility              | Scale step  | Use for                                        |
| ------------------- | -------------------- | ----------- | ---------------------------------------------- |
| `--surface-page`    | `bg-surface-page`    | `neutral-1` | page ground, card face, popover face           |
| `--surface-chrome`  | `bg-surface-chrome`  | `neutral-2` | rail, app bar, table header, subtle card       |
| `--surface-control` | `bg-surface-control` | `neutral-3` | resting control, selected row, segmented track |

These are _resting surface roles_. A state is not a surface role — but **if a
state lands on a step that has a role, name the role**: `hover:bg-surface-control`,
not `hover:bg-neutral-3`. They are the same paint, since
`--surface-control: var(--neutral-3)`, so this is a naming rule rather than a
colour one, and it is what `pnpm run tokens:check` enforces.

Where no role exists the raw scale is correct and expected: `hover:bg-primary-3`
is chromatic, so the scale carries the semantic, and `active:bg-neutral-4` names
a step that is not on the ladder at all.

## 5. Interaction changes colour, never size

Hover moves one background step. Active moves two, and solid fills add a 1px
inset press. 120ms, ease-out, on **colour, background-color, border-color and
box-shadow only**.

```
--motion-fast: 120ms;
--motion-ease: cubic-bezier(0.2, 0, 0.38, 1);
```

Both are wired into Tailwind's `--default-transition-duration` /
`--default-transition-timing-function`, so a bare `transition-colors` already
means "120ms on the design curve". **No component should carry its own
`duration-*` or `ease-*`.**

**A link keeps a record.** A link to a page changes colour once visited, to
`--link-visited`: the brand's own hue with its chroma muted, so it stays in the
theme and reads as already seen, and always AA on the page. `TextLink` does it,
and hand-written anchors in running text add `visitedLinkClass`. A router's `Link`
does not: every page of an app has been visited, so it would say nothing.

**Geometry never moves on hover.** No `hover:scale-*`, no `hover:translate-*`, no
`transition-transform` driven by hover. Scaling a button nudges every sibling's
optical alignment in a toolbar, and it is the loudest generic-product tell there
is. A transform driven by _state_ is fine — the switch thumb's position **is** its
state.

## 6. One focus ring, unconditionally

2px `ring-primary-8`, 2px offset, identical on every focusable element.

```
focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8
```

Never restyled per component, never per colour, **never removed**. A danger
button that focused red made keyboard focus look like a validation failure; an
invalid input that focused red said "you did something wrong" to someone who had
only just tabbed in. Error state is carried by the _border_.

Use `focus-visible:ring-inset` where an outer ring would be clipped by a parent's
rounding (the segmented control's track).

## 7. Semantics are exclusive

Five intents, one scale each, **the same scale in every component**.

| Intent                | Scale         | Badge / Alert | Button    |
| --------------------- | ------------- | ------------- | --------- |
| brand emphasis        | `primary`     | `accent`      | `accent`  |
| destructive           | `destructive` | `error`       | `danger`  |
| warning               | `warning`     | `warning`     | `warning` |
| informational         | `info`        | `info`        | `info`    |
| provisional / unsaved | `yellow`      | `draft`       | —         |

`success` is **deleted, not aliased**. It resolved to the primary scale, so a
"Synced" badge was pixel-identical to an accent one and no call site using it was
communicating anything. Resolve each site by intent: `accent` for brand emphasis,
`info` for informational, `draft` for provisional. Where the intent genuinely is
"this succeeded", use `accent` **and pair it with a word**.

Because **status is never colour alone.** A bare coloured dot is unreadable to
anyone who cannot distinguish the hue and silent to a screen reader — `Badge`
warns in development when its `dot` variant has no children.

> The naming split is historical: `Button` says `danger` where `Badge` and
> `Alert` say `error`, and a `tone` prop says `danger` on `AlertDialog` and
> `Menu.Item` but `destructive` on `Meter` and `SettingsPanel`. The _scale_ is
> the contract; the prop name is not.

## 8. Numbers get a numeric ramp

**IBM Plex Sans** and **IBM Plex Mono**, chosen for their figures: unambiguous
1/7, a true tabular set.

Plex is the default `fontSans` in every app and ships eagerly at each app's
entry — a face every first paint uses should not arrive one round-trip late. The
picker (`system` / `inter` / `geist` / `jetbrains-mono`) remains; defaulting to a
named face rather than the operating system's keeps the apps in one face.

`--font-mono` is **not** user-selectable. It carries figures, code and keyboard
glyphs — a design decision, not a taste one.

**`tabular-nums` on every metric, table cell, duration and timestamp.** It only
affects digit glyphs, so applying it to a whole cell costs nothing on text and is
the only way a column of figures actually aligns. `DataTable`'s cell variant
carries it already; hand-rolled tables and stat tiles must add it.

## 9. Primary commands, secondary classifies

A second brand hue, for **category — never for command**.

| Token                    | Utility                     | Use for                                                  |
| ------------------------ | --------------------------- | -------------------------------------------------------- |
| `--secondary-2` / `-3`   | `bg-secondary-2` / `-3`     | tinted ground for a chip or a section band               |
| `--secondary-6` / `-7`   | `border-secondary-6` / `-7` | its edge                                                 |
| `--secondary-9` / `-10`  | `bg-secondary-9` / `-10`    | the one solid fill                                       |
| `--secondary-11`         | `text-secondary-11`         | its text on a light surface                              |
| `--secondary-foreground` | `text-secondary-foreground` | text **on** a `-9` / `-10` fill (AA-checked, as primary) |

Secondary **may** colour a second data series (it is `--chart-2`), a
category/provenance chip, a comparison baseline, or a section mark. It **may
not** colour a button, a link, the focus ring, a hover/selected surface, or
anything a semantic scale already owns. **One solid `-9` fill per view**; past
that, tints — two competing solids is how a second accent becomes noise.

**Eight steps, not twelve.** 1 is a page ground, which a second accent never
owns. 4, 5 and 8 are hover / pressed / strong-border — those are interaction
states, and by rule 5 interaction belongs to the primary. 12 is present, but as
the darkest _tint_ (text on a `-2`/`-3` ground), never as body text.

`applyTheme` writes the scale from the first rotation of the selected harmony
preset (`source: 'harmony'`) or a hand-picked hue (`'custom'`). Lightness and
chroma inherit from the primary so the two never fight for weight; only hue is
free. **`'off'` is the default and writes nothing at all** — no `:root` fallback
exists, so `bg-secondary-9` in a product that has not opted in fails visibly
rather than resolving to a silent grey.

**The guardrail is the interesting part.** `getSemanticHues` shifts error /
warning / info / yellow up to 15° _toward_ the primary, so the unsafe bands move
per product. At hue 263 every one of the four presets lands inside one — triadic
23° is 13° off error, split 53° is 13° off warning, complement 83° is 17° off
yellow, tetradic 353° is 17° off error. That is why manual selection has to
exist. `checkHueCollision` reports the conflict and `nearestClearHue` suggests a
way out; neither is enforced in the engine, because auto-snapping would silently
change a hue someone deliberately chose. The settings UI surfaces it instead.

The check also covers the harmony rotations that still own `--chart-3…5`, at a
looser 18° — the secondary takes `--chart-2`, and a hue clear of every semantic
can still land on a surviving rotation and paint two series identically. That is
why the verdict depends on the harmony preset, and why the same hue can be safe
under triadic and unsafe under tetradic.

> The old shadcn `--secondary` / `--secondary-foreground` aliases (neutral-3 /
> neutral-12) are **deleted, not re-pointed** — with a real second accent the
> name would mean two things. Use `bg-surface-control` and `text-neutral-12`.
> Same call as `color="success"`, for the same reason.

---

## Applying a rule

**Rules 1, 2 and 4 have an oracle, and so does every colour name — run it, do
not grep:**

```bash
pnpm run tokens:check                  # T1 radius, T2 arbitrary radius, T3 literal neutral step,
                                       # T4 a colour name no token declares
pnpm run tokens:check -- --only T1     # one check (space, not `=`)
```

**T4 is the one that catches a silent failure.** `text-fg-default`, `bg-canvas`
and `border-border-subtle` all read like roles, and none is declared in
`tokens.css` — so Tailwind emits no rule, the element renders unstyled, and no
compiler, test or type says so. The legal names are exactly the `--color-*`
entries in `@theme`, plus the five Tailwind always has (`transparent`, `current`,
`inherit`, `white`, `black`). It does not judge Tailwind's stock palette
(`bg-red-500`): that exists, and rule 7 is what says not to use it.

It beats a grep on both sides. It strips comments first, so the `rounded-lg` in
`SegmentedControl.tsx`'s prose is not a false positive; and it derives the legal
vocabulary from `src/styles/tokens.css` rather than restating it, so the fix it
suggests is what tokens.css says. `scripts/oracles/check-design-tokens.mjs` is the
implementation; `SCOPES` there is what it reads, and every UI
workspace in the repo is in it. A new one is swept clean first, then
added — see the scope note in that file's header.

The greps below cover what the oracle does not:

```bash
# rule 2, off-ladder steps — the oracle only knows steps a role points AT (6 and
# 7), so `border-neutral-4/8/12` is invisible to it. The existing ones are
# deliberate: Separator's `muted` variant and MarkdownView's <td> rule are
# lighter on purpose, and the settings panel's step-8/12 borders are hover and
# selection affordances. New ones are not automatically fine.
grep -rn "border-neutral-[489]\|border-neutral-1[12]" packages/react-ui/src

# rule 3 — no shadow outside the two tokens
grep -rn "shadow-\(sm\|md\|lg\|xl\|2xl\)\b" packages/react-ui/src workers/*/src

# rule 5 — no geometry on hover
grep -rn "hover:scale-\|hover:-\?translate-\|transition-transform" packages/react-ui/src workers/*/src
```

Hits are not automatically wrong — a `rounded-full` avatar, a switch thumb's
state transform, and the lightbox's `shadow-window` are all correct. They
are the places to look.

---

## What this deliberately does not cover

- **Spacing and type scale.** Both predate these rules and are unchanged: see
  [RESPONSIVE.md](./RESPONSIVE.md) for `.text-display` / `.text-heading` /
  `.text-subheading`, and [STYLING.md](./STYLING.md) for the spacing vocabulary.
- **Colour generation.** The 12-step OKLCH scales, the contrast selector and the
  presets are [THEMING.md](./THEMING.md). Rule 7 says which scale means what; it
  says nothing about how a scale is built.
