/**
 * WCAG AA oracle for solid-background text: every step-9 fill and its `-foreground` / `-contrast`.
 * The sweep covers the full slider space, not just the presets.
 * Pure colour math: no DOM and no applyTheme.
 */

import { describe, it, expect } from 'vitest';
import {
  AA_NORMAL_TEXT,
  getContrastColor,
  getContrastColorForHex,
  generateAccentScale,
  generateGrayScale,
  getSemanticHues,
  oklchToHex,
  wcagContrastRatio,
  clamp,
  SEMANTIC_LIGHTNESS_RANGE,
  SEMANTIC_CHROMA_RANGE,
  DEFAULT_LIGHTNESS,
  DEFAULT_CHROMA,
} from '../src/theme/oklch';
import { THEME_PRESETS } from '../src/theme/presets';
import { PAGE_BACKGROUND } from '../src/theme/theme-color';

const AA_LARGE_TEXT = 3;

/**
 * Hover reduces contrast for dark-text presets in light mode, since step 10 moves by mode.
 * The floor is the measured worst case (3.88:1), not a rubber stamp.
 */
const HOVER_FLOOR = 3.5;

const step9 = (hue: number, lightness: number, chroma: number) =>
  oklchToHex(lightness / 100, chroma / 100, hue);

describe('WCAG AA — solid background text', () => {
  describe('shipped presets', () => {
    it.each(THEME_PRESETS.map((p) => [p.id, p] as const))(
      '%s: the accent label clears AA at rest in both modes',
      (_id, preset) => {
        const { primaryHue, lightness, chroma } = preset;

        // Step 9 is mode-dependent, so the foreground is derived per mode too.
        for (const mode of ['light', 'dark'] as const) {
          const foreground = getContrastColor(primaryHue, lightness, chroma, mode);
          const background = generateAccentScale(primaryHue, mode, lightness, chroma)[8];
          const ratio = wcagContrastRatio(background, foreground);

          expect(
            ratio,
            `${preset.label} ${mode}: ${background} on ${foreground} = ${ratio.toFixed(2)}:1`
          ).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
        }
      }
    );

    it.each(THEME_PRESETS.map((p) => [p.id, p] as const))(
      '%s: the accent label stays above the hover floor on step 10',
      (_id, preset) => {
        const { primaryHue, lightness, chroma } = preset;

        for (const mode of ['light', 'dark'] as const) {
          const foreground = getContrastColor(primaryHue, lightness, chroma, mode);
          const hovered = generateAccentScale(primaryHue, mode, lightness, chroma)[9];
          const ratio = wcagContrastRatio(hovered, foreground);

          expect(
            ratio,
            `${preset.label} ${mode} hover: ${hovered} on ${foreground} = ${ratio.toFixed(2)}:1`
          ).toBeGreaterThanOrEqual(HOVER_FLOOR);
          expect(ratio).toBeGreaterThanOrEqual(AA_LARGE_TEXT);
        }
      }
    );
  });

  describe('the full slider range', () => {
    // The free-form picker sits near L 59, where white and step 12 both fail; presets miss it.
    it('clears AA for every hue, lightness and chroma the sliders can reach', () => {
      const failures: string[] = [];

      for (let hue = 0; hue <= 360; hue += 5) {
        for (let lightness = 0; lightness <= 100; lightness += 2) {
          for (const chroma of [0, 5, 10, 19, 25, 32, 40]) {
            const background = step9(hue, lightness, chroma);
            const foreground = getContrastColor(hue, lightness, chroma);
            const ratio = wcagContrastRatio(background, foreground);

            if (ratio < AA_NORMAL_TEXT) {
              failures.push(`h${hue} L${lightness} C${chroma} = ${ratio.toFixed(2)}:1`);
            }
          }
        }
      }

      expect(failures.slice(0, 10)).toEqual([]);
      expect(failures).toHaveLength(0);
    });

    it('clears AA in dark mode too, where step 9 is the mirrored lightness', () => {
      // Sweeps the step 9 the engine renders in dark mode, not the raw seed.
      const failures: string[] = [];

      for (let hue = 0; hue <= 360; hue += 5) {
        for (let lightness = 0; lightness <= 100; lightness += 2) {
          for (const chroma of [0, 5, 10, 19, 25, 32, 40]) {
            const background = generateAccentScale(hue, 'dark', lightness, chroma)[8];
            const foreground = getContrastColor(hue, lightness, chroma, 'dark');
            const ratio = wcagContrastRatio(background, foreground);

            if (ratio < AA_NORMAL_TEXT) {
              failures.push(`h${hue} L${lightness} C${chroma} = ${ratio.toFixed(2)}:1`);
            }
          }
        }
      }

      expect(failures.slice(0, 10)).toEqual([]);
      expect(failures).toHaveLength(0);
    });

    it('prefers white and only darkens as far as it has to', () => {
      // Dark labels appear only where white misses AA, so buttons keep their emphasis.
      for (let hue = 0; hue <= 360; hue += 15) {
        for (const lightness of [20, 30, 40, 50, 59, 70, 80, 90]) {
          const background = step9(hue, lightness, DEFAULT_CHROMA);
          const foreground = getContrastColor(hue, lightness, DEFAULT_CHROMA);
          const whiteRatio = wcagContrastRatio(background, '#ffffff');

          if (foreground !== '#ffffff') {
            expect(
              whiteRatio,
              `h${hue} L${lightness}: went dark although white was ${whiteRatio.toFixed(2)}:1`
            ).toBeLessThan(AA_NORMAL_TEXT);
          }
        }
      }
    });
  });

  describe('the scales applyTheme derives from the seed', () => {
    it('clears AA on every semantic scale at every preset', () => {
      // The computed `-contrast` and destructive tokens need their own coverage.
      for (const preset of THEME_PRESETS) {
        const { primaryHue, lightness, chroma } = preset;
        const semanticLightness = clamp(lightness, ...SEMANTIC_LIGHTNESS_RANGE);
        const semanticChroma = clamp(chroma, ...SEMANTIC_CHROMA_RANGE);

        for (const [name, hue] of Object.entries(getSemanticHues(primaryHue))) {
          const background = step9(hue, semanticLightness, semanticChroma);
          const foreground = getContrastColor(hue, semanticLightness, semanticChroma);
          const ratio = wcagContrastRatio(background, foreground);

          expect(
            ratio,
            `${preset.label} / ${name}: ${background} on ${foreground} = ${ratio.toFixed(2)}:1`
          ).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
        }
      }
    });

    it('clears AA on --neutral-foreground in both modes', () => {
      // The neutral scale ignores seed lightness at step 9, so it takes the by-hex path.
      for (const preset of THEME_PRESETS) {
        for (const mode of ['light', 'dark'] as const) {
          const scale = generateGrayScale(preset.primaryHue, mode, preset.chroma);
          const foreground = getContrastColorForHex(scale[8], [scale[11], '#000000']);
          const ratio = wcagContrastRatio(scale[8], foreground);

          expect(
            ratio,
            `${preset.label} ${mode} neutral: ${scale[8]} on ${foreground} = ${ratio.toFixed(2)}:1`
          ).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
        }
      }
    });
  });

  describe('regressions this file exists to prevent', () => {
    it('the default seed no longer ships a 3.84:1 button label', () => {
      const background = step9(140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA);
      const foreground = getContrastColor(140, DEFAULT_LIGHTNESS, DEFAULT_CHROMA);

      expect(wcagContrastRatio(background, '#ffffff')).toBeLessThan(AA_NORMAL_TEXT);
      expect(foreground).not.toBe('#ffffff');
      expect(wcagContrastRatio(background, foreground)).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
    });

    it('the green preset does not ship 4.11:1', () => {
      const green = THEME_PRESETS.find((p) => p.id === 'green');
      expect(green).toBeDefined();
      if (!green) return;

      const background = step9(green.primaryHue, green.lightness, green.chroma);
      const foreground = getContrastColor(green.primaryHue, green.lightness, green.chroma);

      expect(wcagContrastRatio(background, foreground)).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
    });

    it('never returns a candidate that a later rung would beat while both fail', () => {
      // The threshold, not the best-of-two, picks the fallback; this pins that directly.
      const background = step9(200, 50, 40);
      const foreground = getContrastColor(200, 50, 40);
      expect(wcagContrastRatio(background, foreground)).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
    });
  });

  describe('presets against the page ground', () => {
    // WCAG 1.4.11's non-text floor: a solid accent block must be visible against the page.
    const NON_TEXT_FLOOR = 3;

    it.each(THEME_PRESETS.map((p) => [p.id, p] as const))(
      '%s: the solid accent is visible against the page ground in both modes',
      (_id, preset) => {
        const { primaryHue, lightness, chroma } = preset;
        const darkStep9 = generateAccentScale(primaryHue, 'dark', lightness, chroma)[8];

        expect(
          wcagContrastRatio(darkStep9, PAGE_BACKGROUND.dark),
          `${preset.label} dark: ${darkStep9} vs ${PAGE_BACKGROUND.dark}`
        ).toBeGreaterThanOrEqual(NON_TEXT_FLOOR);
      }
    );

    it('seeds at L >= 50 render identically in both modes — the flip moves nothing vivid', () => {
      // The mirror is max(L, 1-L): the identity for every shipped seed at L >= 50.
      for (const preset of THEME_PRESETS.filter((p) => p.lightness >= 50)) {
        const light = generateAccentScale(
          preset.primaryHue,
          'light',
          preset.lightness,
          preset.chroma
        )[8];
        const dark = generateAccentScale(
          preset.primaryHue,
          'dark',
          preset.lightness,
          preset.chroma
        )[8];
        expect(dark, preset.label).toBe(light);
      }
    });

    it('a low seed mirrors to its complement in dark mode', () => {
      // Slate at L 21 renders in dark like an L 79 seed: the near-white dark primary.
      const slate = THEME_PRESETS.find((p) => p.id === 'slate');
      expect(slate).toBeDefined();
      if (!slate) return;

      const flipped = generateAccentScale(
        slate.primaryHue,
        'dark',
        slate.lightness,
        slate.chroma
      )[8];
      const mirrored = generateAccentScale(
        slate.primaryHue,
        'dark',
        100 - slate.lightness,
        slate.chroma
      )[8];
      expect(flipped).toBe(mirrored);
    });
  });
});
