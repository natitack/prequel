/**
 * The one React binding over the OKLCH engine: owns theme state, the single
 * `applyTheme()` DOM write and the debounced server sync. App-specific storage
 * and sync come in through `ThemeStorageAdapter` and `ThemeSyncAdapter`.
 * Dependency-closed: never imports `@workers/shared`.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { applyTheme, getResolvedMode } from './index';
import { themeSignature as computeThemeSignature } from './signature';
import { THEME_PRESETS, type ThemePresetId } from './presets';
import type { ThemeMode, ColorHarmony } from './types';
import {
  toSecondaryPreference,
  type FontSans,
  type ThemeState,
  type ThemeStorageAdapter,
  type ThemeSyncAdapter,
} from './adapter';

type SecondaryStateFields = Pick<
  ThemeState,
  'secondarySource' | 'secondaryHue' | 'secondaryLightness' | 'secondaryChroma' | 'secondaryLock'
>;

const DEFAULT_SYNC_DEBOUNCE_MS = 1000;

/** The value `useTheme` returns: `ThemeState`, the setters and the derived fields. */
export interface ThemeContextValue extends ThemeState {
  /** The provider's `defaultState`; a settings UI diffs against it for partial resets. */
  defaults: ThemeState;
  resolvedMode: 'light' | 'dark';
  /** Highlighted preset: the explicit `preset` field, or derived by color match. */
  activePreset: ThemePresetId | null;
  /** Opaque chart-repaint fingerprint (see `themeSignature`). */
  themeSignature: string;
  /** True until the first mount apply completes. */
  isLoading: boolean;
  isSyncing: boolean;
  // Granular color setters (color setters clear an explicit preset).
  setMode: (mode: ThemeMode) => void;
  setPrimaryHue: (hue: number) => void;
  setLightness: (lightness: number) => void;
  setChroma: (chroma: number) => void;
  setHarmony: (harmony: ColorHarmony) => void;
  /** Keeps an explicit preset: the secondary is orthogonal to the primary preset. */
  setSecondary: (patch: Partial<SecondaryStateFields>) => void;
  setRadius: (radius: number) => void;
  setFontSans: (fontSans: FontSans) => void;
  setPreset: (preset: ThemePresetId | null) => void;
  /** Bulk update. A color field without an explicit `preset` clears the preset. */
  setThemeValues: (values: Partial<ThemeState>) => void;
  /** Bulk update that never auto-clears the preset, unlike `setThemeValues`. */
  setValues: (patch: Partial<ThemeState>) => void;
  /** Apply a named preset's color values (sets the explicit preset in explicit mode). */
  applyPreset: (id: ThemePresetId) => void;
  reset: () => void;
}

export interface ThemeProviderProps {
  children: ReactNode;
  /** Storage/legacy-migration adapter (localStorage by default). */
  adapter: ThemeStorageAdapter;
  /** Reset target + the shape used when nothing is persisted. */
  defaultState: ThemeState;
  /** Optional server-sync adapter, e.g. one that syncs to a `/preferences` endpoint. */
  sync?: ThemeSyncAdapter;
  syncEnabled?: boolean;
  syncReady?: boolean;
  syncDebounceMs?: number;
  /** `'explicit'` keeps the stored `preset`, which a slider move clears. */
  /** `'derived'` (the default) matches the preset from the color values. */
  presetMode?: 'explicit' | 'derived';
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

/** Id of the named preset whose color values exactly match `s`, else null. */
function matchPreset(s: ThemeState): ThemePresetId | null {
  const hit = THEME_PRESETS.find(
    (p) => p.primaryHue === s.primaryHue && p.lightness === s.lightness && p.chroma === s.chroma
  );
  return hit ? hit.id : null;
}

export function ThemeProvider({
  children,
  adapter,
  defaultState,
  sync,
  syncEnabled = Boolean(sync),
  syncReady = true,
  syncDebounceMs = DEFAULT_SYNC_DEBOUNCE_MS,
  presetMode = 'derived',
}: ThemeProviderProps) {
  // Load synchronously, before any effect, so the server hydrate can overwrite it.
  const [state, setState] = useState<ThemeState>(() => adapter.load());
  // Bumped on OS light/dark flips; CSS-var writes are invisible to React, so charts need this.
  const [systemTick, setSystemTick] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  // Read by listeners and timeouts; synced in an effect, never during render.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyState = useCallback((s: ThemeState) => {
    applyTheme(
      s.mode,
      s.primaryHue,
      s.lightness,
      s.chroma,
      s.harmony,
      { radius: s.radius, fontSans: s.fontSans },
      toSecondaryPreference(s)
    );
  }, []);

  const scheduleSync = useCallback(
    (next: ThemeState) => {
      if (!sync || !syncEnabled) return;
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = setTimeout(() => {
        setIsSyncing(true);
        void sync
          .push(next)
          .catch((e) => console.warn('Failed to sync preferences to server:', e))
          .finally(() => setIsSyncing(false));
      }, syncDebounceMs);
    },
    [sync, syncEnabled, syncDebounceMs]
  );

  /** Apply → persist → set state → schedule a debounced server push. */
  const commit = useCallback(
    (next: ThemeState) => {
      applyState(next);
      adapter.save(next);
      setState(next);
      scheduleSync(next);
    },
    [applyState, adapter, scheduleSync]
  );

  const setThemeValues = useCallback(
    (values: Partial<ThemeState>) => {
      const isManualSliderMove =
        ('primaryHue' in values || 'lightness' in values || 'chroma' in values) &&
        !('preset' in values);
      const next: ThemeState = { ...stateRef.current, ...values };
      if (isManualSliderMove) next.preset = null;
      commit(next);
    },
    [commit]
  );

  const setValues = useCallback(
    (patch: Partial<ThemeState>) => commit({ ...stateRef.current, ...patch }),
    [commit]
  );

  const setMode = useCallback((mode: ThemeMode) => setValues({ mode }), [setValues]);

  const setPrimaryHue = useCallback(
    (primaryHue: number) => setThemeValues({ primaryHue }),
    [setThemeValues]
  );
  const setLightness = useCallback(
    (lightness: number) => setThemeValues({ lightness }),
    [setThemeValues]
  );
  const setChroma = useCallback((chroma: number) => setThemeValues({ chroma }), [setThemeValues]);
  const setHarmony = useCallback((harmony: ColorHarmony) => setValues({ harmony }), [setValues]);
  // `setValues`, not `setThemeValues`: the secondary must not clear an explicit preset.
  const setSecondary = useCallback(
    (patch: Partial<SecondaryStateFields>) => setValues(patch),
    [setValues]
  );
  const setRadius = useCallback((radius: number) => setValues({ radius }), [setValues]);
  const setFontSans = useCallback((fontSans: FontSans) => setValues({ fontSans }), [setValues]);
  const setPreset = useCallback(
    (preset: ThemePresetId | null) => setValues({ preset }),
    [setValues]
  );

  const applyPreset = useCallback(
    (id: ThemePresetId) => {
      const preset = THEME_PRESETS.find((p) => p.id === id);
      if (!preset) return;
      const patch: Partial<ThemeState> = {
        primaryHue: preset.primaryHue,
        lightness: preset.lightness,
        chroma: preset.chroma,
      };
      if (presetMode === 'explicit') patch.preset = id;
      setValues(patch);
    },
    [presetMode, setValues]
  );

  const reset = useCallback(() => commit(defaultState), [commit, defaultState]);

  useEffect(() => {
    applyState(stateRef.current);
    setIsLoading(false);
  }, [applyState]);

  useEffect(() => {
    if (!sync || !syncReady) return;
    let cancelled = false;
    void (async () => {
      const partial = await sync.hydrate();
      if (cancelled || !partial) return;
      const merged: ThemeState = { ...stateRef.current, ...partial };
      applyState(merged);
      adapter.save(merged);
      setState(merged);
    })();
    return () => {
      cancelled = true;
    };
  }, [sync, syncReady, applyState, adapter]);

  useEffect(() => {
    if (state.mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (): void => {
      applyState(stateRef.current);
      setSystemTick((t) => t + 1);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [state.mode, applyState]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqMd = window.matchMedia('(min-width: 768px)');
    const mqLg = window.matchMedia('(min-width: 1024px)');
    const handler = (): void => {
      applyState(stateRef.current);
    };
    mqMd.addEventListener('change', handler);
    mqLg.addEventListener('change', handler);
    return () => {
      mqMd.removeEventListener('change', handler);
      mqLg.removeEventListener('change', handler);
    };
  }, [applyState]);

  useEffect(
    () => () => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    },
    []
  );

  const resolvedMode = useMemo(
    () => getResolvedMode(state.mode),
    // systemTick forces recompute on OS flips (mode unchanged).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.mode, systemTick]
  );

  const activePreset = useMemo(
    () => (presetMode === 'explicit' ? state.preset : matchPreset(state)),
    [presetMode, state]
  );

  const themeSignature = useMemo(
    () =>
      computeThemeSignature({
        resolvedMode,
        primaryHue: state.primaryHue,
        lightness: state.lightness,
        chroma: state.chroma,
        harmony: state.harmony,
        secondarySource: state.secondarySource,
        secondaryHue: state.secondaryHue,
        secondaryLightness: state.secondaryLightness,
        secondaryChroma: state.secondaryChroma,
        secondaryLock: state.secondaryLock,
      }),
    [
      resolvedMode,
      state.primaryHue,
      state.lightness,
      state.chroma,
      state.harmony,
      state.secondarySource,
      state.secondaryHue,
      state.secondaryLightness,
      state.secondaryChroma,
      state.secondaryLock,
    ]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      ...state,
      defaults: defaultState,
      resolvedMode,
      activePreset,
      themeSignature,
      isLoading,
      isSyncing,
      setMode,
      setPrimaryHue,
      setLightness,
      setChroma,
      setHarmony,
      setSecondary,
      setRadius,
      setFontSans,
      setPreset,
      setThemeValues,
      setValues,
      applyPreset,
      reset,
    }),
    [
      state,
      defaultState,
      resolvedMode,
      activePreset,
      themeSignature,
      isLoading,
      isSyncing,
      setMode,
      setPrimaryHue,
      setLightness,
      setChroma,
      setHarmony,
      setSecondary,
      setRadius,
      setFontSans,
      setPreset,
      setThemeValues,
      setValues,
      applyPreset,
      reset,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Access the shared theme context. Throws when used outside a `ThemeProvider`. */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

export function useThemeSignature(): string {
  return useTheme().themeSignature;
}
