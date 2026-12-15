import {
  createLocalStorageThemeAdapter,
  type ThemeState,
  type ThemeStorageAdapter,
} from '@workers/react-ui/theme';
import { readView } from './lab-url';

/** The shipped default theme, spelled out: nothing in the lab may import `@workers/shared`. */
export const LAB_DEFAULT_STATE: ThemeState = {
  mode: 'light',
  primaryHue: 140,
  lightness: 59,
  chroma: 19,
  harmony: 'triadic',
  secondarySource: 'harmony',
  secondaryHue: null,
  secondaryLightness: null,
  secondaryChroma: null,
  secondaryLock: true,
  radius: 0.5,
  fontSans: 'plex',
  iconSet: 'lucide',
  preset: null,
};

const persistent = createLocalStorageThemeAdapter({
  storageKey: 'lab-ui-theme',
  defaults: LAB_DEFAULT_STATE,
});

/**
 * `ThemeProvider` seeds from `load()`, so a URL override is applied there, or stored state wins.
 * The ephemeral adapter drops writes, so a `?mode=dark` capture never persists its mode.
 */
export function createLabThemeAdapter(): ThemeStorageAdapter {
  const override = readView().theme;
  if (Object.keys(override).length === 0) return persistent;

  return {
    storageKey: persistent.storageKey,
    load: () => ({ ...persistent.load(), ...override }),
    save: () => {},
  };
}
