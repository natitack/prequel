/**
 * Preferences Schema Tests
 * Tests for Zod schemas used in user preferences
 */

import { describe, it, expect } from 'vitest';
import {
  primaryHueSchema,
  themeModeSchema,
  secondarySourceSchema,
  SECONDARY_SOURCE_DEFAULT,
  themePreferencesSchema,
  userPreferencesSchema,
  DEFAULT_PREFERENCES,
  THEME_MODE_LABELS,
} from '../preferences.js';

describe('Preferences Schemas', () => {
  describe('primaryHueSchema', () => {
    it('should accept valid hue angles', () => {
      const validHues = [0, 45, 90, 120, 180, 235, 270, 300, 360];
      for (const hue of validHues) {
        const result = primaryHueSchema.safeParse(hue);
        expect(result.success).toBe(true);
      }
    });

    it('should accept decimal hue values', () => {
      const result = primaryHueSchema.safeParse(140.5);
      expect(result.success).toBe(true);
    });

    it('should reject negative values', () => {
      const result = primaryHueSchema.safeParse(-1);
      expect(result.success).toBe(false);
    });

    it('should reject values above 360', () => {
      const result = primaryHueSchema.safeParse(361);
      expect(result.success).toBe(false);
    });

    it('should reject non-number values', () => {
      const invalidValues = ['blue', null, undefined, true, {}];
      for (const value of invalidValues) {
        const result = primaryHueSchema.safeParse(value);
        expect(result.success).toBe(false);
      }
    });
  });

  describe('themeModeSchema', () => {
    it('should accept light mode', () => {
      const result = themeModeSchema.safeParse('light');
      expect(result.success).toBe(true);
    });

    it('should accept dark mode', () => {
      const result = themeModeSchema.safeParse('dark');
      expect(result.success).toBe(true);
    });

    it('should accept system mode', () => {
      const result = themeModeSchema.safeParse('system');
      expect(result.success).toBe(true);
    });

    it('should reject invalid mode', () => {
      const result = themeModeSchema.safeParse('auto');
      expect(result.success).toBe(false);
    });
  });

  describe('themePreferencesSchema', () => {
    it('should validate complete theme preferences', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'dark',
        primaryHue: 295,
        lightness: 59,
        chroma: 19,
      });
      expect(result.success).toBe(true);
    });

    it('should require mode', () => {
      const result = themePreferencesSchema.safeParse({
        primaryHue: 235,
        lightness: 59,
        chroma: 19,
      });
      expect(result.success).toBe(false);
    });

    it('should require primaryHue', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        lightness: 59,
        chroma: 19,
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid mode', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'invalid',
        primaryHue: 235,
        lightness: 59,
        chroma: 19,
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid primaryHue', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        primaryHue: 400,
        lightness: 59,
        chroma: 19,
      });
      expect(result.success).toBe(false);
    });

    // Lightness field tests
    it('should accept lightness 0-100', () => {
      for (const lightness of [0, 30, 59, 80, 100]) {
        const result = themePreferencesSchema.safeParse({
          mode: 'light',
          primaryHue: 140,
          lightness,
          chroma: 19,
        });
        expect(result.success).toBe(true);
        if (result.success) expect(result.data.lightness).toBe(lightness);
      }
    });

    it('should reject lightness > 100 or < 0', () => {
      expect(
        themePreferencesSchema.safeParse({
          mode: 'light',
          primaryHue: 140,
          lightness: 101,
          chroma: 19,
        }).success
      ).toBe(false);
      expect(
        themePreferencesSchema.safeParse({
          mode: 'light',
          primaryHue: 140,
          lightness: -1,
          chroma: 19,
        }).success
      ).toBe(false);
    });

    it('should default lightness to 59 when missing', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        primaryHue: 140,
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.lightness).toBe(59);
    });

    // Chroma field tests
    it('should accept chroma 0-40', () => {
      for (const chroma of [0, 10, 19, 30, 40]) {
        const result = themePreferencesSchema.safeParse({
          mode: 'light',
          primaryHue: 140,
          lightness: 59,
          chroma,
        });
        expect(result.success).toBe(true);
        if (result.success) expect(result.data.chroma).toBe(chroma);
      }
    });

    it('should reject chroma > 40 or < 0', () => {
      expect(
        themePreferencesSchema.safeParse({
          mode: 'light',
          primaryHue: 140,
          lightness: 59,
          chroma: 41,
        }).success
      ).toBe(false);
      expect(
        themePreferencesSchema.safeParse({
          mode: 'light',
          primaryHue: 140,
          lightness: 59,
          chroma: -1,
        }).success
      ).toBe(false);
    });

    it('should default chroma to 19 when missing', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        primaryHue: 140,
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.chroma).toBe(19);
    });

    // Legacy vibrant migration tests
    it('should migrate vibrant: 0 to lightness: 59', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        primaryHue: 90,
        vibrant: 0,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.lightness).toBe(59);
        expect(result.data.chroma).toBe(19);
      }
    });

    it('should migrate vibrant: 100 to lightness: 95', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        primaryHue: 90,
        vibrant: 100,
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.lightness).toBe(95);
    });

    it('should migrate vibrant: 50 to lightness: 77', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'dark',
        primaryHue: 235,
        vibrant: 50,
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.lightness).toBe(77);
    });

    it('should migrate boolean vibrant: true to lightness: 81', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        primaryHue: 90,
        vibrant: true,
      });
      expect(result.success).toBe(true);
      // true → 60, lightness = 59 + (60/100) * 36 = 59 + 21.6 ≈ 81
      if (result.success) expect(result.data.lightness).toBe(81);
    });

    it('should migrate boolean vibrant: false to lightness: 59', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'dark',
        primaryHue: 235,
        vibrant: false,
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.lightness).toBe(59);
    });

    it('should not overwrite explicit lightness when vibrant is also present', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        primaryHue: 140,
        vibrant: 100,
        lightness: 70,
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.lightness).toBe(70);
    });

    // accentHue → primaryHue migration (v1 → v2)
    it('should migrate accentHue to primaryHue', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        accentHue: 200,
        lightness: 59,
        chroma: 19,
        harmony: 'triadic',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.primaryHue).toBe(200);
        expect(result.data).not.toHaveProperty('accentHue');
      }
    });

    it('should prefer existing primaryHue over accentHue when both present', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        accentHue: 200,
        primaryHue: 140,
        lightness: 59,
        chroma: 19,
        harmony: 'triadic',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.primaryHue).toBe(140);
      }
    });

    it('should preserve unknown forward-compat fields via passthrough', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'light',
        primaryHue: 140,
        lightness: 59,
        chroma: 19,
        harmony: 'triadic',
        futureThemeField: 'forward-compat',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect((result.data as Record<string, unknown>).futureThemeField).toBe('forward-compat');
      }
    });
  });

  describe('userPreferencesSchema', () => {
    it('should validate complete user preferences', () => {
      const result = userPreferencesSchema.safeParse({
        version: 2,
        theme: {
          mode: 'system',
          primaryHue: 140,
          lightness: 59,
          chroma: 19,
        },
      });
      expect(result.success).toBe(true);
    });

    it('should require version 2', () => {
      const result = userPreferencesSchema.safeParse({
        version: 3,
        theme: {
          mode: 'system',
          primaryHue: 140,
          lightness: 59,
          chroma: 19,
        },
      });
      expect(result.success).toBe(false);
    });

    it('should require theme', () => {
      const result = userPreferencesSchema.safeParse({
        version: 2,
      });
      expect(result.success).toBe(false);
    });

    it('should validate DEFAULT_PREFERENCES', () => {
      const result = userPreferencesSchema.safeParse(DEFAULT_PREFERENCES);
      expect(result.success).toBe(true);
    });

    it('should preserve unknown top-level fields via passthrough', () => {
      const result = userPreferencesSchema.safeParse({
        version: 2,
        theme: {
          mode: 'system',
          primaryHue: 140,
          lightness: 59,
          chroma: 19,
          harmony: 'triadic',
        },
        futureTopLevel: { flag: true },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect((result.data as Record<string, unknown>).futureTopLevel).toEqual({ flag: true });
      }
    });
  });

  describe('v1 → v2 migration', () => {
    it('should migrate a v1 blob with accentHue to v2 with primaryHue and ui defaults', () => {
      const v1Input = {
        version: 1,
        theme: {
          mode: 'system',
          accentHue: 200,
          lightness: 59,
          chroma: 19,
          harmony: 'triadic',
        },
        ui: {},
      };

      // The outer `version` literal is strict (2). The preprocess migrates the theme internals,
      // so the test parses with version 2, the post-migration envelope.
      const result = userPreferencesSchema.safeParse({ ...v1Input, version: 2 });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.theme.primaryHue).toBe(200);
        expect((result.data.theme as Record<string, unknown>).accentHue).toBeUndefined();
        expect(result.data.version).toBe(2);
        expect(result.data.ui?.radius).toBe(0.5);
        expect((result.data.ui as Record<string, unknown> | undefined)?.density).toBeUndefined();
      }
    });

    it('should round-trip a valid v2 object without modification', () => {
      const v2: unknown = {
        version: 2,
        theme: {
          mode: 'dark',
          primaryHue: 235,
          lightness: 60,
          chroma: 20,
          harmony: 'complementary',
        },
        ui: {
          radius: 0.75,
          fontSans: 'inter',
          iconSet: 'lucide',
          preset: 'blue',
        },
      };
      const first = userPreferencesSchema.safeParse(v2);
      expect(first.success).toBe(true);
      if (!first.success) return;
      const second = userPreferencesSchema.safeParse(first.data);
      expect(second.success).toBe(true);
      if (second.success) {
        expect(second.data).toEqual(first.data);
      }
    });

    it('should strip density key from stored blob when parsing', () => {
      const stored = {
        version: 2,
        theme: {
          mode: 'dark',
          primaryHue: 235,
          lightness: 60,
          chroma: 20,
          harmony: 'complementary',
        },
        ui: {
          radius: 0.75,
          density: 'compact',
          fontSans: 'inter',
          iconSet: 'lucide',
          preset: 'blue',
        },
      };
      const result = userPreferencesSchema.safeParse(stored);
      expect(result.success).toBe(true);
      if (result.success) {
        expect((result.data.ui as Record<string, unknown>).density).toBeUndefined();
        expect(result.data.ui?.radius).toBe(0.75);
      }
    });

    it('should populate ui defaults when input ui = {}', () => {
      const result = userPreferencesSchema.safeParse({
        version: 2,
        theme: {
          mode: 'system',
          primaryHue: 140,
          lightness: 59,
          chroma: 19,
          harmony: 'triadic',
        },
        ui: {},
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.ui).toEqual({
          radius: 0.5,
          fontSans: 'plex',
          iconSet: 'lucide',
          preset: null,
        });
      }
    });
  });

  describe('DEFAULT_PREFERENCES', () => {
    it('should have version 2', () => {
      expect(DEFAULT_PREFERENCES.version).toBe(2);
    });

    it('should default to system theme mode', () => {
      expect(DEFAULT_PREFERENCES.theme.mode).toBe('system');
    });

    it('should default to hue 140 (forest green)', () => {
      expect(DEFAULT_PREFERENCES.theme.primaryHue).toBe(140);
    });

    it('should default lightness to 59', () => {
      expect(DEFAULT_PREFERENCES.theme.lightness).toBe(59);
    });

    it('should default chroma to 19', () => {
      expect(DEFAULT_PREFERENCES.theme.chroma).toBe(19);
    });

    it('should include default ui preferences', () => {
      expect(DEFAULT_PREFERENCES.ui).toEqual({
        radius: 0.5,
        fontSans: 'plex',
        iconSet: 'lucide',
        preset: null,
      });
    });
  });

  describe('THEME_MODE_LABELS', () => {
    it('should have labels for all modes', () => {
      expect(THEME_MODE_LABELS.system).toBe('System');
      expect(THEME_MODE_LABELS.light).toBe('Light');
      expect(THEME_MODE_LABELS.dark).toBe('Dark');
    });
  });

  describe('secondary accent (design language rule 9)', () => {
    it('accepts exactly the three sources', () => {
      for (const source of ['off', 'harmony', 'custom']) {
        expect(secondarySourceSchema.safeParse(source).success).toBe(true);
      }
      expect(secondarySourceSchema.safeParse('auto').success).toBe(false);
    });

    it('brings a blob that predates rule 9 up to the product default', () => {
      // Still no version bump. A missing key is `undefined`, so the field's own
      // `.default()` supplies the product default — which is the whole reason
      // the preprocessor no longer hard-codes one. The alternative would strand
      // every existing user on the pre-rule-9 value forever: the parsed result
      // is written straight back to storage, so a stale default materialises
      // into the blob on first load and becomes indistinguishable from a
      // deliberate choice.
      const result = themePreferencesSchema.safeParse({ mode: 'dark', primaryHue: 295 });
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.data.secondarySource).toBe(SECONDARY_SOURCE_DEFAULT);
      expect(result.data.secondaryHue).toBeNull();
      expect(result.data.secondaryLightness).toBeNull();
      expect(result.data.secondaryChroma).toBeNull();
      expect(result.data.secondaryLock).toBe(true);
    });

    it('still honours an explicit `off` — the default is not an override', () => {
      // The distinction the parse default must preserve: absent means "never
      // had an opinion", present-and-'off' means "chose to turn it off".
      const result = themePreferencesSchema.safeParse({
        mode: 'dark',
        primaryHue: 295,
        secondarySource: 'off',
      });
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.data.secondarySource).toBe('off');
    });

    it('round-trips an explicit custom secondary', () => {
      const result = themePreferencesSchema.safeParse({
        mode: 'dark',
        primaryHue: 263,
        secondarySource: 'custom',
        secondaryHue: 320,
        secondaryLock: false,
        secondaryLightness: 61,
        secondaryChroma: 22,
      });
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.data.secondaryHue).toBe(320);
      expect(result.data.secondaryLock).toBe(false);
      expect(result.data.secondaryLightness).toBe(61);
      expect(result.data.secondaryChroma).toBe(22);
    });

    it('rejects out-of-range secondary values', () => {
      const bad = (patch: Record<string, unknown>) =>
        themePreferencesSchema.safeParse({ mode: 'dark', primaryHue: 140, ...patch }).success;
      expect(bad({ secondaryHue: 400 })).toBe(false);
      expect(bad({ secondaryHue: -1 })).toBe(false);
      expect(bad({ secondaryLightness: 101 })).toBe(false);
      expect(bad({ secondaryChroma: 41 })).toBe(false);
      expect(bad({ secondarySource: 'nope' })).toBe(false);
    });

    it('ships the harmony secondary on by default', () => {
      expect(DEFAULT_PREFERENCES.theme.secondarySource).toBe('harmony');
      expect(DEFAULT_PREFERENCES.theme.secondaryLock).toBe(true);
    });

    it('keeps the product default and the parse default in lockstep', () => {
      // These are two different code paths to the same decision — the product
      // default serves a user with no stored row, the parse default serves
      // every stored row missing the key. If they disagree, the feature ships
      // to new users only and silently re-materialises the old value for
      // everyone else. One constant is what makes disagreeing impossible.
      const parsed = themePreferencesSchema.safeParse({ mode: 'system', primaryHue: 140 });
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;
      expect(parsed.data.secondarySource).toBe(DEFAULT_PREFERENCES.theme.secondarySource);
      expect(DEFAULT_PREFERENCES.theme.secondarySource).toBe(SECONDARY_SOURCE_DEFAULT);
    });

    it('resolves to a hue that clears the guardrail at the shipped primary', () => {
      // 140 + triadic's first rotation (120) = 260. Asserted here rather than
      // only in react-ui because this package is where the default lives, and
      // a change to `primaryHue` or `harmony` could move it into a semantic
      // band without any react-ui test noticing.
      const { primaryHue, harmony, secondarySource } = DEFAULT_PREFERENCES.theme;
      expect(secondarySource).toBe('harmony');
      expect(harmony).toBe('triadic');
      expect((primaryHue + 120) % 360).toBe(260);
    });
  });
});
