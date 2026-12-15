/**
 * Tests for `getResolvedMode`, `getAccentColor9` and `applyTheme` on the document root.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getResolvedMode,
  getAccentColor9,
  applyTheme,
  computeThemeVariables,
  resolveDensity,
  getContrastColor,
  wcagContrastRatio,
  PRESET_HUES,
  LEGACY_COLOR_TO_HUE,
  oklchToHex,
  DEFAULT_LIGHTNESS,
  DEFAULT_CHROMA,
  HARMONY_PRESETS,
  SEMANTIC_HUES,
} from '../src/theme/index';
import { hexToOklch } from '../src/theme/oklch';
import { installMatchMedia } from '../src/test-setup';

/** Validate hex string format */
function isValidHex(hex: string): boolean {
  return /^#[0-9a-f]{6}$/.test(hex);
}

/** Read an inline custom property off `<html>` (`''` when unset). */
function cssVar(name: string): string {
  return document.documentElement.style.getPropertyValue(name);
}

describe('applyTheme — secondary accent (rule 9)', () => {
  const SAMPLE_HUE = 263;
  const CUSTOM = { source: 'custom' as const, hue: 320, lock: true };

  beforeEach(() => {
    document.documentElement.style.cssText = '';
  });

  it("writes no --secondary-* at all when the source is 'off'", () => {
    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic', {}, { source: 'off' });
    for (let step = 1; step <= 12; step++) {
      expect(cssVar(`--secondary-${step}`), `step ${step}`).toBe('');
    }
    expect(cssVar('--secondary-foreground')).toBe('');
  });

  it("is 'off' by default, so every existing call site is unchanged", () => {
    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic');
    expect(cssVar('--secondary-9')).toBe('');
    expect(cssVar('--secondary-foreground')).toBe('');
  });

  it('writes exactly EIGHT steps — 1, 4, 5 and 8 are deliberately absent', () => {
    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic', {}, CUSTOM);

    for (const step of [2, 3, 6, 7, 9, 10, 11, 12]) {
      expect(isValidHex(cssVar(`--secondary-${step}`)), `step ${step} set`).toBe(true);
    }
    // Steps 4, 5 and 8 are interaction states, which always take the primary.
    for (const step of [1, 4, 5, 8]) {
      expect(cssVar(`--secondary-${step}`), `step ${step} unset`).toBe('');
    }
    expect(isValidHex(cssVar('--secondary-foreground'))).toBe(true);
  });

  it('--chart-2 follows the secondary, and --chart-3..5 do not', () => {
    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic', {}, CUSTOM);

    expect(cssVar('--chart-2')).toBe(cssVar('--secondary-9'));
    expect(cssVar('--chart-2-6')).toBe(cssVar('--secondary-6'));
    expect(cssVar('--chart-2-3')).toBe(cssVar('--secondary-3'));

    expect(cssVar('--chart-palette-size')).toBe('3');
    expect(isValidHex(cssVar('--chart-3'))).toBe(true);
    expect(cssVar('--chart-3')).not.toBe(cssVar('--chart-2'));
  });

  it("repointing --chart-2 is a NO-OP for 'harmony' with lock on", () => {
    // Both paths derive the same hue, so they agree byte for byte. The repoint shows only for a
    // custom hue or with L/C unlocked.
    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic', {}, { source: 'off' });
    const offChart2 = cssVar('--chart-2');

    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic', {}, { source: 'harmony', lock: true });
    expect(cssVar('--chart-2')).toBe(offChart2);
    expect(cssVar('--secondary-9')).toBe(offChart2);
  });

  it('off → on → off removes the scale but leaves --chart-2 painted', () => {
    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic', {}, CUSTOM);
    expect(cssVar('--secondary-9')).not.toBe('');

    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic', {}, { source: 'off' });
    for (const step of [2, 3, 6, 7, 9, 10, 11, 12]) {
      expect(cssVar(`--secondary-${step}`), `step ${step}`).toBe('');
    }
    expect(cssVar('--secondary-foreground')).toBe('');
    // Every harmony apply rewrites `--chart-2`; a blank one would be an invisible series.
    expect(isValidHex(cssVar('--chart-2'))).toBe(true);
  });

  it('step 9 holds across modes for a mid seed; the tints flip with the mode', () => {
    // The dark-mode mirror is the identity at L >= 50; the low-seed half is in contrast-aa.test.ts.
    applyTheme('light', SAMPLE_HUE, 59, 19, 'triadic', {}, CUSTOM);
    const light = { s9: cssVar('--secondary-9'), s2: cssVar('--secondary-2') };

    applyTheme('dark', SAMPLE_HUE, 59, 19, 'triadic', {}, CUSTOM);
    expect(cssVar('--secondary-9')).toBe(light.s9);
    expect(cssVar('--secondary-2')).not.toBe(light.s2);
  });

  it('--secondary-foreground clears AA against the solid fill, at every hue', () => {
    // Same guarantee as --primary-foreground, from the same contrast ladder.
    for (let hue = 0; hue < 360; hue += 15) {
      applyTheme('light', 140, 59, 19, 'triadic', {}, { source: 'custom', hue, lock: true });
      const ratio = wcagContrastRatio(cssVar('--secondary-9'), cssVar('--secondary-foreground'));
      expect(ratio, `hue ${hue}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('Theme Utilities', () => {
  describe('getResolvedMode', () => {
    it('returns "light" for light mode', () => {
      expect(getResolvedMode('light')).toBe('light');
    });

    it('returns "dark" for dark mode', () => {
      expect(getResolvedMode('dark')).toBe('dark');
    });

    it('returns "dark" for system mode when prefers-color-scheme is dark', () => {
      installMatchMedia(true);
      expect(getResolvedMode('system')).toBe('dark');
    });

    it('returns "light" for system mode when prefers-color-scheme is light', () => {
      installMatchMedia(false);
      expect(getResolvedMode('system')).toBe('light');
    });
  });

  describe('getAccentColor9', () => {
    it('returns a valid hex string', () => {
      expect(isValidHex(getAccentColor9(235))).toBe(true);
    });

    it('returns different colors for different hues', () => {
      expect(getAccentColor9(0)).not.toBe(getAccentColor9(235));
    });

    it('defaults to light mode', () => {
      expect(getAccentColor9(140)).toBe(getAccentColor9(140, 'light'));
    });

    it('returns different colors for different lightness values', () => {
      const dark = getAccentColor9(140, 'light', 30);
      const bright = getAccentColor9(140, 'light', 80);
      expect(dark).not.toBe(bright);
    });

    it('returns grayscale at chroma 0', () => {
      const hex = getAccentColor9(140, 'light', DEFAULT_LIGHTNESS, 0);
      expect(isValidHex(hex)).toBe(true);
    });
  });

  describe('applyTheme', () => {
    let root: HTMLElement;

    beforeEach(() => {
      root = document.documentElement;
      root.style.cssText = '';
      root.classList.remove('dark');
    });

    it('sets --primary-1 through --primary-12', () => {
      applyTheme('light', 235);
      for (let i = 1; i <= 12; i++) {
        const value = root.style.getPropertyValue(`--primary-${i}`);
        expect(value).toBeTruthy();
        expect(isValidHex(value)).toBe(true);
      }
    });

    it('sets --neutral-1 through --neutral-12', () => {
      applyTheme('light', 235);
      for (let i = 1; i <= 12; i++) {
        const value = root.style.getPropertyValue(`--neutral-${i}`);
        expect(value).toBeTruthy();
        expect(isValidHex(value)).toBe(true);
      }
    });

    it('sets --primary-foreground', () => {
      applyTheme('light', 235);
      const contrast = root.style.getPropertyValue('--primary-foreground');
      expect(contrast).toBeTruthy();
      expect(isValidHex(contrast)).toBe(true);
    });

    it('sets --chart-1 to primary step 9 value', () => {
      applyTheme('light', 140);
      const primary9 = root.style.getPropertyValue('--primary-9');
      const chart1 = root.style.getPropertyValue('--chart-1');
      expect(chart1).toBe(primary9);
      expect(isValidHex(chart1)).toBe(true);

      expect(root.style.getPropertyValue('--chart-1-3')).toBe(
        root.style.getPropertyValue('--primary-3')
      );
      expect(root.style.getPropertyValue('--chart-1-11')).toBe(
        root.style.getPropertyValue('--primary-11')
      );
      expect(root.style.getPropertyValue('--chart-1-contrast')).toBe(
        root.style.getPropertyValue('--primary-foreground')
      );
    });

    it('sets chart colors --chart-2 through --chart-5 for tetradic', () => {
      applyTheme('light', 140);
      for (let i = 2; i <= 5; i++) {
        const value = root.style.getPropertyValue(`--chart-${i}`);
        expect(value).toBeTruthy();
        expect(isValidHex(value)).toBe(true);
      }
    });

    it('sets extended chart steps (step3, step6, step10, step11) for tetradic', () => {
      applyTheme('light', 140);
      for (let i = 2; i <= 5; i++) {
        for (const step of [3, 6, 10, 11]) {
          const value = root.style.getPropertyValue(`--chart-${i}-${step}`);
          expect(value).toBeTruthy();
          expect(isValidHex(value)).toBe(true);
        }
      }
    });

    it('sets --chart-N-contrast for tetradic', () => {
      applyTheme('light', 140);
      for (let i = 2; i <= 5; i++) {
        const value = root.style.getPropertyValue(`--chart-${i}-contrast`);
        expect(value).toBeTruthy();
        expect(isValidHex(value)).toBe(true);
      }
    });

    it('sets --chart-palette-size', () => {
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--chart-palette-size')).toBe('5'); // 1 accent + 4 tetradic
    });

    it('sets semantic scales (destructive, warning, info, yellow)', () => {
      applyTheme('light', 140);
      for (const name of ['destructive', 'warning', 'info', 'yellow']) {
        const value = root.style.getPropertyValue(`--${name}-1`);
        expect(value).toBeTruthy();
        expect(isValidHex(value)).toBe(true);
        expect(isValidHex(root.style.getPropertyValue(`--${name}-9`))).toBe(true);
        expect(isValidHex(root.style.getPropertyValue(`--${name}-12`))).toBe(true);
      }
    });

    it('adds dark class in dark mode', () => {
      applyTheme('dark', 235);
      expect(root.classList.contains('dark')).toBe(true);
    });

    it('removes dark class in light mode', () => {
      root.classList.add('dark');
      applyTheme('light', 235);
      expect(root.classList.contains('dark')).toBe(false);
    });

    it('sets --color-background to #ffffff in light mode', () => {
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--color-background')).toBe('#ffffff');
    });

    it('sets --color-background to #111111 in dark mode', () => {
      applyTheme('dark', 140);
      expect(root.style.getPropertyValue('--color-background')).toBe('#111111');
    });

    it('handles system mode by resolving to light or dark', () => {
      installMatchMedia(true);
      applyTheme('system', 235);
      expect(root.classList.contains('dark')).toBe(true);
      expect(root.style.getPropertyValue('--color-background')).toBe('#111111');
    });

    // White clears AA only at a higher L than the default 59, so the baseline moves there.
    // A brighter step 9 must still flip the foreground.
    it('high lightness: changes --primary-foreground for yellow hue', () => {
      applyTheme('light', 90, 30, DEFAULT_CHROMA);
      const contrastDark = root.style.getPropertyValue('--primary-foreground');
      expect(contrastDark).toBe('#ffffff'); // White text on a dark step 9

      applyTheme('light', 90, 90, DEFAULT_CHROMA);
      const contrastBright = root.style.getPropertyValue('--primary-foreground');
      expect(contrastBright).not.toBe('#ffffff'); // Dark text at high lightness
      expect(isValidHex(contrastBright)).toBe(true);
    });

    it('high lightness: changes --primary-foreground to dark text for blue hue', () => {
      applyTheme('light', 235, 30, DEFAULT_CHROMA);
      const contrastDark = root.style.getPropertyValue('--primary-foreground');
      expect(contrastDark).toBe('#ffffff');

      applyTheme('light', 235, 90, DEFAULT_CHROMA);
      const contrastBright = root.style.getPropertyValue('--primary-foreground');
      expect(contrastBright).not.toBe('#ffffff');
      expect(isValidHex(contrastBright)).toBe(true);
    });

    it('--primary-foreground clears WCAG AA against --primary-9', () => {
      // The pairing every solid accent button renders; the full sweep is in contrast-aa.test.ts.
      for (const [hue, lightness] of [
        [140, DEFAULT_LIGHTNESS],
        [149, 63], // green preset
        [235, DEFAULT_LIGHTNESS],
        [59, 67], // amber preset
      ] as const) {
        applyTheme('light', hue, lightness, DEFAULT_CHROMA);
        const background = root.style.getPropertyValue('--primary-9');
        const foreground = root.style.getPropertyValue('--primary-foreground');

        expect(
          wcagContrastRatio(background, foreground),
          `hue ${hue} L${lightness}: ${background} on ${foreground}`
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('lightness=90: step 9 is brighter', () => {
      applyTheme('light', 90, DEFAULT_LIGHTNESS, DEFAULT_CHROMA);
      const step9Default = root.style.getPropertyValue('--primary-9');

      applyTheme('light', 90, 90, DEFAULT_CHROMA);
      const step9Bright = root.style.getPropertyValue('--primary-9');

      expect(step9Default).not.toBe(step9Bright);
    });

    it('different lightness values produce different step 9', () => {
      applyTheme('light', 90, 30);
      const step9Dark = root.style.getPropertyValue('--primary-9');

      applyTheme('light', 90, 59);
      const step9Default = root.style.getPropertyValue('--primary-9');

      applyTheme('light', 90, 90);
      const step9Bright = root.style.getPropertyValue('--primary-9');

      expect(step9Dark).not.toBe(step9Default);
      expect(step9Default).not.toBe(step9Bright);
    });

    it('sets semantic contrast variables (destructive, warning, info, yellow)', () => {
      applyTheme('light', 140);
      const destructive = root.style.getPropertyValue('--destructive-foreground');
      expect(destructive).toBeTruthy();
      expect(isValidHex(destructive)).toBe(true);
      for (const name of ['warning', 'info', 'yellow']) {
        const value = root.style.getPropertyValue(`--${name}-contrast`);
        expect(value).toBeTruthy();
        expect(isValidHex(value)).toBe(true);
      }
    });

    it('sets --neutral-foreground', () => {
      applyTheme('light', 140);
      const value = root.style.getPropertyValue('--neutral-foreground');
      expect(value).toBeTruthy();
      expect(isValidHex(value)).toBe(true);
    });

    it('semantic contrast colors clear WCAG AA against step 9', () => {
      // Asserts 4.5:1 rather than `> 1`, which any two distinct colours pass.
      applyTheme('light', 140);
      // destructive uses -foreground suffix; others use -contrast
      const destStep9 = root.style.getPropertyValue('--destructive-9');
      const destContrast = root.style.getPropertyValue('--destructive-foreground');
      expect(
        wcagContrastRatio(destStep9, destContrast),
        `destructive: ${destStep9} on ${destContrast}`
      ).toBeGreaterThanOrEqual(4.5);

      for (const name of ['warning', 'info', 'yellow']) {
        const step9 = root.style.getPropertyValue(`--${name}-9`);
        const contrast = root.style.getPropertyValue(`--${name}-contrast`);

        expect(
          wcagContrastRatio(step9, contrast),
          `${name}: ${step9} on ${contrast}`
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  });

  describe('re-exports', () => {
    it('exports PRESET_HUES from oklch', () => {
      expect(Array.isArray(PRESET_HUES)).toBe(true);
      expect(PRESET_HUES.length).toBe(12);
    });

    it('exports LEGACY_COLOR_TO_HUE from oklch', () => {
      expect(typeof LEGACY_COLOR_TO_HUE).toBe('object');
      expect(LEGACY_COLOR_TO_HUE).toHaveProperty('grass');
    });

    it('exports getContrastColor from oklch', () => {
      expect(typeof getContrastColor).toBe('function');
    });

    it('exports oklchToHex from oklch', () => {
      expect(typeof oklchToHex).toBe('function');
    });

    it('exports DEFAULT_LIGHTNESS and DEFAULT_CHROMA', () => {
      expect(typeof DEFAULT_LIGHTNESS).toBe('number');
      expect(typeof DEFAULT_CHROMA).toBe('number');
    });

    it('exports HARMONY_PRESETS', () => {
      expect(typeof HARMONY_PRESETS).toBe('object');
      expect(HARMONY_PRESETS).toHaveProperty('tetradic');
      expect(HARMONY_PRESETS).toHaveProperty('complementary');
    });

    it('exports SEMANTIC_HUES', () => {
      expect(typeof SEMANTIC_HUES).toBe('object');
      expect(SEMANTIC_HUES).toHaveProperty('error');
    });
  });

  describe('applyTheme - harmony presets', () => {
    let root: HTMLElement;

    beforeEach(() => {
      root = document.documentElement;
      root.style.cssText = '';
      root.classList.remove('dark');
    });

    it('complementary: sets only --chart-2, clears --chart-3 through --chart-5', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic');
      expect(root.style.getPropertyValue('--chart-5')).toBeTruthy();

      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'complementary');
      expect(root.style.getPropertyValue('--chart-2')).toBeTruthy();
      expect(isValidHex(root.style.getPropertyValue('--chart-2'))).toBe(true);
      expect(root.style.getPropertyValue('--chart-3')).toBe('');
      expect(root.style.getPropertyValue('--chart-4')).toBe('');
      expect(root.style.getPropertyValue('--chart-5')).toBe('');
    });

    it('complementary: palette size is 2', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'complementary');
      expect(root.style.getPropertyValue('--chart-palette-size')).toBe('2');
    });

    it('triadic: sets --chart-2 and --chart-3, clears --chart-4 and --chart-5', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic');
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'triadic');
      expect(isValidHex(root.style.getPropertyValue('--chart-2'))).toBe(true);
      expect(isValidHex(root.style.getPropertyValue('--chart-3'))).toBe(true);
      expect(root.style.getPropertyValue('--chart-4')).toBe('');
      expect(root.style.getPropertyValue('--chart-5')).toBe('');
    });

    it('triadic: palette size is 3', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'triadic');
      expect(root.style.getPropertyValue('--chart-palette-size')).toBe('3');
    });

    it('each harmony preset sets correct palette size', () => {
      const expectedSizes: Record<string, string> = {
        tetradic: '5',
        triadic: '3',
        'split-complementary': '4',
        complementary: '2',
      };
      for (const [harmony, expected] of Object.entries(expectedSizes)) {
        applyTheme(
          'light',
          140,
          DEFAULT_LIGHTNESS,
          DEFAULT_CHROMA,
          harmony as keyof typeof HARMONY_PRESETS
        );
        expect(root.style.getPropertyValue('--chart-palette-size')).toBe(expected);
      }
    });
  });

  describe('applyTheme - semantic hue shifting', () => {
    let root: HTMLElement;

    beforeEach(() => {
      root = document.documentElement;
      root.style.cssText = '';
      root.classList.remove('dark');
    });

    it('semantic --destructive-9 changes when accent hue changes', () => {
      applyTheme('light', 0); // accent near destructive hue
      const destructiveWithRed = root.style.getPropertyValue('--destructive-9');

      applyTheme('light', 180); // accent opposite destructive hue
      const destructiveWithCyan = root.style.getPropertyValue('--destructive-9');

      expect(destructiveWithRed).not.toBe(destructiveWithCyan);
    });

    it('semantic --info-9 changes when accent hue changes', () => {
      applyTheme('light', 235); // accent near info hue
      const infoNear = root.style.getPropertyValue('--info-9');

      applyTheme('light', 55); // accent far from info hue
      const infoFar = root.style.getPropertyValue('--info-9');

      expect(infoNear).not.toBe(infoFar);
    });

    it('semantic contrast still provides valid colors', () => {
      for (let hue = 0; hue < 360; hue += 60) {
        applyTheme('light', hue);
        const destStep9 = root.style.getPropertyValue('--destructive-9');
        const destContrast = root.style.getPropertyValue('--destructive-foreground');
        expect(isValidHex(destStep9)).toBe(true);
        expect(isValidHex(destContrast)).toBe(true);
        expect(wcagContrastRatio(destStep9, destContrast)).toBeGreaterThan(1);

        for (const name of ['warning', 'info', 'yellow']) {
          const step9 = root.style.getPropertyValue(`--${name}-9`);
          const contrast = root.style.getPropertyValue(`--${name}-contrast`);
          expect(isValidHex(step9)).toBe(true);
          expect(isValidHex(contrast)).toBe(true);
          const ratio = wcagContrastRatio(step9, contrast);
          expect(ratio).toBeGreaterThan(1);
        }
      }
    });

    it('semantic colors respond to lightness/chroma within clamped range', () => {
      applyTheme('light', 140, 30, 5); // low L/C → clamped to 45/10
      const destructiveLow = root.style.getPropertyValue('--destructive-9');

      applyTheme('light', 140, 90, 35); // high L/C → clamped to 70/25
      const destructiveHigh = root.style.getPropertyValue('--destructive-9');

      expect(destructiveLow).not.toBe(destructiveHigh);
    });
  });

  describe('applyTheme - UI fields', () => {
    let root: HTMLElement;

    beforeEach(() => {
      root = document.documentElement;
      root.style.cssText = '';
      root.classList.remove('dark');
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** Answers to the `min-width` queries density reads, from md to lg and from lg up. */
    const atMd = (query: string) => query.includes('768') && !query.includes('1024');
    const atLg = (query: string) => query.includes('768') || query.includes('1024');

    it('writes default --radius of 0.5rem when ui.radius is omitted', () => {
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--radius')).toBe('0.5rem');
    });

    it('writes static --ring-width and --ring-offset defaults', () => {
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--ring-width')).toBe('2px');
      expect(root.style.getPropertyValue('--ring-offset')).toBe('2px');
    });

    it('defaults to comfortable density when matchMedia is unavailable (SSR/headless)', () => {
      vi.stubGlobal('matchMedia', undefined);
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--density-pad-button')).toBe('0.5rem 1rem');
      expect(root.style.getPropertyValue('--density-pad-input')).toBe('0.5rem 0.75rem');
      expect(root.style.getPropertyValue('--density-row-height')).toBe('40px');
    });

    // The narrowest viewport takes the densest tier, since vertical space is scarce there.
    it('resolves compact density below md breakpoint (<768px)', () => {
      installMatchMedia(false);
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--density-pad-button')).toBe('0.5rem 0.75rem');
      expect(root.style.getPropertyValue('--density-pad-input')).toBe('0.375rem 0.5rem');
      expect(root.style.getPropertyValue('--density-row-height')).toBe('32px');
    });

    it('resolves comfortable density at md breakpoint (768px..1023px)', () => {
      installMatchMedia(atMd);
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--density-pad-button')).toBe('0.5rem 1rem');
      expect(root.style.getPropertyValue('--density-pad-input')).toBe('0.5rem 0.75rem');
      expect(root.style.getPropertyValue('--density-row-height')).toBe('40px');
    });

    it('resolves spacious density at lg breakpoint (>=1024px)', () => {
      installMatchMedia(atLg);
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--density-pad-button')).toBe('0.75rem 1.25rem');
      expect(root.style.getPropertyValue('--density-pad-input')).toBe('0.625rem 1rem');
      expect(root.style.getPropertyValue('--density-row-height')).toBe('44px');
    });

    // A wider viewport never resolves to a shorter row than a narrower one.
    it('never gives a narrower viewport a taller row than a wider one', () => {
      const bracket = (matcher: (query: string) => boolean) => {
        installMatchMedia(matcher);
        applyTheme('light', 140);
        return Number.parseInt(root.style.getPropertyValue('--density-row-height'), 10);
      };

      const narrow = bracket(() => false);
      const medium = bracket(atMd);
      const wide = bracket(atLg);

      expect(narrow).toBeLessThanOrEqual(medium);
      expect(medium).toBeLessThanOrEqual(wide);
    });

    it('writes per-axis derivative density tokens for comfortable density', () => {
      // Per-axis tokens let Tailwind utilities consume the `Ypx Xpx` padding shorthand split.
      installMatchMedia(atMd);
      applyTheme('light', 140);
      expect(root.style.getPropertyValue('--density-pad-button-y')).toBe('0.5rem');
      expect(root.style.getPropertyValue('--density-pad-button-x')).toBe('1rem');
      expect(root.style.getPropertyValue('--density-pad-input-y')).toBe('0.5rem');
      expect(root.style.getPropertyValue('--density-pad-input-x')).toBe('0.75rem');
    });

    it('writes per-axis derivative density tokens for compact density', () => {
      installMatchMedia(false);
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic');
      expect(root.style.getPropertyValue('--density-pad-button-y')).toBe('0.5rem');
      expect(root.style.getPropertyValue('--density-pad-button-x')).toBe('0.75rem');
      expect(root.style.getPropertyValue('--density-pad-input-y')).toBe('0.375rem');
      expect(root.style.getPropertyValue('--density-pad-input-x')).toBe('0.5rem');
    });

    it('writes per-axis derivative density tokens for spacious density', () => {
      installMatchMedia(atLg);
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic');
      expect(root.style.getPropertyValue('--density-pad-button-y')).toBe('0.75rem');
      expect(root.style.getPropertyValue('--density-pad-button-x')).toBe('1.25rem');
      expect(root.style.getPropertyValue('--density-pad-input-y')).toBe('0.625rem');
      expect(root.style.getPropertyValue('--density-pad-input-x')).toBe('1rem');
    });

    it('defaults --font-sans to IBM Plex Sans (rule 8)', () => {
      // Plex is the design-language default; the system face differs per operating system.
      applyTheme('light', 140);
      const fontSans = root.style.getPropertyValue('--font-sans');
      expect(fontSans).toContain('IBM Plex Sans Variable');
      // Still degrades gracefully if the webfont has not loaded.
      expect(fontSans).toContain('system-ui');
    });

    it('writes the system stack for an explicit ui.fontSans = "system"', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic', {
        fontSans: 'system',
      });
      const fontSans = root.style.getPropertyValue('--font-sans');
      expect(fontSans).toContain('system-ui');
      expect(fontSans).toContain('-apple-system');
      expect(fontSans).not.toContain('IBM Plex');
    });

    it('writes --font-mono unconditionally, independent of the sans selection', () => {
      // The mono face carries figures, code and key glyphs, so it is fixed, not user-selectable.
      for (const fontSans of ['plex', 'system', 'inter', 'geist'] as const) {
        applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic', { fontSans });
        const fontMono = root.style.getPropertyValue('--font-mono');

        // IBM Plex Mono has no variable build upstream, so no "Variable" suffix.
        expect(fontMono).toContain('IBM Plex Mono');
        expect(fontMono).not.toContain('IBM Plex Mono Variable');
        expect(fontMono).toContain('ui-monospace');
      }
    });

    it('overrides --radius from ui.radius', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic', { radius: 0.75 });
      expect(root.style.getPropertyValue('--radius')).toBe('0.75rem');
    });

    it('writes Inter Variable stack for ui.fontSans = "inter"', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic', {
        fontSans: 'inter',
      });
      const fontSans = root.style.getPropertyValue('--font-sans');
      expect(fontSans).toContain('Inter Variable');
    });

    it('writes Geist Variable stack for ui.fontSans = "geist"', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic', {
        fontSans: 'geist',
      });
      const fontSans = root.style.getPropertyValue('--font-sans');
      expect(fontSans).toContain('Geist Variable');
    });

    it('writes JetBrains Mono Variable stack for ui.fontSans = "jetbrains-mono"', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic', {
        fontSans: 'jetbrains-mono',
      });
      const fontSans = root.style.getPropertyValue('--font-sans');
      expect(fontSans).toContain('JetBrains Mono Variable');
      expect(fontSans).toContain('monospace');
    });

    it('combined UI override writes radius and font-sans values', () => {
      applyTheme('light', 140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'tetradic', {
        radius: 0.75,
        fontSans: 'inter',
      });
      expect(root.style.getPropertyValue('--radius')).toBe('0.75rem');
      expect(root.style.getPropertyValue('--font-sans')).toContain('Inter Variable');
    });

    it('no stale --accent-N / --gray-N / --error-N variables remain after apply', () => {
      applyTheme('light', 140);
      for (let i = 1; i <= 12; i++) {
        expect(root.style.getPropertyValue(`--accent-${i}`)).toBe('');
        expect(root.style.getPropertyValue(`--gray-${i}`)).toBe('');
        expect(root.style.getPropertyValue(`--error-${i}`)).toBe('');
      }
    });
  });
});

/** Every custom property `applyTheme` left inline on `<html>`. */
function inlineVariables(): Record<string, string> {
  const style = document.documentElement.style;
  const out: Record<string, string> = {};
  for (let i = 0; i < style.length; i++) {
    const name = style.item(i);
    if (name.startsWith('--')) out[name] = style.getPropertyValue(name);
  }
  return out;
}

describe('computeThemeVariables', () => {
  beforeEach(() => {
    document.documentElement.style.cssText = '';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('--link-visited', () => {
    const HUES = Array.from({ length: 24 }, (_, step) => step * 15);
    const BRANDS = HUES.flatMap((hue) =>
      (['light', 'dark'] as const).flatMap((mode) =>
        [
          { lightness: DEFAULT_LIGHTNESS, chroma: DEFAULT_CHROMA },
          { lightness: 50, chroma: 0 },
          { lightness: 45, chroma: 8 },
          { lightness: 70, chroma: 30 },
        ].map((shade) => ({ mode, hue, ...shade }))
      )
    );

    it('reads as text on the page under every brand', () => {
      for (const brand of BRANDS) {
        const vars = computeThemeVariables(brand);
        expect(
          wcagContrastRatio(vars['--link-visited'], vars['--color-background']),
          JSON.stringify(brand)
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('never matches the unvisited link, even under a grey brand', () => {
      for (const brand of BRANDS) {
        const vars = computeThemeVariables(brand);
        expect(vars['--link-visited'], JSON.stringify(brand)).not.toBe(vars['--primary-11']);
      }
    });

    it('is the brand itself, muted: its own hue, with less chroma', () => {
      for (const hue of HUES) {
        const vars = computeThemeVariables({ mode: 'light', hue });
        const visited = hexToOklch(vars['--link-visited']);
        const unvisited = hexToOklch(vars['--primary-11']);
        expect(visited.c, String(hue)).toBeLessThan(unvisited.c);
        const apart = Math.abs(((visited.h - unvisited.h + 540) % 360) - 180);
        expect(apart, String(hue)).toBeLessThan(25);
      }
    });

    it('follows the theme when the brand changes', () => {
      const under = (hue: number) =>
        computeThemeVariables({ mode: 'light', hue })['--link-visited'];
      expect(under(140)).not.toBe(under(300));
    });
  });

  const SEEDS = [
    { mode: 'light', hue: 140 },
    { mode: 'dark', hue: 263, lightness: 70, chroma: 12 },
    { mode: 'light', hue: 25, harmony: 'complementary', ui: { radius: 0.75, fontSans: 'inter' } },
    { mode: 'dark', hue: 200, secondary: { source: 'custom', hue: 320, lock: true } },
  ] as const;

  for (const seed of SEEDS) {
    it(`is exactly what applyTheme writes (${seed.mode}, hue ${seed.hue})`, () => {
      const { mode, hue, ...rest } = seed;
      const lightness = 'lightness' in rest ? rest.lightness : DEFAULT_LIGHTNESS;
      const chroma = 'chroma' in rest ? rest.chroma : DEFAULT_CHROMA;
      const harmony = 'harmony' in rest ? rest.harmony : 'tetradic';
      const ui = 'ui' in rest ? rest.ui : {};
      const secondary = 'secondary' in rest ? rest.secondary : undefined;
      applyTheme(mode, hue, lightness, chroma, harmony, ui, secondary);

      const computed = computeThemeVariables({
        mode,
        hue,
        lightness,
        chroma,
        harmony,
        ui,
        secondary,
        density: resolveDensity(),
      });
      expect(computed).toEqual(inlineVariables());
    });
  }

  it('clears the variables a previous theme wrote and this one does not', () => {
    applyTheme(
      'light',
      200,
      DEFAULT_LIGHTNESS,
      DEFAULT_CHROMA,
      'tetradic',
      {},
      {
        source: 'custom',
        hue: 320,
        lock: true,
      }
    );
    applyTheme('light', 200, DEFAULT_LIGHTNESS, DEFAULT_CHROMA, 'complementary');
    expect(inlineVariables()).toEqual(
      computeThemeVariables({
        mode: 'light',
        hue: 200,
        harmony: 'complementary',
        density: resolveDensity(),
      })
    );
  });

  it('defaults like applyTheme, with the comfortable density a page without a viewport gets', () => {
    const variables = computeThemeVariables({ mode: 'light', hue: 140 });
    expect(variables['--radius']).toBe('0.5rem');
    expect(variables['--density-row-height']).toBe('40px');
    expect(variables['--font-sans']).toContain('IBM Plex Sans');
    expect(variables['--color-background']).toBe('#ffffff');
    expect(computeThemeVariables({ mode: 'dark', hue: 140 })['--color-background']).toBe('#111111');
  });

  it('reads no DOM, so a build step can call it', () => {
    vi.stubGlobal('document', undefined);
    vi.stubGlobal('window', undefined);
    expect(computeThemeVariables({ mode: 'dark', hue: 30 })['--primary-9']).toMatch(
      /^#[0-9a-f]{6}$/
    );
  });
});
