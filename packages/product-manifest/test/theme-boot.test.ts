/**
 * `renderThemeBoot` is the one source of every app's `public/theme-boot.js`.
 * These run the rendered script against a fake page, because what matters is
 * the mode it puts on `<html>` before first paint, not its text.
 */
import { describe, expect, it } from 'vitest';
import { renderThemeBoot, THEME_BOOT_MARKER } from '../src/icons/index.js';
import { PRODUCTS, ThemeStorageSchema, type ThemeStorage } from '../src/index.js';

const DARK = '#111111';

interface Page {
  dark: boolean;
  background: string;
  themeColor: string;
}

/** Run `script` with `stored` in localStorage and the OS preferring `osDark`. */
function boot(
  script: string,
  stored: Record<string, string>,
  osDark = false,
  storageThrows = false
): Page {
  const page: Page = { dark: false, background: '', themeColor: '#ffffff' };
  const localStorage = {
    getItem: (key: string) => {
      if (storageThrows) throw new Error('SecurityError');
      return key in stored ? stored[key] : null;
    },
  };
  const window = { matchMedia: () => ({ matches: osDark }) };
  const meta = { setAttribute: (_: string, value: string) => (page.themeColor = value) };
  const document = {
    documentElement: {
      classList: { add: (name: string) => (page.dark = name === 'dark') },
      style: {
        set backgroundColor(value: string) {
          page.background = value;
        },
      },
    },
    querySelector: (selector: string) => (selector === 'meta[name="theme-color"]' ? meta : null),
  };
  new Function('localStorage', 'window', 'document', script)(localStorage, window, document);
  return page;
}

const render = (storage: ThemeStorage) => renderThemeBoot({ ...storage, darkBackground: DARK });

describe('renderThemeBoot', () => {
  it('marks the file as generated, and names the dark ground it restates', () => {
    const script = render({ storageKey: 'p:theme-mode', persist: 'mode-only' });
    expect(script.startsWith(`// ${THEME_BOOT_MARKER}`)).toBe(true);
    expect(script).toContain(`'${DARK}' is \`PAGE_BACKGROUND.dark\``);
  });

  it('refuses a dark ground that is not a hex colour', () => {
    expect(() =>
      renderThemeBoot({ storageKey: 'p', persist: 'mode-only', darkBackground: 'black' })
    ).toThrow(/not a #rrggbb hex/);
  });

  describe("persist: 'mode-only'", () => {
    const script = render({ storageKey: 'p:theme-mode', persist: 'mode-only' });

    it('goes dark for a stored dark, writing the ground and the theme-color meta', () => {
      expect(boot(script, { 'p:theme-mode': 'dark' })).toEqual({
        dark: true,
        background: DARK,
        themeColor: DARK,
      });
    });

    it('follows the OS for system or nothing stored', () => {
      expect(boot(script, { 'p:theme-mode': 'system' }, true).dark).toBe(true);
      expect(boot(script, {}, true).dark).toBe(true);
      expect(boot(script, {}, false).dark).toBe(false);
    });

    it('stays light for light, whatever the OS prefers', () => {
      expect(boot(script, { 'p:theme-mode': 'light' }, true).dark).toBe(false);
    });

    // The adapter loads any value `isMode` refuses as its default, `system`, so
    // booting it light would flash when bootTheme() then follows a dark OS.
    it('follows the OS for a value the adapter does not know, as the adapter loads it', () => {
      for (const stored of ['chartreuse', '', 'Dark', '"dark"']) {
        expect(boot(script, { 'p:theme-mode': stored }, true).dark).toBe(true);
        expect(boot(script, { 'p:theme-mode': stored }, false).dark).toBe(false);
      }
    });

    it('falls through to light when storage throws', () => {
      expect(boot(script, { 'p:theme-mode': 'dark' }, true, true).dark).toBe(false);
    });

    it('reads its own key and no other', () => {
      expect(boot(script, { 'other:theme-mode': 'dark' }).dark).toBe(false);
    });
  });

  describe("persist: 'json'", () => {
    const script = render({ storageKey: 'p:theme', persist: 'json' });
    const blob = (mode: unknown) => ({ 'p:theme': JSON.stringify({ mode, primaryHue: 1 }) });

    it("reads the blob's .mode", () => {
      expect(boot(script, blob('dark')).dark).toBe(true);
      expect(boot(script, blob('light'), true).dark).toBe(false);
      expect(boot(script, blob('system'), true).dark).toBe(true);
    });

    it('follows the OS for any .mode that is not light, or none', () => {
      expect(boot(script, blob('chartreuse'), true).dark).toBe(true);
      expect(boot(script, blob(7), true).dark).toBe(true);
      expect(boot(script, {}, true).dark).toBe(true);
    });

    it('falls through to light on corrupt JSON or storage that throws', () => {
      expect(boot(script, { 'p:theme': '{not json' }, true).dark).toBe(false);
      expect(boot(script, blob('dark'), true, true).dark).toBe(false);
    });

    it('reads no legacy key unless one is declared', () => {
      expect(script).not.toContain('legacy');
    });
  });

  describe('legacyModeKey', () => {
    const script = render({ storageKey: 'p:theme', persist: 'json', legacyModeKey: 'p:mode' });

    it('reads the legacy bare mode when the blob is absent', () => {
      expect(boot(script, { 'p:mode': 'dark' }).dark).toBe(true);
    });

    it('lets the blob win when both exist', () => {
      const stored = { 'p:theme': JSON.stringify({ mode: 'light' }), 'p:mode': 'dark' };
      expect(boot(script, stored, true).dark).toBe(false);
    });
  });
});

describe('ThemeStorageSchema', () => {
  it('accepts every product it describes', () => {
    for (const product of PRODUCTS) {
      expect(() => ThemeStorageSchema.parse(product.themeStorage)).not.toThrow();
    }
  });

  it('refuses a key that could break out of the script string', () => {
    expect(() => ThemeStorageSchema.parse({ storageKey: "x'); alert(1", persist: 'json' })).toThrow(
      /storageKey/
    );
  });

  it('refuses a legacy key on a mode-only adapter, which has nothing to migrate into', () => {
    expect(() =>
      ThemeStorageSchema.parse({ storageKey: 'p', persist: 'mode-only', legacyModeKey: 'q' })
    ).toThrow(/persist: 'json'/);
  });
});
