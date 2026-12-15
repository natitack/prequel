/**
 * A fixed brand accent, seeded from the `brand` block the app icon is drawn from
 * (packages/product-manifest/src/products/notes.ts), with light, dark and system selectable.
 * Only `mode` persists, as the manifest's `themeStorage` says; public/theme-boot.js is generated
 * from it, and test/theme-boot.test.ts fails while the two disagree.
 */
import {
  createLocalStorageThemeAdapter,
  type ThemeState,
  type ThemeStorageAdapter,
} from '@workers/react-ui/theme';

export const THEME_MODE_STORAGE_KEY = 'notes:theme-mode';

export const NOTES_DEFAULT_STATE: ThemeState = {
  mode: 'system',
  primaryHue: 30,
  lightness: 59,
  chroma: 19,
  harmony: 'tetradic',
  secondarySource: 'off',
  secondaryHue: null,
  secondaryLightness: null,
  secondaryChroma: null,
  secondaryLock: true,
  radius: 0.5,
  fontSans: 'plex',
  iconSet: 'lucide',
  preset: null,
};

export const notesThemeAdapter: ThemeStorageAdapter = createLocalStorageThemeAdapter({
  storageKey: THEME_MODE_STORAGE_KEY,
  defaults: NOTES_DEFAULT_STATE,
  persist: 'mode-only',
});
