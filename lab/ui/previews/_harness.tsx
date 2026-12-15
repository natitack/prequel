import { useMemo, type ReactNode } from 'react';
import {
  ThemeProvider,
  createLocalStorageThemeAdapter,
  type ThemeState,
} from '@workers/react-ui/theme';

// The theme harness the settings previews share: one default state and one provider per card.
// Settings components read the theme from ThemeProvider context, so an unwrapped card renders dead.

/** The shipped default theme, spelled out: react-ui must not import `@workers/shared`. */
export const PREVIEW_THEME_BASE: ThemeState = {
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

export interface PreviewThemeProps {
  children: ReactNode;
  /** A distinct key per card, so two harnesses on one page never share stored state. */
  storageKey: string;
  state?: Partial<ThemeState>;
}

/** The one theme harness the settings previews share. */

export function PreviewTheme({ children, storageKey, state }: PreviewThemeProps) {
  const resolved = useMemo<ThemeState>(() => ({ ...PREVIEW_THEME_BASE, ...state }), [state]);
  const adapter = useMemo(
    () => createLocalStorageThemeAdapter({ storageKey, defaults: resolved }),
    [storageKey, resolved]
  );
  return (
    <ThemeProvider adapter={adapter} defaultState={resolved}>
      {children}
    </ThemeProvider>
  );
}
