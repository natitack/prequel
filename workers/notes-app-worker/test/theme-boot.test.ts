/**
 * public/theme-boot.js is generated from the manifest and src/lib/theme.ts is written by hand, so
 * running the script on what the adapter saves proves they agree: a wrong key or shape boots light.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThemeMode } from '@workers/react-ui/theme';
import { notesThemeAdapter, NOTES_DEFAULT_STATE } from '../src/lib/theme';

// A variable specifier: the script is a classic browser file, run once per import.
const bootScript = '../public/theme-boot.js';
const matchMedia = window.matchMedia;

async function bootAfterSaving(mode: ThemeMode): Promise<HTMLElement> {
  notesThemeAdapter.save({ ...NOTES_DEFAULT_STATE, mode });
  vi.resetModules();
  await import(/* @vite-ignore */ bootScript);
  return document.documentElement;
}

describe('public/theme-boot.js', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });
  afterEach(() => {
    window.matchMedia = matchMedia;
  });

  it('goes dark for the dark mode the adapter saves', async () => {
    const root = await bootAfterSaving('dark');
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.backgroundColor).not.toBe('');
  });

  it('stays light for a saved light mode, whatever the OS prefers', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const root = await bootAfterSaving('light');
    expect(root.classList.contains('dark')).toBe(false);
  });

  it('follows a dark OS for a saved system mode', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const root = await bootAfterSaving('system');
    expect(root.classList.contains('dark')).toBe(true);
  });
});
