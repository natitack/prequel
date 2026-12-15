/**
 * `<meta name="theme-color">`: the mobile browser chrome and the iOS status bar.
 * A status bar that disagrees with the page is invisible on desktop and silent in CI.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { applyTheme, PAGE_BACKGROUND, syncThemeColorMeta } from '../src/theme/index';

const meta = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
const metaCount = () => document.querySelectorAll('meta[name="theme-color"]').length;

beforeEach(() => {
  document.head.innerHTML = '';
  document.documentElement.className = '';
  document.documentElement.removeAttribute('style');
});

describe('syncThemeColorMeta', () => {
  it('creates the tag when the document has none', () => {
    // Robustness: a scaffolded app without its head block still gets a status bar.
    syncThemeColorMeta('#123456');
    expect(meta()?.getAttribute('content')).toBe('#123456');
    expect(metaCount()).toBe(1);
  });

  it('updates in place and stays idempotent', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
    syncThemeColorMeta('#111111');
    syncThemeColorMeta('#111111');
    expect(metaCount()).toBe(1);
    expect(meta()?.getAttribute('content')).toBe('#111111');
  });

  it('strips a `media` attribute, which would make the update unreachable', () => {
    // Light/dark pairs: the UA takes the first match, so the in-app mode is ignored.
    document.head.innerHTML =
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff" />';
    syncThemeColorMeta('#111111');
    expect(meta()?.hasAttribute('media')).toBe(false);
    expect(meta()?.getAttribute('content')).toBe('#111111');
  });
});

describe('applyTheme keeps the page ground and the chrome in step', () => {
  it.each([
    ['light' as const, PAGE_BACKGROUND.light],
    ['dark' as const, PAGE_BACKGROUND.dark],
  ])('%s mode paints both from one constant', (mode, expected) => {
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
    applyTheme(mode, 263, 55, 22);

    // The overscroll canvas paints `--color-background`; the toolbar must match it.
    expect(document.documentElement.style.getPropertyValue('--color-background')).toBe(expected);
    expect(meta()?.getAttribute('content')).toBe(expected);
  });

  it('follows the in-app mode rather than the OS preference', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
    applyTheme('dark', 140, 59, 19);
    expect(meta()?.getAttribute('content')).toBe(PAGE_BACKGROUND.dark);
    applyTheme('light', 140, 59, 19);
    expect(meta()?.getAttribute('content')).toBe(PAGE_BACKGROUND.light);
  });

  it('repaints <html> on a switch, so a dark boot is not left behind', () => {
    // An edge-to-edge app would show the theme-boot paint behind its home indicator.
    document.documentElement.style.backgroundColor = PAGE_BACKGROUND.dark;
    applyTheme('light', 140, 59, 19);
    expect(document.documentElement.style.backgroundColor).toBe(PAGE_BACKGROUND.light);
    expect(document.documentElement.style.colorScheme).toBe('light');
    applyTheme('dark', 140, 59, 19);
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('never leaves more than one theme-color tag behind', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
    applyTheme('dark', 140, 59, 19);
    applyTheme('light', 140, 59, 19);
    expect(metaCount()).toBe(1);
  });
});

describe('PAGE_BACKGROUND', () => {
  it('is the single definition the boot scripts are checked against', () => {
    // Each app's `theme-boot.js` copy is checked against the constant by `app-icons:check`.
    expect(PAGE_BACKGROUND).toEqual({ light: '#ffffff', dark: '#111111' });
  });
});
