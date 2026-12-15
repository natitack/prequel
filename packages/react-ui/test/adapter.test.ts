/**
 * Tests for the theme persistence adapters (@workers/react-ui/theme).
 *
 * Covers createLocalStorageThemeAdapter (all three persist modes, tolerant
 * load, legacy migration, storage-unavailable) and bootTheme (pre-render engine
 * apply + optional migrateLegacy). Runs in happy-dom for localStorage +
 * document-root manipulation.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createLocalStorageThemeAdapter,
  bootTheme,
  type ThemeState,
  type ThemeStorageAdapter,
} from '../src/theme/adapter';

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

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('createLocalStorageThemeAdapter', () => {
  describe("persist: 'full' (default)", () => {
    it('returns defaults when storage is empty', () => {
      const a = createLocalStorageThemeAdapter({ storageKey: 'k', defaults: DEFAULTS });
      expect(a.load()).toEqual(DEFAULTS);
    });

    it('round-trips a full save then load', () => {
      const a = createLocalStorageThemeAdapter({ storageKey: 'k', defaults: DEFAULTS });
      const next: ThemeState = {
        ...DEFAULTS,
        mode: 'dark',
        primaryHue: 263,
        radius: 0.75,
        fontSans: 'inter',
        preset: 'blue',
      };
      a.save(next);
      expect(JSON.parse(localStorage.getItem('k') ?? '{}')).toEqual(next);
      expect(a.load()).toEqual(next);
    });

    it('tolerates partial/garbage fields, filling defaults', () => {
      localStorage.setItem(
        'k',
        JSON.stringify({ mode: 'nonsense', primaryHue: 'x', lightness: 40 })
      );
      const a = createLocalStorageThemeAdapter({ storageKey: 'k', defaults: DEFAULTS });
      const loaded = a.load();
      expect(loaded.mode).toBe(DEFAULTS.mode); // invalid mode → default
      expect(loaded.primaryHue).toBe(DEFAULTS.primaryHue); // non-number → default
      expect(loaded.lightness).toBe(40); // valid number kept
      expect(loaded.radius).toBe(DEFAULTS.radius); // absent → default
    });

    it('falls back to defaults on corrupt JSON', () => {
      localStorage.setItem('k', '{not valid json');
      const a = createLocalStorageThemeAdapter({ storageKey: 'k', defaults: DEFAULTS });
      expect(a.load()).toEqual(DEFAULTS);
    });
  });

  describe("persist: 'color-only'", () => {
    it('persists only the five color fields', () => {
      const a = createLocalStorageThemeAdapter({
        storageKey: 'k',
        defaults: DEFAULTS,
        persist: 'color-only',
      });
      a.save({
        ...DEFAULTS,
        mode: 'light',
        primaryHue: 18,
        radius: 0.9,
        preset: 'rose',
      });
      const stored = JSON.parse(localStorage.getItem('k') ?? '{}');
      expect(stored).toEqual({
        mode: 'light',
        primaryHue: 18,
        lightness: 63,
        chroma: 17,
        harmony: 'tetradic',
        // Rule 9: the secondary is a color field, so 'color-only' persists it.
        secondarySource: 'off',
        secondaryHue: null,
        secondaryLightness: null,
        secondaryChroma: null,
        secondaryLock: true,
      });
      expect(stored).not.toHaveProperty('radius');
      expect(stored).not.toHaveProperty('preset');
    });

    it('loads color fields and fills UI fields from defaults', () => {
      localStorage.setItem(
        'k',
        JSON.stringify({
          mode: 'dark',
          primaryHue: 18,
          lightness: 59,
          chroma: 22,
          harmony: 'triadic',
        })
      );
      const a = createLocalStorageThemeAdapter({
        storageKey: 'k',
        defaults: DEFAULTS,
        persist: 'color-only',
      });
      const loaded = a.load();
      expect(loaded.mode).toBe('dark');
      expect(loaded.primaryHue).toBe(18);
      expect(loaded.harmony).toBe('triadic');
      expect(loaded.radius).toBe(DEFAULTS.radius);
      expect(loaded.preset).toBe(DEFAULTS.preset);
    });
  });

  describe("persist: 'mode-only'", () => {
    it('persists the bare mode string (not JSON)', () => {
      const a = createLocalStorageThemeAdapter({
        storageKey: 'k',
        defaults: DEFAULTS,
        persist: 'mode-only',
      });
      a.save({ ...DEFAULTS, mode: 'dark', primaryHue: 999 });
      expect(localStorage.getItem('k')).toBe('dark');
    });

    it('loads a valid stored mode, keeping other fields at defaults', () => {
      localStorage.setItem('k', 'light');
      const a = createLocalStorageThemeAdapter({
        storageKey: 'k',
        defaults: DEFAULTS,
        persist: 'mode-only',
      });
      expect(a.load()).toEqual({ ...DEFAULTS, mode: 'light' });
    });

    it('falls back to the default mode for an invalid stored value', () => {
      localStorage.setItem('k', 'purple');
      const a = createLocalStorageThemeAdapter({
        storageKey: 'k',
        defaults: DEFAULTS,
        persist: 'mode-only',
      });
      expect(a.load().mode).toBe(DEFAULTS.mode);
    });
  });

  describe('legacyKey migration', () => {
    it('migrates a legacy mode-only key, re-persists, and removes the legacy key', () => {
      localStorage.setItem('legacy', 'dark');
      const a = createLocalStorageThemeAdapter({
        storageKey: 'k',
        defaults: DEFAULTS,
        legacyKey: 'legacy',
      });
      const loaded = a.load();
      expect(loaded).toEqual({ ...DEFAULTS, mode: 'dark' });
      expect(localStorage.getItem('legacy')).toBeNull();
      expect(JSON.parse(localStorage.getItem('k') ?? '{}')).toEqual({ ...DEFAULTS, mode: 'dark' });
    });

    it('ignores an invalid legacy value and returns defaults', () => {
      localStorage.setItem('legacy', 'bogus');
      const a = createLocalStorageThemeAdapter({
        storageKey: 'k',
        defaults: DEFAULTS,
        legacyKey: 'legacy',
      });
      expect(a.load()).toEqual(DEFAULTS);
    });
  });

  describe('storage unavailable', () => {
    it('load returns defaults when getItem throws', () => {
      const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('storage disabled');
      });
      const a = createLocalStorageThemeAdapter({ storageKey: 'k', defaults: DEFAULTS });
      expect(a.load()).toEqual(DEFAULTS);
      spy.mockRestore();
    });

    it('save does not throw when setItem throws', () => {
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota exceeded');
      });
      const a = createLocalStorageThemeAdapter({ storageKey: 'k', defaults: DEFAULTS });
      expect(() => a.save(DEFAULTS)).not.toThrow();
      spy.mockRestore();
    });
  });
});

describe('bootTheme', () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.documentElement;
    root.className = '';
    root.removeAttribute('style');
  });

  it('applies the loaded theme to CSS variables before render', () => {
    localStorage.setItem('k', JSON.stringify({ ...DEFAULTS, mode: 'light', radius: 0.75 }));
    const a = createLocalStorageThemeAdapter({ storageKey: 'k', defaults: DEFAULTS });
    bootTheme(a);
    expect(root.style.getPropertyValue('--primary-1')).toMatch(/^#/);
    expect(root.style.getPropertyValue('--radius')).toBe('0.75rem');
  });

  it('toggles the dark class for a dark-mode adapter', () => {
    localStorage.setItem('k', JSON.stringify({ ...DEFAULTS, mode: 'dark' }));
    const a = createLocalStorageThemeAdapter({ storageKey: 'k', defaults: DEFAULTS });
    bootTheme(a);
    expect(root.classList.contains('dark')).toBe(true);
  });

  it('invokes migrateLegacy() when the adapter provides one', () => {
    const migrateLegacy = vi.fn();
    const adapter: ThemeStorageAdapter = {
      storageKey: 'k',
      load: () => DEFAULTS,
      save: vi.fn(),
      migrateLegacy,
    };
    bootTheme(adapter);
    expect(migrateLegacy).toHaveBeenCalledOnce();
  });
});
