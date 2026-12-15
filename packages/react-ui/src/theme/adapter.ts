// Storage adapters for `ThemeState`: where and how it is read and written, one per app.
import { applyTheme } from './index';
import type { ThemeMode, ColorHarmony, SecondarySource } from './types';
import type { SecondaryPreference } from './secondary';
import type { ThemePresetId } from './presets';

export type FontSans = 'plex' | 'system' | 'inter' | 'geist' | 'jetbrains-mono';
export type IconSet = 'lucide';

// Every app's fields. `iconSet` and `preset` are state only; a missing field keeps its default.
export interface ThemeState {
  mode: ThemeMode;
  primaryHue: number;
  lightness: number;
  chroma: number;
  harmony: ColorHarmony;
  // Unlocking needs the stored L and C: `resolveSecondary` falls back to the primary's otherwise.
  secondarySource: SecondarySource;
  secondaryHue: number | null;
  secondaryLightness: number | null;
  secondaryChroma: number | null;
  secondaryLock: boolean;
  radius: number;
  fontSans: FontSans;
  iconSet: IconSet;
  preset: ThemePresetId | null;
}

export function toSecondaryPreference(s: ThemeState): SecondaryPreference {
  return {
    source: s.secondarySource,
    hue: s.secondaryHue ?? undefined,
    lightness: s.secondaryLightness ?? undefined,
    chroma: s.secondaryChroma ?? undefined,
    lock: s.secondaryLock,
  };
}

// `storageKey` is also the key the app's inline anti-FOUC `<script>` reads, so the two must match
// byte for byte: a shared provider cannot inject that script.
export interface ThemeStorageAdapter {
  readonly storageKey: string;
  /** Reads persisted state, filling defaults and tolerating partial data; it does not throw. */
  load(): ThemeState;
  /** Persists state, with the adapter choosing the fields; it does not throw. */
  save(next: ThemeState): void;
  migrateLegacy?(): void;
}

// Server sync, injected by `<ThemeProvider sync>`; the provider owns auth and debounce.
export interface ThemeSyncAdapter {
  // Server wins on merge; `null` keeps local state on a missing row, parse failure or error.
  hydrate(): Promise<Partial<ThemeState> | null>;
  push(next: ThemeState): Promise<void>;
}

const isMode = (v: unknown): v is ThemeMode => v === 'light' || v === 'dark' || v === 'system';

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

const numOrNull = (v: unknown, fallback: number | null): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : v === null ? null : fallback;

function parseFull(raw: Partial<ThemeState>, defaults: ThemeState): ThemeState {
  return {
    mode: isMode(raw.mode) ? raw.mode : defaults.mode,
    primaryHue: num(raw.primaryHue, defaults.primaryHue),
    lightness: num(raw.lightness, defaults.lightness),
    chroma: num(raw.chroma, defaults.chroma),
    harmony: (raw.harmony as ColorHarmony) ?? defaults.harmony,
    secondarySource: (raw.secondarySource as SecondarySource) ?? defaults.secondarySource,
    secondaryHue: numOrNull(raw.secondaryHue, defaults.secondaryHue),
    secondaryLightness: numOrNull(raw.secondaryLightness, defaults.secondaryLightness),
    secondaryChroma: numOrNull(raw.secondaryChroma, defaults.secondaryChroma),
    secondaryLock:
      typeof raw.secondaryLock === 'boolean' ? raw.secondaryLock : defaults.secondaryLock,
    radius: num(raw.radius, defaults.radius),
    fontSans: (raw.fontSans as FontSans) ?? defaults.fontSans,
    iconSet: (raw.iconSet as IconSet) ?? defaults.iconSet,
    preset: (raw.preset as ThemePresetId | null) ?? defaults.preset,
  };
}

export type PersistMode = 'full' | 'color-only' | 'mode-only';

// `persist` picks the fields: `full` (default), `color-only`, or `mode-only`, a bare mode string.
// `legacyKey` is migrated into `storageKey` on the first `load()` where `storageKey` is absent.
export function createLocalStorageThemeAdapter(cfg: {
  storageKey: string;
  defaults: ThemeState;
  persist?: PersistMode;
  legacyKey?: string;
}): ThemeStorageAdapter {
  const { storageKey, defaults, persist = 'full', legacyKey } = cfg;

  function save(next: ThemeState): void {
    try {
      if (persist === 'mode-only') {
        localStorage.setItem(storageKey, next.mode);
        return;
      }
      const payload =
        persist === 'color-only'
          ? {
              mode: next.mode,
              primaryHue: next.primaryHue,
              lightness: next.lightness,
              chroma: next.chroma,
              harmony: next.harmony,
              secondarySource: next.secondarySource,
              secondaryHue: next.secondaryHue,
              secondaryLightness: next.secondaryLightness,
              secondaryChroma: next.secondaryChroma,
              secondaryLock: next.secondaryLock,
            }
          : next;
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Storage unavailable (private mode / quota) — non-fatal.
    }
  }

  function load(): ThemeState {
    try {
      if (persist === 'mode-only') {
        const value = localStorage.getItem(storageKey);
        return { ...defaults, mode: isMode(value) ? value : defaults.mode };
      }

      const raw = localStorage.getItem(storageKey);
      if (raw) {
        return parseFull(JSON.parse(raw) as Partial<ThemeState>, defaults);
      }

      if (legacyKey) {
        const legacy = localStorage.getItem(legacyKey);
        if (isMode(legacy)) {
          const migrated: ThemeState = { ...defaults, mode: legacy };
          save(migrated);
          localStorage.removeItem(legacyKey);
          return migrated;
        }
      }
    } catch {
      // Corrupt JSON or storage unavailable: fall through to defaults.
    }
    return defaults;
  }

  return { storageKey, load, save };
}

/** Writes the stored theme to the DOM before React mounts, with no flash of unstyled theme. */
export function bootTheme(adapter: ThemeStorageAdapter): void {
  adapter.migrateLegacy?.();
  const s = adapter.load();
  applyTheme(
    s.mode,
    s.primaryHue,
    s.lightness,
    s.chroma,
    s.harmony,
    { radius: s.radius, fontSans: s.fontSans },
    toSecondaryPreference(s)
  );
}
