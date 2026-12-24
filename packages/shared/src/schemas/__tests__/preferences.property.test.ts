import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  themePreferencesSchema,
  userPreferencesSchema,
  DEFAULT_PREFERENCES,
  primaryHueSchema,
  themeModeSchema,
  colorHarmonySchema,
} from '../preferences.js';

describe('Preferences Schemas — Property-Based Tests', () => {
  describe('themePreferencesSchema — legacy migration', () => {
    it('migrates vibrant (number) to lightness within [59, 95]', async () => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 100 }),
          fc.constantFrom('light', 'dark', 'system'),
          fc.integer({ min: 0, max: 360 }),
          (vibrant, mode, primaryHue) => {
            const result = themePreferencesSchema.parse({
              mode,
              primaryHue,
              vibrant,
            });
            expect(result.lightness).toBeGreaterThanOrEqual(59);
            expect(result.lightness).toBeLessThanOrEqual(95);
            expect(result).not.toHaveProperty('vibrant');
          }
        )
      );
    });

    it('migrates vibrant (boolean true) to lightness 60→lightness', () => {
      const result = themePreferencesSchema.parse({
        mode: 'light',
        primaryHue: 200,
        vibrant: true,
      });
      // vibrant=true → v=60 → lightness = 59 + (60/100)*36 = 59+21.6 ≈ 81
      expect(result.lightness).toBe(81);
      expect(result).not.toHaveProperty('vibrant');
    });

    it('migrates vibrant (boolean false) to lightness 59', () => {
      const result = themePreferencesSchema.parse({
        mode: 'light',
        primaryHue: 200,
        vibrant: false,
      });
      // vibrant=false → v=0 → lightness = 59 + 0 = 59
      expect(result.lightness).toBe(59);
    });

    it('preserves lightness when vibrant is absent', async () => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 100 }),
          fc.constantFrom('light', 'dark', 'system'),
          fc.integer({ min: 0, max: 360 }),
          (lightness, mode, primaryHue) => {
            const result = themePreferencesSchema.parse({
              mode,
              primaryHue,
              lightness,
            });
            expect(result.lightness).toBe(lightness);
          }
        )
      );
    });

    it('does not migrate when both vibrant and lightness are present', async () => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 100 }),
          fc.integer({ min: 0, max: 100 }),
          (lightness, vibrant) => {
            const result = themePreferencesSchema.parse({
              mode: 'light',
              primaryHue: 200,
              lightness,
              vibrant,
            });
            // lightness already present → vibrant is ignored by preprocess
            expect(result.lightness).toBe(lightness);
          }
        )
      );
    });
  });

  describe('themePreferencesSchema — boundary values', () => {
    const validThemeArb = fc.record({
      mode: fc.constantFrom('light', 'dark', 'system'),
      primaryHue: fc.integer({ min: 0, max: 360 }),
      lightness: fc.integer({ min: 0, max: 100 }),
      chroma: fc.integer({ min: 0, max: 40 }),
      harmony: fc.constantFrom('tetradic', 'triadic', 'split-complementary', 'complementary'),
    });

    it('accepts all values within valid ranges', async () => {
      await fc.assert(
        fc.property(validThemeArb, (theme) => {
          const result = themePreferencesSchema.parse(theme);
          expect(result.mode).toBe(theme.mode);
          expect(result.primaryHue).toBe(theme.primaryHue);
          expect(result.lightness).toBe(theme.lightness);
          expect(result.chroma).toBe(theme.chroma);
        })
      );
    });

    it('rejects primaryHue outside [0, 360]', async () => {
      await fc.assert(
        fc.property(
          fc.oneof(fc.integer({ min: 361, max: 10000 }), fc.integer({ min: -10000, max: -1 })),
          (hue) => {
            expect(() => primaryHueSchema.parse(hue)).toThrow();
          }
        )
      );
    });

    it('rejects lightness outside [0, 100]', () => {
      expect(() =>
        themePreferencesSchema.parse({ mode: 'light', primaryHue: 0, lightness: 101 })
      ).toThrow();
      expect(() =>
        themePreferencesSchema.parse({ mode: 'light', primaryHue: 0, lightness: -1 })
      ).toThrow();
    });

    it('rejects chroma outside [0, 40]', () => {
      expect(() =>
        themePreferencesSchema.parse({ mode: 'light', primaryHue: 0, chroma: 41 })
      ).toThrow();
      expect(() =>
        themePreferencesSchema.parse({ mode: 'light', primaryHue: 0, chroma: -1 })
      ).toThrow();
    });
  });

  describe('themePreferencesSchema — defaults', () => {
    it('applies chroma default of 19 when omitted', () => {
      const result = themePreferencesSchema.parse({
        mode: 'system',
        primaryHue: 140,
      });
      expect(result.chroma).toBe(19);
    });

    it('applies lightness default of 59 when omitted', () => {
      const result = themePreferencesSchema.parse({
        mode: 'system',
        primaryHue: 140,
      });
      expect(result.lightness).toBe(59);
    });

    it('applies harmony default of triadic when omitted', () => {
      const result = themePreferencesSchema.parse({
        mode: 'system',
        primaryHue: 140,
      });
      expect(result.harmony).toBe('triadic');
    });
  });

  describe('themeModeSchema', () => {
    it('accepts exactly the three valid modes', async () => {
      await fc.assert(
        fc.property(fc.constantFrom('light', 'dark', 'system'), (mode) => {
          expect(themeModeSchema.parse(mode)).toBe(mode);
        })
      );
    });

    it('rejects arbitrary strings', async () => {
      await fc.assert(
        fc.property(
          fc.string({ minLength: 1 }).filter((s) => !['light', 'dark', 'system'].includes(s)),
          (mode) => {
            expect(() => themeModeSchema.parse(mode)).toThrow();
          }
        )
      );
    });
  });

  describe('colorHarmonySchema', () => {
    const validHarmonies = ['tetradic', 'triadic', 'split-complementary', 'complementary'];

    it('accepts all valid harmonies', async () => {
      await fc.assert(
        fc.property(fc.constantFrom(...validHarmonies), (harmony) => {
          expect(colorHarmonySchema.parse(harmony)).toBe(harmony);
        })
      );
    });

    it('rejects invalid harmonies', async () => {
      await fc.assert(
        fc.property(
          fc.string({ minLength: 1 }).filter((s) => !validHarmonies.includes(s)),
          (harmony) => {
            expect(() => colorHarmonySchema.parse(harmony)).toThrow();
          }
        )
      );
    });
  });

  describe('userPreferencesSchema — round-trip', () => {
    it('round-trips DEFAULT_PREFERENCES without loss', () => {
      const result = userPreferencesSchema.parse(DEFAULT_PREFERENCES);
      expect(result).toEqual(DEFAULT_PREFERENCES);
    });

    it('round-trips arbitrary valid preferences', async () => {
      const prefsArb = fc.record({
        version: fc.constant(2 as const),
        theme: fc.record({
          mode: fc.constantFrom('light', 'dark', 'system'),
          primaryHue: fc.integer({ min: 0, max: 360 }),
          lightness: fc.integer({ min: 0, max: 100 }),
          chroma: fc.integer({ min: 0, max: 40 }),
          harmony: fc.constantFrom('tetradic', 'triadic', 'split-complementary', 'complementary'),
        }),
      });

      await fc.assert(
        fc.property(prefsArb, (prefs) => {
          const parsed = userPreferencesSchema.parse(prefs);
          expect(parsed.version).toBe(2);
          expect(parsed.theme.mode).toBe(prefs.theme.mode);
          expect(parsed.theme.primaryHue).toBe(prefs.theme.primaryHue);
          expect(parsed.theme.lightness).toBe(prefs.theme.lightness);
          expect(parsed.theme.chroma).toBe(prefs.theme.chroma);
        })
      );
    });
  });
});
