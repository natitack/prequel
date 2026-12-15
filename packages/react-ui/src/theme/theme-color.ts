/**
 * The page ground, and the `<meta name="theme-color">` that must match it. Import-free so
 * `gen-app-icons.mjs` can read it; the toolbar takes the body colour, not the brand accent.
 */

/** The one definition; each app's `theme-boot.js` copy must match it (`app-icons:check`). */
export const PAGE_BACKGROUND = { light: '#ffffff', dark: '#111111' } as const;

export type PageBackgroundMode = keyof typeof PAGE_BACKGROUND;

/**
 * Strips `media`: a light/dark pair would track the OS, not the in-app `mode`.
 */
export function syncThemeColorMeta(hex: string): void {
  if (typeof document === 'undefined') return;

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.removeAttribute('media');
  meta.setAttribute('content', hex);
}
