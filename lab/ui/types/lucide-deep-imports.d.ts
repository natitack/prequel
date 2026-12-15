/**
 * Types for lucide-react's per-icon deep imports.
 *
 * The previews import icons as `lucide-react/dist/esm/icons/plus.mjs` rather
 * than from the barrel, and they must keep doing so: the barrel is 4014 modules,
 * and pulling it into a preview turned a sub-second compile into a multi-minute
 * stall under the design-sync converter. The products can use the barrel freely
 * — Vite tree-shakes it — but anything that compiles previews one file at a time
 * cannot.
 *
 * lucide-react ships NO declaration files beside those modules (measured: the
 * icons directory is 2007 `.mjs` files and their `.mjs.map` siblings, and
 * nothing else), so every one of those imports is an implicit `any` under
 * `strict`. Before the previews moved into a workspace nothing type-checked
 * them, so this cost nothing and was invisible; now it is 30-odd real errors.
 *
 * Declaring the wildcard is better than the two alternatives: switching the
 * previews to the barrel reintroduces the stall, and `allowJs`/`noImplicitAny:
 * false` would disable the checking this move exists to gain.
 *
 * Every one of those modules has the same shape — see any of them:
 *   const Plus = createLucideIcon(__iconData);
 *   export { __iconData, Plus as default };
 */
declare module 'lucide-react/dist/esm/icons/*.mjs' {
  import type { LucideIcon } from 'lucide-react';

  const icon: LucideIcon;
  export default icon;

  /** The icon's name, size and raw SVG child spec. Exported by every icon module; unused here. */
  export const __iconData: { readonly node: readonly unknown[] };
}
