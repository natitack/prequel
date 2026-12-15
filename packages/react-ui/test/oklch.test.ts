// @vitest-environment node
/**
 * Characterization tests for the OKLCH Color Generation Engine
 *
 * Tests the color space conversion pipeline, gamut mapping, scale generation,
 * tetradic palette, contrast detection, and exported constants.
 */

import { describe, it, expect } from 'vitest';
import {
  oklchToHex,
  DEFAULT_LIGHTNESS,
  DEFAULT_CHROMA,
  generateAccentScale,
  generateGrayScale,
  generateTetradicPalette,
  generateHarmonyPalette,
  HARMONY_PRESETS,
  needsDarkText,
  getContrastColor,
  getDarkCandidate,
  wcagContrastRatio,
  hexToLuminance,
  PRESET_HUES,
  LEGACY_COLOR_TO_HUE,
  SEMANTIC_HUES,
  srgbToLinear,
  linearSrgbToOklab,
  oklabToOklch,
  hexToOklch,
  parseColorInput,
  shiftHueToward,
  getSemanticHues,
  clamp,
  computeStepHex,
  SEMANTIC_LIGHTNESS_RANGE,
  SEMANTIC_CHROMA_RANGE,
} from '../src/theme/oklch';

/** Validate hex string format: 7 chars, # prefix, lowercase hex digits */
function isValidHex(hex: string): boolean {
  return /^#[0-9a-f]{6}$/.test(hex);
}

/** Parse hex to RGB components (0-255) */
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

/** Compute relative luminance (WCAG formula) from hex */
function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const [rs, gs, bs] = [r / 255, g / 255, b / 255].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

describe('OKLCH Color Generation Engine', () => {
  describe('oklchToHex', () => {
    it('converts black (L=0) to #000000', () => {
      expect(oklchToHex(0, 0, 0)).toBe('#000000');
    });

    it('converts white (L=1, C=0) to #ffffff', () => {
      expect(oklchToHex(1, 0, 0)).toBe('#ffffff');
    });
  });

  describe('defaults', () => {
    it('DEFAULT_LIGHTNESS is 59', () => {
      expect(DEFAULT_LIGHTNESS).toBe(59);
    });

    it('DEFAULT_CHROMA is 19', () => {
      expect(DEFAULT_CHROMA).toBe(19);
    });
  });

  describe('computeStepHex', () => {
    it('matches generateAccentScale output for all 12 steps in light mode', () => {
      const hue = 235;
      const scale = generateAccentScale(hue, 'light');
      for (let i = 0; i < 12; i++) {
        expect(computeStepHex(hue, 'light', i)).toBe(scale[i]);
      }
    });

    it('matches generateAccentScale output for all 12 steps in dark mode', () => {
      const hue = 140;
      const scale = generateAccentScale(hue, 'dark');
      for (let i = 0; i < 12; i++) {
        expect(computeStepHex(hue, 'dark', i)).toBe(scale[i]);
      }
    });

    it('respects custom lightness and chroma for step 9', () => {
      const hue = 25;
      const lightness = 70;
      const chroma = 30;
      const scale = generateAccentScale(hue, 'light', lightness, chroma);
      expect(computeStepHex(hue, 'light', 8, lightness, chroma)).toBe(scale[8]);
    });

    it('respects step 10 offset in both modes', () => {
      const hue = 300;
      const lightness = 60;
      const chroma = 20;
      const lightScale = generateAccentScale(hue, 'light', lightness, chroma);
      const darkScale = generateAccentScale(hue, 'dark', lightness, chroma);
      expect(computeStepHex(hue, 'light', 9, lightness, chroma)).toBe(lightScale[9]);
      expect(computeStepHex(hue, 'dark', 9, lightness, chroma)).toBe(darkScale[9]);
    });

    it('returns valid hex for all steps', () => {
      for (let i = 0; i < 12; i++) {
        expect(isValidHex(computeStepHex(200, 'light', i))).toBe(true);
      }
    });
  });

  describe('generateAccentScale', () => {
    it('returns exactly 12 hex strings', () => {
      const scale = generateAccentScale(235, 'light');
      expect(scale).toHaveLength(12);
      for (const hex of scale) {
        expect(isValidHex(hex)).toBe(true);
      }
    });

    it('light mode: step 1 is lightest, step 12 is darkest', () => {
      const scale = generateAccentScale(235, 'light');
      const lumFirst = relativeLuminance(scale[0]);
      const lumLast = relativeLuminance(scale[11]);
      expect(lumFirst).toBeGreaterThan(lumLast);
    });

    it('dark mode: step 1 is darkest, step 12 is lightest', () => {
      const scale = generateAccentScale(235, 'dark');
      const lumFirst = relativeLuminance(scale[0]);
      const lumLast = relativeLuminance(scale[11]);
      expect(lumFirst).toBeLessThan(lumLast);
    });

    it('different hues produce different scales', () => {
      const red = generateAccentScale(0, 'light');
      const blue = generateAccentScale(235, 'light');
      const allSame = red.every((hex, i) => hex === blue[i]);
      expect(allSame).toBe(false);
    });

    it('hue 0 and hue 360 produce identical scales', () => {
      const scale0 = generateAccentScale(0, 'light');
      const scale360 = generateAccentScale(360, 'light');
      expect(scale0).toEqual(scale360);
    });

    it('produces valid scales for all preset hues', () => {
      for (const { hue } of PRESET_HUES) {
        const lightScale = generateAccentScale(hue, 'light');
        const darkScale = generateAccentScale(hue, 'dark');
        expect(lightScale).toHaveLength(12);
        expect(darkScale).toHaveLength(12);
        for (const hex of [...lightScale, ...darkScale]) {
          expect(isValidHex(hex)).toBe(true);
        }
      }
    });

    // Lightness parameter tests
    it('lightness=90: step 9 is brighter than default for all preset hues', () => {
      for (const { hue } of PRESET_HUES) {
        const normal = generateAccentScale(hue, 'light');
        const bright = generateAccentScale(hue, 'light', 90);
        const lumNormal = relativeLuminance(normal[8]);
        const lumBright = relativeLuminance(bright[8]);
        expect(lumBright).toBeGreaterThan(lumNormal);
      }
    });

    it('lightness=30: step 9 is darker than default for all preset hues', () => {
      for (const { hue } of PRESET_HUES) {
        const normal = generateAccentScale(hue, 'light');
        const dark = generateAccentScale(hue, 'light', 30);
        const lumNormal = relativeLuminance(normal[8]);
        const lumDark = relativeLuminance(dark[8]);
        expect(lumDark).toBeLessThan(lumNormal);
      }
    });

    it('lightness changes only affect steps 9-10, not other steps', () => {
      const normal = generateAccentScale(90, 'light');
      const bright = generateAccentScale(90, 'light', 90);
      for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 10, 11]) {
        expect(bright[i]).toBe(normal[i]);
      }
    });

    it('step 10 tracks step 9 with offset in light mode', () => {
      const scale = generateAccentScale(235, 'light', 70);
      const lum9 = relativeLuminance(scale[8]);
      const lum10 = relativeLuminance(scale[9]);
      // In light mode step 10 is slightly darker than step 9
      expect(lum10).toBeLessThan(lum9);
    });

    it('step 10 tracks step 9 with offset in dark mode', () => {
      const scale = generateAccentScale(235, 'dark', 50);
      const lum9 = relativeLuminance(scale[8]);
      const lum10 = relativeLuminance(scale[9]);
      // In dark mode step 10 is slightly lighter than step 9
      expect(lum10).toBeGreaterThan(lum9);
    });

    // Chroma parameter tests
    it('chroma=0: produces grayscale output', () => {
      const scale = generateAccentScale(235, 'light', DEFAULT_LIGHTNESS, 0);
      for (const hex of scale) {
        expect(isValidHex(hex)).toBe(true);
        const { r, g, b } = hexToRgb(hex);
        // Zero chroma should produce near-neutral colors
        const maxSpread = Math.max(r, g, b) - Math.min(r, g, b);
        expect(maxSpread).toBeLessThanOrEqual(2);
      }
    });

    it('chroma=40: produces valid (gamut-mapped) output', () => {
      const scale = generateAccentScale(235, 'light', DEFAULT_LIGHTNESS, 40);
      expect(scale).toHaveLength(12);
      for (const hex of scale) {
        expect(isValidHex(hex)).toBe(true);
      }
    });

    it('higher chroma produces more saturated step 9', () => {
      const low = generateAccentScale(235, 'light', DEFAULT_LIGHTNESS, 5);
      const high = generateAccentScale(235, 'light', DEFAULT_LIGHTNESS, 35);
      const { r: lr, g: lg, b: lb } = hexToRgb(low[8]);
      const { r: hr, g: hg, b: hb } = hexToRgb(high[8]);
      // Higher chroma should have larger RGB spread (more saturated)
      const lowSpread = Math.max(lr, lg, lb) - Math.min(lr, lg, lb);
      const highSpread = Math.max(hr, hg, hb) - Math.min(hr, hg, hb);
      expect(highSpread).toBeGreaterThan(lowSpread);
    });

    it('defaults match expected values (lightness=59, chroma=19)', () => {
      const withDefaults = generateAccentScale(235, 'light');
      const withExplicit = generateAccentScale(235, 'light', 59, 19);
      expect(withDefaults).toEqual(withExplicit);
    });
  });

  describe('generateGrayScale', () => {
    it('returns 12 valid hex strings', () => {
      const scale = generateGrayScale(140, 'light');
      expect(scale).toHaveLength(12);
      for (const hex of scale) {
        expect(isValidHex(hex)).toBe(true);
      }
    });

    it('grays are near-neutral (R, G, B values are close together)', () => {
      const scale = generateGrayScale(140, 'light');
      for (const hex of scale) {
        const { r, g, b } = hexToRgb(hex);
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        // Gray chroma is very low, so RGB spread should be small
        expect(max - min).toBeLessThanOrEqual(15);
      }
    });

    it('different accent hues produce subtly different gray tints', () => {
      const grayRed = generateGrayScale(0, 'light');
      const grayBlue = generateGrayScale(235, 'light');
      // Mid-steps should differ slightly due to hue tinting
      const hasDifference = grayRed.some((hex, i) => hex !== grayBlue[i]);
      expect(hasDifference).toBe(true);
    });

    it('light mode gray step 1 is lightest', () => {
      const scale = generateGrayScale(140, 'light');
      const lumFirst = relativeLuminance(scale[0]);
      const lumLast = relativeLuminance(scale[11]);
      expect(lumFirst).toBeGreaterThan(lumLast);
    });

    it('dark mode gray step 12 is lightest', () => {
      const scale = generateGrayScale(140, 'dark');
      const lumFirst = relativeLuminance(scale[0]);
      const lumLast = relativeLuminance(scale[11]);
      expect(lumFirst).toBeLessThan(lumLast);
    });

    it('chroma=0: grays are perfectly neutral', () => {
      const scale = generateGrayScale(140, 'light', 0);
      for (const hex of scale) {
        const { r, g, b } = hexToRgb(hex);
        const maxSpread = Math.max(r, g, b) - Math.min(r, g, b);
        expect(maxSpread).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('generateTetradicPalette', () => {
    it('returns 4 colors and 4 hues', () => {
      const palette = generateTetradicPalette(140, 'light');
      expect(palette.colors).toHaveLength(4);
      expect(palette.hues).toHaveLength(4);
    });

    it('hues are offset by 90°, 180°, 270°, 45° from base', () => {
      const palette = generateTetradicPalette(140, 'light');
      expect(palette.hues[0]).toBe(230); // 140 + 90
      expect(palette.hues[1]).toBe(320); // 140 + 180
      expect(palette.hues[2]).toBe(50); // (140 + 270) % 360
      expect(palette.hues[3]).toBe(185); // 140 + 45
    });

    it('hues wrap around 360°', () => {
      const palette = generateTetradicPalette(300, 'light');
      expect(palette.hues[0]).toBe(30); // (300 + 90) % 360
      expect(palette.hues[1]).toBe(120); // (300 + 180) % 360
      expect(palette.hues[2]).toBe(210); // (300 + 270) % 360
      expect(palette.hues[3]).toBe(345); // 300 + 45
      for (const hue of palette.hues) {
        expect(hue).toBeGreaterThanOrEqual(0);
        expect(hue).toBeLessThan(360);
      }
    });

    it('each color has all required steps as valid hex', () => {
      const palette = generateTetradicPalette(140, 'light');
      for (const color of palette.colors) {
        expect(isValidHex(color.step3)).toBe(true);
        expect(isValidHex(color.step6)).toBe(true);
        expect(isValidHex(color.step9)).toBe(true);
        expect(isValidHex(color.step10)).toBe(true);
        expect(isValidHex(color.step11)).toBe(true);
      }
    });

    it('dark mode produces different colors than light mode', () => {
      const light = generateTetradicPalette(140, 'light');
      const dark = generateTetradicPalette(140, 'dark');
      // Step 3 should differ (different lightness in light vs dark mode)
      expect(light.colors[0].step3).not.toBe(dark.colors[0].step3);
    });
  });

  describe('getDarkCandidate', () => {
    it('returns same value as generateAccentScale step 12', () => {
      for (const hue of [0, 90, 140, 235, 330]) {
        const scaleStep12 = generateAccentScale(hue, 'light')[11];
        expect(getDarkCandidate(hue)).toBe(scaleStep12);
      }
    });

    it('matches scale step 12 with custom lightness/chroma', () => {
      const hue = 210;
      const lightness = 70;
      const chroma = 25;
      const scaleStep12 = generateAccentScale(hue, 'light', lightness, chroma)[11];
      expect(getDarkCandidate(hue, lightness, chroma)).toBe(scaleStep12);
    });
  });

  describe('needsDarkText', () => {
    // Defined as "white cannot clear AA here", so the result follows the contrast floor.

    it('is true exactly where white misses AA', () => {
      for (let hue = 0; hue <= 360; hue += 15) {
        for (const lightness of [30, 45, 59, 70, 85]) {
          const bgHex = oklchToHex(lightness / 100, DEFAULT_CHROMA / 100, hue);
          const whiteClears = wcagContrastRatio(bgHex, '#ffffff') >= 4.5;

          expect(needsDarkText(hue, lightness, DEFAULT_CHROMA), `hue ${hue} L${lightness}`).toBe(
            !whiteClears
          );
        }
      }
    });

    it('agrees with getContrastColor by construction', () => {
      for (let hue = 0; hue <= 360; hue += 30) {
        for (const lightness of [30, 59, 90]) {
          expect(needsDarkText(hue, lightness, DEFAULT_CHROMA)).toBe(
            getContrastColor(hue, lightness, DEFAULT_CHROMA) !== '#ffffff'
          );
        }
      }
    });

    it('returns false for magenta/red hues at default, where white still clears AA', () => {
      // 4.56:1 and 4.50:1 respectively — narrow, but passing.
      expect(needsDarkText(0)).toBe(false);
      expect(needsDarkText(330)).toBe(false);
      expect(needsDarkText(30)).toBe(false);
    });

    it('returns true for mid-spectrum hues at default, where white does not', () => {
      // These sit in the band (~45-105 and ~240-300) where white tops out around
      // 4.0-4.4:1. They rendered white-on-green/teal/blue labels below AA.
      expect(needsDarkText(150)).toBe(true);
      expect(needsDarkText(210)).toBe(true);
      expect(needsDarkText(90)).toBe(true);
    });

    it('returns consistent results for the same hue', () => {
      const result1 = needsDarkText(90);
      const result2 = needsDarkText(90);
      expect(result1).toBe(result2);
    });

    // High lightness → dark text
    it('high lightness (90): returns true for all hues', () => {
      for (let hue = 0; hue <= 360; hue += 30) {
        expect(needsDarkText(hue, 90, DEFAULT_CHROMA)).toBe(true);
      }
    });

    // Low lightness → white text
    it('low lightness (30): returns false for all hues', () => {
      for (let hue = 0; hue <= 360; hue += 30) {
        expect(needsDarkText(hue, 30, DEFAULT_CHROMA)).toBe(false);
      }
    });

    // Different hues flip at different lightness values
    it('yellow and blue flip at similar but potentially different lightness', () => {
      let yellowFlip = 100;
      let blueFlip = 100;
      // Sweep from well below the default: both hues now flip at or before it.
      for (let l = 20; l <= 100; l++) {
        if (yellowFlip === 100 && needsDarkText(90, l, DEFAULT_CHROMA)) yellowFlip = l;
        if (blueFlip === 100 && needsDarkText(235, l, DEFAULT_CHROMA)) blueFlip = l;
      }
      // Both should flip somewhere below 100
      expect(yellowFlip).toBeLessThan(100);
      expect(blueFlip).toBeLessThan(100);
      // They should flip within a reasonable range of each other
      expect(Math.abs(yellowFlip - blueFlip)).toBeLessThanOrEqual(10);
    });

    it('flips monotonically — once dark is needed, it stays needed as L rises', () => {
      for (const hue of [0, 90, 140, 235, 330]) {
        let flipped = false;
        for (let l = 0; l <= 100; l++) {
          const dark = needsDarkText(hue, l, DEFAULT_CHROMA);
          if (dark) flipped = true;
          if (flipped) {
            expect(dark, `hue ${hue} un-flipped at L${l}`).toBe(true);
          }
        }
      }
    });

    // Zero chroma (grayscale) - contrast depends only on lightness
    it('chroma=0: contrast depends on lightness only', () => {
      expect(needsDarkText(90, 80, 0)).toBe(true); // bright gray
      expect(needsDarkText(90, 30, 0)).toBe(false); // dark gray
    });
  });

  describe('getContrastColor', () => {
    it('returns #ffffff at default lightness where white clears AA', () => {
      // Magenta/red step 9s are dark enough for a white label — 4.56:1 each.
      // The margin is thin: hue 300 measures 4.48 and so goes dark.
      expect(getContrastColor(0)).toBe('#ffffff');
      expect(getContrastColor(330)).toBe('#ffffff');
      expect(getContrastColor(360)).toBe('#ffffff');
    });

    it('returns a dark label at default lightness where white does not clear AA', () => {
      // White reaches only 4.03:1 and 4.13:1 for these hues, below AA.
      for (const hue of [235, 90, 150]) {
        const color = getContrastColor(hue);
        expect(color).not.toBe('#ffffff');
        expect(isValidHex(color)).toBe(true);
      }
    });

    it('always returns valid hex format', () => {
      for (let hue = 0; hue <= 360; hue += 30) {
        const color = getContrastColor(hue);
        expect(isValidHex(color)).toBe(true);
      }
    });

    it('high lightness: returns dark color for all hues', () => {
      for (let hue = 0; hue <= 360; hue += 30) {
        const color = getContrastColor(hue, 90, DEFAULT_CHROMA);
        expect(color).not.toBe('#ffffff');
        expect(isValidHex(color)).toBe(true);
        expect(relativeLuminance(color)).toBeLessThan(0.15);
      }
    });

    it('low lightness: returns white for all hues', () => {
      for (let hue = 0; hue <= 360; hue += 30) {
        expect(getContrastColor(hue, 30, DEFAULT_CHROMA)).toBe('#ffffff');
      }
    });

    it('always clears WCAG AA across hues and lightness values', () => {
      // This replaced a "picks the higher-contrast of white and step 12" check.
      // That was satisfiable by two failing options, and duly was: the previous
      // selector returned sub-4.5:1 labels for the default seed and the green
      // preset while passing that assertion. The threshold is the real contract.
      // `test/contrast-aa.test.ts` sweeps the full slider range; this is the
      // unit-level guard next to the function itself.
      for (let hue = 0; hue <= 360; hue += 30) {
        for (const lightness of [40, 50, 59, 65, 70, 80, 90]) {
          const bgHex = oklchToHex(lightness / 100, DEFAULT_CHROMA / 100, hue);
          const chosen = getContrastColor(hue, lightness, DEFAULT_CHROMA);
          const ratio = wcagContrastRatio(bgHex, chosen);

          expect(ratio, `hue ${hue} L${lightness}: ${bgHex} on ${chosen}`).toBeGreaterThanOrEqual(
            4.5
          );
        }
      }
    });

    it('only darkens the label when white misses AA', () => {
      for (let hue = 0; hue <= 360; hue += 30) {
        for (const lightness of [40, 50, 59, 65, 70, 80, 90]) {
          const bgHex = oklchToHex(lightness / 100, DEFAULT_CHROMA / 100, hue);
          const chosen = getContrastColor(hue, lightness, DEFAULT_CHROMA);

          if (chosen !== '#ffffff') {
            expect(wcagContrastRatio(bgHex, '#ffffff')).toBeLessThan(4.5);
          }
        }
      }
    });

    it('returns valid contrast for all semantic hues', () => {
      for (const [, hue] of Object.entries(SEMANTIC_HUES)) {
        const color = getContrastColor(hue);
        expect(isValidHex(color)).toBe(true);
      }
    });
  });

  describe('wcagContrastRatio', () => {
    it('returns 21:1 for black on white', () => {
      expect(wcagContrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    });

    it('returns 1:1 for same color', () => {
      expect(wcagContrastRatio('#888888', '#888888')).toBeCloseTo(1, 2);
    });

    it('is symmetric (order does not matter)', () => {
      const ratio1 = wcagContrastRatio('#ff0000', '#ffffff');
      const ratio2 = wcagContrastRatio('#ffffff', '#ff0000');
      expect(ratio1).toBeCloseTo(ratio2, 5);
    });

    it('white on dark blue exceeds 4.5:1', () => {
      const ratio = wcagContrastRatio('#1e3a5f', '#ffffff');
      expect(ratio).toBeGreaterThan(4.5);
    });

    it('is always >= 1', () => {
      const pairs: [string, string][] = [
        ['#000000', '#000000'],
        ['#ffffff', '#ffffff'],
        ['#ff0000', '#00ff00'],
        ['#123456', '#654321'],
      ];
      for (const [a, b] of pairs) {
        expect(wcagContrastRatio(a, b)).toBeGreaterThanOrEqual(1);
      }
    });

    it('agrees with hexToLuminance for known values', () => {
      // Manual check: white luminance = 1.0, black luminance = 0.0
      // Ratio = (1.0 + 0.05) / (0.0 + 0.05) = 21
      const wLum = hexToLuminance('#ffffff');
      const bLum = hexToLuminance('#000000');
      const expected = (wLum + 0.05) / (bLum + 0.05);
      expect(wcagContrastRatio('#ffffff', '#000000')).toBeCloseTo(expected, 5);
    });
  });

  describe('PRESET_HUES', () => {
    it('has 12 entries', () => {
      expect(PRESET_HUES).toHaveLength(12);
    });

    it('each entry has a name and a hue between 0 and 360', () => {
      for (const preset of PRESET_HUES) {
        expect(typeof preset.name).toBe('string');
        expect(preset.name.length).toBeGreaterThan(0);
        expect(preset.hue).toBeGreaterThanOrEqual(0);
        expect(preset.hue).toBeLessThanOrEqual(360);
      }
    });

    it('has unique hue values', () => {
      const hues = PRESET_HUES.map((p) => p.hue);
      expect(new Set(hues).size).toBe(hues.length);
    });
  });

  describe('LEGACY_COLOR_TO_HUE', () => {
    it('maps all 23 legacy Radix color names', () => {
      const expectedNames = [
        'tomato',
        'red',
        'ruby',
        'crimson',
        'pink',
        'plum',
        'purple',
        'violet',
        'iris',
        'indigo',
        'blue',
        'sky',
        'cyan',
        'mint',
        'teal',
        'jade',
        'green',
        'grass',
        'lime',
        'yellow',
        'amber',
        'orange',
        'brown',
      ];
      for (const name of expectedNames) {
        expect(LEGACY_COLOR_TO_HUE).toHaveProperty(name);
        expect(typeof LEGACY_COLOR_TO_HUE[name]).toBe('number');
      }
      expect(Object.keys(LEGACY_COLOR_TO_HUE)).toHaveLength(23);
    });

    it('all hue values are between 0 and 360', () => {
      for (const hue of Object.values(LEGACY_COLOR_TO_HUE)) {
        expect(hue).toBeGreaterThanOrEqual(0);
        expect(hue).toBeLessThanOrEqual(360);
      }
    });
  });

  describe('SEMANTIC_HUES', () => {
    it('has error, warning, info, and yellow keys', () => {
      expect(SEMANTIC_HUES).toHaveProperty('error');
      expect(SEMANTIC_HUES).toHaveProperty('warning');
      expect(SEMANTIC_HUES).toHaveProperty('info');
      expect(SEMANTIC_HUES).toHaveProperty('yellow');
    });

    it('all values are valid hue numbers', () => {
      for (const hue of Object.values(SEMANTIC_HUES)) {
        expect(typeof hue).toBe('number');
        expect(hue).toBeGreaterThanOrEqual(0);
        expect(hue).toBeLessThanOrEqual(360);
      }
    });

    it('error is red-ish, info is blue-ish', () => {
      expect(SEMANTIC_HUES.error).toBeLessThan(50); // Red region
      expect(SEMANTIC_HUES.info).toBeGreaterThan(200); // Blue region
      expect(SEMANTIC_HUES.info).toBeLessThan(270);
    });
  });

  describe('srgbToLinear', () => {
    it('converts 0 to 0', () => {
      expect(srgbToLinear(0)).toBe(0);
    });

    it('converts 1 to 1', () => {
      expect(srgbToLinear(1)).toBeCloseTo(1, 5);
    });

    it('converts mid-values correctly', () => {
      // 0.5 sRGB should be ~0.214 linear
      expect(srgbToLinear(0.5)).toBeCloseTo(0.214, 2);
    });
  });

  describe('linearSrgbToOklab', () => {
    it('converts black to L≈0', () => {
      const [L] = linearSrgbToOklab(0, 0, 0);
      expect(L).toBeCloseTo(0, 3);
    });

    it('converts white to L≈1 with near-zero a,b', () => {
      const [L, a, b] = linearSrgbToOklab(1, 1, 1);
      expect(L).toBeCloseTo(1, 2);
      expect(Math.abs(a)).toBeLessThan(0.01);
      expect(Math.abs(b)).toBeLessThan(0.01);
    });
  });

  describe('oklabToOklch', () => {
    it('converts zero a,b to zero chroma', () => {
      const [L, c] = oklabToOklch(0.5, 0, 0);
      expect(L).toBeCloseTo(0.5, 5);
      expect(c).toBeCloseTo(0, 5);
    });

    it('computes chroma as sqrt(a² + b²)', () => {
      const [, c] = oklabToOklch(0.5, 0.1, 0.1);
      expect(c).toBeCloseTo(Math.sqrt(0.02), 5);
    });

    it('computes hue in degrees', () => {
      // a=0.1, b=0 → hue should be 0°
      const [, , h1] = oklabToOklch(0.5, 0.1, 0);
      expect(h1).toBeCloseTo(0, 1);
      // a=0, b=0.1 → hue should be 90°
      const [, , h2] = oklabToOklch(0.5, 0, 0.1);
      expect(h2).toBeCloseTo(90, 1);
    });

    it('wraps negative hue to positive', () => {
      // a=-0.1, b=0 → atan2(0, -0.1) = π → 180°
      const [, , h] = oklabToOklch(0.5, -0.1, 0);
      expect(h).toBeCloseTo(180, 1);
    });
  });

  describe('hexToOklch', () => {
    it('converts black (#000000) to L≈0', () => {
      const { l } = hexToOklch('#000000');
      expect(l).toBeCloseTo(0, 2);
    });

    it('converts white (#ffffff) to L≈1 with near-zero chroma', () => {
      const { l, c } = hexToOklch('#ffffff');
      expect(l).toBeCloseTo(1, 2);
      expect(c).toBeLessThan(0.01);
    });

    it('handles shorthand hex (#f00)', () => {
      const { l, c, h } = hexToOklch('#f00');
      expect(l).toBeGreaterThan(0.4);
      expect(c).toBeGreaterThan(0.15);
      // Red should be near hue 29° in OKLCH
      expect(h).toBeGreaterThan(15);
      expect(h).toBeLessThan(35);
    });

    it('handles hex without # prefix', () => {
      const withHash = hexToOklch('#ff5733');
      const without = hexToOklch('ff5733');
      expect(withHash.l).toBeCloseTo(without.l, 5);
      expect(withHash.c).toBeCloseTo(without.c, 5);
      expect(withHash.h).toBeCloseTo(without.h, 5);
    });

    it('mid-gray has near-zero chroma', () => {
      const { c } = hexToOklch('#808080');
      expect(c).toBeLessThan(0.005);
    });
  });

  describe('parseColorInput', () => {
    it('returns null for empty string', () => {
      expect(parseColorInput('')).toBeNull();
    });

    it('returns null for invalid input', () => {
      expect(parseColorInput('not a color')).toBeNull();
      expect(parseColorInput('rgb()')).toBeNull();
      expect(parseColorInput('#xyz')).toBeNull();
    });

    // Hex formats
    it('parses 6-digit hex with #', () => {
      const result = parseColorInput('#ff5733');
      expect(result).not.toBeNull();
      expect(result!.hue).toBeGreaterThanOrEqual(0);
      expect(result!.hue).toBeLessThanOrEqual(360);
      expect(result!.lightness).toBeGreaterThanOrEqual(0);
      expect(result!.lightness).toBeLessThanOrEqual(100);
      expect(result!.chroma).toBeGreaterThanOrEqual(0);
      expect(result!.chroma).toBeLessThanOrEqual(40);
    });

    it('parses 3-digit hex', () => {
      const result = parseColorInput('#f00');
      expect(result).not.toBeNull();
      expect(result!.hue).toBeGreaterThan(15);
      expect(result!.hue).toBeLessThan(35);
    });

    it('parses hex without #', () => {
      const result = parseColorInput('ff5733');
      expect(result).not.toBeNull();
    });

    it('is case insensitive for hex', () => {
      const lower = parseColorInput('#ff5733');
      const upper = parseColorInput('#FF5733');
      expect(lower).toEqual(upper);
    });

    // RGB format
    it('parses rgb() with commas', () => {
      const result = parseColorInput('rgb(255, 87, 51)');
      expect(result).not.toBeNull();
    });

    it('parses rgb() with spaces', () => {
      const result = parseColorInput('rgb(255 87 51)');
      expect(result).not.toBeNull();
    });

    it('rgb(0, 0, 0) produces near-zero lightness', () => {
      const result = parseColorInput('rgb(0, 0, 0)');
      expect(result).not.toBeNull();
      expect(result!.lightness).toBe(0);
    });

    it('rgb(255, 255, 255) produces near-100 lightness', () => {
      const result = parseColorInput('rgb(255, 255, 255)');
      expect(result).not.toBeNull();
      expect(result!.lightness).toBe(100);
    });

    // OKLCH format
    it('parses oklch() with float lightness', () => {
      const result = parseColorInput('oklch(0.59 0.19 145)');
      expect(result).not.toBeNull();
      expect(result!.lightness).toBe(59);
      expect(result!.chroma).toBe(19);
      expect(result!.hue).toBe(145);
    });

    it('parses oklch() with percentage lightness', () => {
      const result = parseColorInput('oklch(59% 0.19 145)');
      expect(result).not.toBeNull();
      expect(result!.lightness).toBe(59);
    });

    // hsl() format
    it('parses hsl() with commas', () => {
      const result = parseColorInput('hsl(11, 100%, 60%)');
      expect(result).not.toBeNull();
      expect(result!.hue).toBeGreaterThanOrEqual(0);
    });

    it('parses hsl() with spaces', () => {
      const result = parseColorInput('hsl(11 100% 60%)');
      expect(result).not.toBeNull();
    });

    it('hsl(0, 0%, 0%) produces black', () => {
      const result = parseColorInput('hsl(0, 0%, 0%)');
      expect(result).not.toBeNull();
      expect(result!.lightness).toBe(0);
    });

    it('hsl(0, 0%, 100%) produces white', () => {
      const result = parseColorInput('hsl(0, 0%, 100%)');
      expect(result).not.toBeNull();
      expect(result!.lightness).toBe(100);
    });

    // Chroma clamping
    it('clamps chroma to max 40', () => {
      // Highly saturated color that would exceed C=0.40
      const result = parseColorInput('oklch(0.7 0.5 150)');
      expect(result).not.toBeNull();
      expect(result!.chroma).toBeLessThanOrEqual(40);
    });

    // Edge cases: whitespace and case
    it('handles leading/trailing whitespace', () => {
      const result = parseColorInput('  #ff5733  ');
      expect(result).not.toBeNull();
      expect(result!.hue).toBeGreaterThan(0);
    });

    it('handles mixed case hex', () => {
      const lower = parseColorInput('#aaBBcc');
      const upper = parseColorInput('#AABBCC');
      expect(lower).not.toBeNull();
      expect(upper).not.toBeNull();
      expect(lower).toEqual(upper);
    });

    it('handles mixed case format keywords', () => {
      // parseColorInput lowercases input, so uppercase keywords work
      const result = parseColorInput('RGB(255, 87, 51)');
      expect(result).not.toBeNull();
      const lower = parseColorInput('rgb(255, 87, 51)');
      expect(result).toEqual(lower);
    });
  });

  describe('generateHarmonyPalette', () => {
    it('tetradic: returns 4 colors with correct offsets', () => {
      const palette = generateHarmonyPalette(
        140,
        'light',
        DEFAULT_LIGHTNESS,
        DEFAULT_CHROMA,
        'tetradic'
      );
      expect(palette.colors).toHaveLength(4);
      expect(palette.hues).toHaveLength(4);
      expect(palette.harmony).toBe('tetradic');
      expect(palette.hues).toEqual([230, 320, 50, 185]);
    });

    it('triadic: returns 2 colors at 120° intervals', () => {
      const palette = generateHarmonyPalette(
        60,
        'light',
        DEFAULT_LIGHTNESS,
        DEFAULT_CHROMA,
        'triadic'
      );
      expect(palette.colors).toHaveLength(2);
      expect(palette.hues).toEqual([180, 300]);
    });

    it('split-complementary: returns 3 colors', () => {
      const palette = generateHarmonyPalette(
        0,
        'light',
        DEFAULT_LIGHTNESS,
        DEFAULT_CHROMA,
        'split-complementary'
      );
      expect(palette.colors).toHaveLength(3);
      expect(palette.hues).toEqual([150, 180, 210]);
    });

    it('complementary: returns 1 color at 180°', () => {
      const palette = generateHarmonyPalette(
        90,
        'light',
        DEFAULT_LIGHTNESS,
        DEFAULT_CHROMA,
        'complementary'
      );
      expect(palette.colors).toHaveLength(1);
      expect(palette.hues).toEqual([270]);
    });

    it('hues wrap around 360°', () => {
      const palette = generateHarmonyPalette(
        350,
        'light',
        DEFAULT_LIGHTNESS,
        DEFAULT_CHROMA,
        'triadic'
      );
      expect(palette.hues[0]).toBe(110); // (350 + 120) % 360
      expect(palette.hues[1]).toBe(230); // (350 + 240) % 360
    });

    it('all presets produce valid hex colors', () => {
      for (const harmony of Object.keys(HARMONY_PRESETS) as Array<keyof typeof HARMONY_PRESETS>) {
        const palette = generateHarmonyPalette(
          140,
          'light',
          DEFAULT_LIGHTNESS,
          DEFAULT_CHROMA,
          harmony
        );
        for (const color of palette.colors) {
          expect(isValidHex(color.step3)).toBe(true);
          expect(isValidHex(color.step6)).toBe(true);
          expect(isValidHex(color.step9)).toBe(true);
          expect(isValidHex(color.step10)).toBe(true);
          expect(isValidHex(color.step11)).toBe(true);
        }
      }
    });

    it('defaults to tetradic when harmony omitted', () => {
      const withDefault = generateHarmonyPalette(140, 'light');
      const withExplicit = generateHarmonyPalette(
        140,
        'light',
        DEFAULT_LIGHTNESS,
        DEFAULT_CHROMA,
        'tetradic'
      );
      expect(withDefault.hues).toEqual(withExplicit.hues);
      expect(withDefault.colors).toEqual(withExplicit.colors);
    });

    it('backward compat: generateTetradicPalette matches generateHarmonyPalette tetradic', () => {
      const tetradic = generateTetradicPalette(140, 'light');
      const harmony = generateHarmonyPalette(
        140,
        'light',
        DEFAULT_LIGHTNESS,
        DEFAULT_CHROMA,
        'tetradic'
      );
      expect(tetradic.hues).toEqual(harmony.hues);
      expect(tetradic.colors).toEqual(harmony.colors);
    });

    it('each preset has the expected number of rotations', () => {
      expect(HARMONY_PRESETS.tetradic).toHaveLength(4);
      expect(HARMONY_PRESETS.triadic).toHaveLength(2);
      expect(HARMONY_PRESETS['split-complementary']).toHaveLength(3);
      expect(HARMONY_PRESETS.complementary).toHaveLength(1);
    });
  });

  describe('shiftHueToward', () => {
    it('no shift when hues are identical', () => {
      expect(shiftHueToward(25, 25)).toBe(25);
    });

    it('shifts toward target by maxShift when far apart', () => {
      // 25 → 235 is 210° clockwise, so the shorter arc is -150°; the shift clamps to -15.
      expect(shiftHueToward(25, 235)).toBe(10);
    });

    it('shifts full distance when within maxShift', () => {
      // 25 toward 30 (5° apart, within 15° max)
      expect(shiftHueToward(25, 30)).toBe(30);
    });

    it('wraps around 360° correctly (350° toward 10°)', () => {
      // 350 → 10: shortest arc is +20° (clockwise through 360)
      // delta = 10 - 350 = -340. Since < -180, delta += 360 → 20.
      // shift = min(20, 15) = 15. Result = (350 + 15) % 360 = 5.
      expect(shiftHueToward(350, 10)).toBe(5);
    });

    it('wraps around 360° correctly (10° toward 350°)', () => {
      // 10 → 350: shortest arc is -20° (counter-clockwise)
      // delta = 350 - 10 = 340. Since > 180, delta -= 360 → -20.
      // shift = -15 (clamped). Result = (10 - 15 + 360) % 360 = 355.
      expect(shiftHueToward(10, 350)).toBe(355);
    });

    it('opposite hues shift by exactly maxShift', () => {
      // 0 toward 180: delta = 180, exactly at boundary
      // delta = 180, not > 180 so stays 180. shift = 15. Result = 15.
      expect(shiftHueToward(0, 180)).toBe(15);
    });

    it('custom maxShift is respected', () => {
      expect(shiftHueToward(0, 90, 5)).toBe(5);
      expect(shiftHueToward(0, 90, 100)).toBe(90); // Full shift
    });

    it('result is always in [0, 360)', () => {
      for (let h = 0; h < 360; h += 30) {
        for (let t = 0; t < 360; t += 30) {
          const result = shiftHueToward(h, t);
          expect(result).toBeGreaterThanOrEqual(0);
          expect(result).toBeLessThan(360);
        }
      }
    });
  });

  describe('getSemanticHues', () => {
    it('returns all semantic keys', () => {
      const shifted = getSemanticHues(140);
      expect(shifted).toHaveProperty('error');
      expect(shifted).toHaveProperty('warning');
      expect(shifted).toHaveProperty('info');
      expect(shifted).toHaveProperty('yellow');
    });

    it('shifted hues are within 15° of originals', () => {
      for (let accent = 0; accent < 360; accent += 30) {
        const shifted = getSemanticHues(accent);
        for (const [name, originalHue] of Object.entries(SEMANTIC_HUES)) {
          const shiftedHue = shifted[name];
          let diff = Math.abs(shiftedHue - originalHue);
          if (diff > 180) diff = 360 - diff;
          expect(diff).toBeLessThanOrEqual(15);
        }
      }
    });

    it('no shift when accent matches semantic hue', () => {
      const shifted = getSemanticHues(SEMANTIC_HUES.error);
      expect(shifted.error).toBe(SEMANTIC_HUES.error);
    });

    it('error stays in red range (hue 10-40) for all accent hues', () => {
      for (let accent = 0; accent < 360; accent += 15) {
        const shifted = getSemanticHues(accent);
        expect(shifted.error).toBeGreaterThanOrEqual(10);
        expect(shifted.error).toBeLessThanOrEqual(40);
      }
    });

    it('info stays in blue range (hue 220-250) for all accent hues', () => {
      for (let accent = 0; accent < 360; accent += 15) {
        const shifted = getSemanticHues(accent);
        expect(shifted.info).toBeGreaterThanOrEqual(220);
        expect(shifted.info).toBeLessThanOrEqual(250);
      }
    });
  });

  describe('clamp', () => {
    it('clamps value below min', () => {
      expect(clamp(10, 45, 70)).toBe(45);
    });

    it('clamps value above max', () => {
      expect(clamp(80, 45, 70)).toBe(70);
    });

    it('passes through value within range', () => {
      expect(clamp(55, 45, 70)).toBe(55);
    });
  });

  describe('semantic range constants', () => {
    it('SEMANTIC_LIGHTNESS_RANGE is [45, 70]', () => {
      expect(SEMANTIC_LIGHTNESS_RANGE).toEqual([45, 70]);
    });

    it('SEMANTIC_CHROMA_RANGE is [10, 25]', () => {
      expect(SEMANTIC_CHROMA_RANGE).toEqual([10, 25]);
    });
  });

  describe('semantic clamping integration', () => {
    it('clamps low lightness to semantic range minimum', () => {
      expect(clamp(30, SEMANTIC_LIGHTNESS_RANGE[0], SEMANTIC_LIGHTNESS_RANGE[1])).toBe(45);
    });

    it('clamps high lightness to semantic range maximum', () => {
      expect(clamp(95, SEMANTIC_LIGHTNESS_RANGE[0], SEMANTIC_LIGHTNESS_RANGE[1])).toBe(70);
    });

    it('clamps low chroma to semantic range minimum', () => {
      expect(clamp(5, SEMANTIC_CHROMA_RANGE[0], SEMANTIC_CHROMA_RANGE[1])).toBe(10);
    });

    it('clamps high chroma to semantic range maximum', () => {
      expect(clamp(35, SEMANTIC_CHROMA_RANGE[0], SEMANTIC_CHROMA_RANGE[1])).toBe(25);
    });

    it('passes through values within semantic ranges', () => {
      expect(clamp(55, SEMANTIC_LIGHTNESS_RANGE[0], SEMANTIC_LIGHTNESS_RANGE[1])).toBe(55);
      expect(clamp(18, SEMANTIC_CHROMA_RANGE[0], SEMANTIC_CHROMA_RANGE[1])).toBe(18);
    });
  });

  describe('gamut mapping convergence', () => {
    it('handles maximum chroma that requires gamut mapping', () => {
      // Very high chroma that is definitely out of sRGB gamut
      const hex = oklchToHex(0.7, 0.4, 150);
      expect(isValidHex(hex)).toBe(true);
      // Should produce a valid in-gamut color (not black/white)
      const rgb = hexToRgb(hex);
      expect(rgb.r + rgb.g + rgb.b).toBeGreaterThan(0);
      expect(rgb.r + rgb.g + rgb.b).toBeLessThan(765);
    });

    it('handles zero chroma (achromatic)', () => {
      const hex = oklchToHex(0.5, 0, 0);
      expect(isValidHex(hex)).toBe(true);
      // Zero chroma should be near-gray (all channels similar)
      const rgb = hexToRgb(hex);
      expect(Math.abs(rgb.r - rgb.g)).toBeLessThan(3);
      expect(Math.abs(rgb.g - rgb.b)).toBeLessThan(3);
    });

    it('handles extreme lightness values', () => {
      // Near black
      const dark = oklchToHex(0.01, 0.1, 200);
      expect(isValidHex(dark)).toBe(true);
      const darkRgb = hexToRgb(dark);
      expect(darkRgb.r + darkRgb.g + darkRgb.b).toBeLessThan(50);

      // Near white
      const light = oklchToHex(0.99, 0.01, 200);
      expect(isValidHex(light)).toBe(true);
      const lightRgb = hexToRgb(light);
      expect(lightRgb.r + lightRgb.g + lightRgb.b).toBeGreaterThan(700);
    });
  });

  describe('parseColorInput edge cases', () => {
    it('handles near-black hex', () => {
      const result = parseColorInput('#010101');
      expect(result).not.toBeNull();
      expect(result!.lightness).toBeLessThan(10);
    });

    it('handles near-white hex', () => {
      const result = parseColorInput('#fefefe');
      expect(result).not.toBeNull();
      expect(result!.lightness).toBeGreaterThan(95);
    });

    it('handles oklch with very high chroma (clamped to 40)', () => {
      const result = parseColorInput('oklch(0.7 0.5 150)');
      expect(result).not.toBeNull();
      expect(result!.chroma).toBe(40); // clamped from 50
    });

    it('handles oklch with zero chroma', () => {
      const result = parseColorInput('oklch(0.5 0 0)');
      expect(result).not.toBeNull();
      expect(result!.chroma).toBe(0);
    });

    it('handles hsl pure red', () => {
      const result = parseColorInput('hsl(0, 100%, 50%)');
      expect(result).not.toBeNull();
      expect(result!.hue).toBeGreaterThan(20);
      expect(result!.hue).toBeLessThan(35);
    });
  });
});
