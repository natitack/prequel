/** The settings controls over a real `ThemeProvider`, whose storage is a list the test reads. */
import type { ReactElement, ReactNode } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { THEME_PRESETS, ThemeProvider, type ThemePresetId } from '../../src/theme';
import type { ThemeState, ThemeStorageAdapter } from '../../src/theme/adapter';

/** Matches no preset's colours, so a derived-mode app shows Custom until a test says otherwise. */
const DEFAULT_STATE: ThemeState = {
  mode: 'system',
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

export interface ThemedOptions {
  state?: Partial<ThemeState>;
  presetMode?: 'explicit' | 'derived';
}

export interface ThemedRender extends RenderResult {
  /** Every state the provider persisted, oldest first; empty until something commits. */
  saved: ThemeState[];
}

export function coloursOf(
  id: ThemePresetId
): Pick<ThemeState, 'primaryHue' | 'lightness' | 'chroma'> {
  const preset = THEME_PRESETS.find((p) => p.id === id);
  if (!preset) throw new Error(`no preset ${id}`);
  return { primaryHue: preset.primaryHue, lightness: preset.lightness, chroma: preset.chroma };
}

/** Renders `ui` under a provider that loads `state`; `rerender` keeps the same provider. */
export function renderThemed(
  ui: ReactElement,
  { state = {}, presetMode = 'derived' }: ThemedOptions = {}
): ThemedRender {
  // The provider writes the theme onto the document root, which outlives each test's render.
  document.documentElement.removeAttribute('style');
  document.documentElement.classList.remove('dark');
  const saved: ThemeState[] = [];
  const adapter: ThemeStorageAdapter = {
    storageKey: 'test:theme',
    load: () => ({ ...DEFAULT_STATE, ...state }),
    save: (next) => {
      saved.push(next);
    },
  };
  // Named, not anonymous: an anonymous wrapper renders as `<Unknown>` in a failing tree.
  function ThemedWrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider adapter={adapter} defaultState={DEFAULT_STATE} presetMode={presetMode}>
        {children}
      </ThemeProvider>
    );
  }
  return Object.assign(render(ui, { wrapper: ThemedWrapper }), { saved });
}
