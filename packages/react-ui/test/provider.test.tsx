/**
 * Tests for the shared ThemeProvider / useTheme / useThemeSignature
 * (@workers/react-ui/theme).
 *
 * Exercises every setter, both preset modes, the manual-slider preset clear,
 * useThemeSignature stability (radius excluded), OS-follow via a controllable
 * matchMedia mock, and the full injected-sync path (hydrate server-wins, null
 * keep-local, debounced coalesced push, syncEnabled gating, rejection swallow,
 * isSyncing transitions). Runs in happy-dom.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  ThemeProvider,
  useTheme,
  useThemeSignature,
  type ThemeProviderProps,
} from '../src/theme/provider';
import type { ThemeState, ThemeStorageAdapter, ThemeSyncAdapter } from '../src/theme/adapter';
import type { ThemePresetId } from '../src/theme/presets';
import { installMatchMedia } from '../src/test-setup';

/** `DEFAULTS` colour values equal the green preset (149/63/17). */
const DEFAULTS: ThemeState = {
  mode: 'system',
  primaryHue: 149,
  lightness: 63,
  chroma: 17,
  harmony: 'tetradic',
  secondarySource: 'off',
  secondaryHue: null,
  secondaryLightness: null,
  secondaryChroma: null,
  secondaryLock: true,
  radius: 0.5,
  fontSans: 'system',
  iconSet: 'lucide',
  preset: null,
};

/** In-memory storage adapter that records every save. */
function memAdapter(initial: ThemeState = DEFAULTS): ThemeStorageAdapter & { saved: ThemeState[] } {
  let store = initial;
  const saved: ThemeState[] = [];
  return {
    storageKey: 'mem',
    saved,
    load: () => store,
    save: (next) => {
      store = next;
      saved.push(next);
    },
  };
}

function makeWrapper(props: Partial<ThemeProviderProps> = {}) {
  const adapter = props.adapter ?? memAdapter(props.defaultState ?? DEFAULTS);
  const defaultState = props.defaultState ?? DEFAULTS;
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider {...props} adapter={adapter} defaultState={defaultState}>
        {children}
      </ThemeProvider>
    );
  };
}

describe('useTheme', () => {
  it('throws when used outside a ThemeProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useTheme())).toThrow(
      'useTheme must be used within a ThemeProvider'
    );
    spy.mockRestore();
  });
});

describe('ThemeProvider — mount + setters', () => {
  it('applies the loaded state on mount and clears isLoading', async () => {
    const adapter = memAdapter();
    const { result } = renderHook(() => useTheme(), { wrapper: makeWrapper({ adapter }) });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.resolvedMode).toBe('light'); // global matchMedia mock → matches:false
    expect(document.documentElement.style.getPropertyValue('--primary-1')).toMatch(/^#/);
  });

  it('setMode(dark) resolves dark, toggles the class, and persists', () => {
    const adapter = memAdapter();
    const { result } = renderHook(() => useTheme(), { wrapper: makeWrapper({ adapter }) });
    act(() => result.current.setMode('dark'));
    expect(result.current.mode).toBe('dark');
    expect(result.current.resolvedMode).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(adapter.saved.at(-1)?.mode).toBe('dark');
  });

  it('exercises every UI + color setter and reset', () => {
    const { result } = renderHook(() => useTheme(), { wrapper: makeWrapper() });
    act(() => result.current.setLightness(50));
    act(() => result.current.setChroma(10));
    act(() => result.current.setHarmony('triadic'));
    act(() => result.current.setRadius(0.75));
    act(() => result.current.setFontSans('inter'));
    act(() => result.current.setPreset('rose'));
    expect(result.current.lightness).toBe(50);
    expect(result.current.chroma).toBe(10);
    expect(result.current.harmony).toBe('triadic');
    expect(result.current.radius).toBe(0.75);
    expect(result.current.fontSans).toBe('inter');
    expect(result.current.preset).toBe('rose');

    act(() => result.current.reset());
    expect(result.current.lightness).toBe(DEFAULTS.lightness);
    expect(result.current.preset).toBe(DEFAULTS.preset);
  });

  it('exposes `defaults` so a settings UI can compute divergence without a schema import', () => {
    // Lets the settings panel live in a package that never imports `@workers/shared`.
    const { result } = renderHook(() => useTheme(), { wrapper: makeWrapper() });
    expect(result.current.defaults).toEqual(DEFAULTS);
  });

  it('keeps `defaults` fixed while live state moves', () => {
    const { result } = renderHook(() => useTheme(), { wrapper: makeWrapper() });
    act(() => result.current.setLightness(DEFAULTS.lightness + 11));
    expect(result.current.lightness).not.toBe(result.current.defaults.lightness);
    expect(result.current.defaults.lightness).toBe(DEFAULTS.lightness);
  });
});

describe('ThemeProvider — preset semantics', () => {
  it('explicit mode: manual color moves clear preset; setThemeValues with explicit preset keeps it', () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({
        presetMode: 'explicit',
        defaultState: { ...DEFAULTS, preset: 'green' },
      }),
    });
    expect(result.current.activePreset).toBe('green'); // explicit field

    act(() => result.current.setPrimaryHue(200));
    expect(result.current.preset).toBeNull();
    expect(result.current.activePreset).toBeNull();

    act(() =>
      result.current.setThemeValues({ preset: 'blue', primaryHue: 263, lightness: 55, chroma: 22 })
    );
    expect(result.current.preset).toBe('blue');
    expect(result.current.activePreset).toBe('blue');
  });

  it('explicit mode: applyPreset sets the explicit preset field', () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ presetMode: 'explicit' }),
    });
    act(() => result.current.applyPreset('rose'));
    expect(result.current.preset).toBe('rose');
    expect(result.current.primaryHue).toBe(18); // rose preset hue
    expect(result.current.activePreset).toBe('rose');
  });

  it('derived mode: activePreset is matched from colors and clears on a manual move', () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ presetMode: 'derived' }),
    });
    expect(result.current.activePreset).toBe('green'); // `DEFAULTS` matches the green preset colours
    expect(result.current.preset).toBeNull(); // explicit field untouched in derived mode

    act(() => result.current.applyPreset('blue'));
    expect(result.current.activePreset).toBe('blue');
    expect(result.current.preset).toBeNull(); // derived: no explicit preset field set

    act(() => result.current.setValues({ primaryHue: 200 }));
    expect(result.current.activePreset).toBeNull();
  });

  it('applyPreset ignores an unknown preset id', () => {
    const { result } = renderHook(() => useTheme(), { wrapper: makeWrapper() });
    const before = result.current.primaryHue;
    act(() => result.current.applyPreset('does-not-exist' as ThemePresetId));
    expect(result.current.primaryHue).toBe(before);
  });
});

describe('useThemeSignature', () => {
  it('changes on color edits but not on radius edits', () => {
    const { result } = renderHook(() => ({ theme: useTheme(), sig: useThemeSignature() }), {
      wrapper: makeWrapper(),
    });
    const sig0 = result.current.sig;
    expect(typeof sig0).toBe('string');

    act(() => result.current.theme.setRadius(0.9));
    expect(result.current.sig).toBe(sig0); // radius excluded from the signature

    act(() => result.current.theme.setPrimaryHue(300));
    expect(result.current.sig).not.toBe(sig0);
  });
});

describe('ThemeProvider — OS follow (system mode)', () => {
  it('updates resolvedMode + signature when the OS theme flips', () => {
    const mm = installMatchMedia(false);
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ defaultState: { ...DEFAULTS, mode: 'system' } }),
    });
    expect(result.current.resolvedMode).toBe('light');
    const sig0 = result.current.themeSignature;

    mm.fireChange(true);
    expect(result.current.resolvedMode).toBe('dark');
    expect(result.current.themeSignature).not.toBe(sig0);
    expect(result.current.themeSignature.startsWith('dark:')).toBe(true);
  });

  it('ignores OS changes when not in system mode', () => {
    const mm = installMatchMedia(false);
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ defaultState: { ...DEFAULTS, mode: 'light' } }),
    });
    mm.fireChange(true);
    expect(result.current.resolvedMode).toBe('light');
  });
});

describe('ThemeProvider — viewport density reflow', () => {
  it('updates resolved density tokens when the viewport crosses breakpoints', () => {
    const mm = installMatchMedia(false);

    renderHook(() => useTheme(), {
      wrapper: makeWrapper(),
    });

    // Below md (< 768px): compact, the densest layout for the narrowest viewport.
    expect(document.documentElement.style.getPropertyValue('--density-row-height')).toBe('32px');
    expect(document.documentElement.style.getPropertyValue('--density-pad-button')).toBe(
      '0.5rem 0.75rem'
    );

    // Cross md (768px..1023px): comfortable
    mm.fireChange((query) => query.includes('768'));
    expect(document.documentElement.style.getPropertyValue('--density-row-height')).toBe('40px');
    expect(document.documentElement.style.getPropertyValue('--density-pad-button')).toBe(
      '0.5rem 1rem'
    );

    // Cross lg (>= 1024px): spacious
    mm.fireChange((query) => query.includes('768') || query.includes('1024'));
    expect(document.documentElement.style.getPropertyValue('--density-row-height')).toBe('44px');
    expect(document.documentElement.style.getPropertyValue('--density-pad-button')).toBe(
      '0.75rem 1.25rem'
    );
  });
});

describe('ThemeProvider — server sync', () => {
  it('hydrate merges server values (server wins), applies, and persists — no push', async () => {
    const adapter = memAdapter();
    const sync: ThemeSyncAdapter = {
      hydrate: vi.fn().mockResolvedValue({ mode: 'dark', primaryHue: 263, radius: 0.75 }),
      push: vi.fn().mockResolvedValue(undefined),
    };
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ adapter, sync, syncReady: true, presetMode: 'explicit' }),
    });
    await waitFor(() => expect(result.current.mode).toBe('dark'));
    expect(result.current.primaryHue).toBe(263);
    expect(result.current.radius).toBe(0.75);
    expect(adapter.saved.at(-1)).toMatchObject({ mode: 'dark', primaryHue: 263, radius: 0.75 });
    expect(sync.push).not.toHaveBeenCalled();
  });

  it('hydrate returning null keeps local state', async () => {
    const sync: ThemeSyncAdapter = {
      hydrate: vi.fn().mockResolvedValue(null),
      push: vi.fn().mockResolvedValue(undefined),
    };
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ sync, syncReady: true }),
    });
    await waitFor(() => expect(sync.hydrate).toHaveBeenCalled());
    expect(result.current.mode).toBe(DEFAULTS.mode);
    expect(result.current.primaryHue).toBe(DEFAULTS.primaryHue);
  });

  it('does not hydrate while syncReady is false', () => {
    const sync: ThemeSyncAdapter = {
      hydrate: vi.fn().mockResolvedValue({ mode: 'dark' }),
      push: vi.fn().mockResolvedValue(undefined),
    };
    renderHook(() => useTheme(), { wrapper: makeWrapper({ sync, syncReady: false }) });
    expect(sync.hydrate).not.toHaveBeenCalled();
  });
});

describe('ThemeProvider — debounced push', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('coalesces rapid changes into a single push carrying the latest value', async () => {
    const sync: ThemeSyncAdapter = {
      hydrate: vi.fn().mockResolvedValue(null),
      push: vi.fn().mockResolvedValue(undefined),
    };
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ sync, syncReady: false, syncEnabled: true, syncDebounceMs: 1000 }),
    });
    // Two rapid edits (each its own render, as real slider drags are): the
    // single trailing-edge timer coalesces them into one push with the latest.
    act(() => result.current.setPrimaryHue(100));
    act(() => result.current.setPrimaryHue(200));
    expect(sync.push).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(sync.push).toHaveBeenCalledTimes(1);
    expect(sync.push).toHaveBeenCalledWith(expect.objectContaining({ primaryHue: 200 }));
  });

  it('does not push when syncEnabled is false', async () => {
    const sync: ThemeSyncAdapter = {
      hydrate: vi.fn().mockResolvedValue(null),
      push: vi.fn().mockResolvedValue(undefined),
    };
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ sync, syncReady: false, syncEnabled: false }),
    });
    act(() => result.current.setMode('dark'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(sync.push).not.toHaveBeenCalled();
  });

  it('sets isSyncing while a push is in flight and clears it after', async () => {
    let resolvePush!: () => void;
    const sync: ThemeSyncAdapter = {
      hydrate: vi.fn().mockResolvedValue(null),
      push: vi.fn().mockImplementation(
        () =>
          new Promise<void>((r) => {
            resolvePush = r;
          })
      ),
    };
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ sync, syncReady: false, syncEnabled: true }),
    });
    act(() => result.current.setMode('dark'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(result.current.isSyncing).toBe(true);
    await act(async () => {
      resolvePush();
      await Promise.resolve();
    });
    expect(result.current.isSyncing).toBe(false);
  });

  it('swallows a push rejection and still clears isSyncing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sync: ThemeSyncAdapter = {
      hydrate: vi.fn().mockResolvedValue(null),
      push: vi.fn().mockRejectedValue(new Error('network down')),
    };
    const { result } = renderHook(() => useTheme(), {
      wrapper: makeWrapper({ sync, syncReady: false, syncEnabled: true }),
    });
    act(() => result.current.setMode('dark'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(result.current.isSyncing).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
