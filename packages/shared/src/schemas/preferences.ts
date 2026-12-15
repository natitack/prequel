import { z } from 'zod';

/** Primary hue angle (0-360°) for OKLCH color generation. */
export const primaryHueSchema = z.number().min(0).max(360);

export const themeModeSchema = z.enum(['light', 'dark', 'system']);
export type ThemeMode = z.infer<typeof themeModeSchema>;

export const colorHarmonySchema = z.enum([
  'tetradic',
  'triadic',
  'split-complementary',
  'complementary',
]);

/** `'off'` writes no `--secondary-*` scale; `'custom'` takes a hand-picked hue. */
export const secondarySourceSchema = z.enum(['off', 'harmony', 'custom']);
export type SecondarySource = z.infer<typeof secondarySourceSchema>;

// The default lives in two places, the field `.default()` and `DEFAULT_PREFERENCES`.
// Changing only one ships the feature to new users while stored blobs keep the old value.
export const SECONDARY_SOURCE_DEFAULT: SecondarySource = 'harmony';

/** Seed color in raw OKLCH: lightness 0-100 maps to L 0-1, chroma 0-40 to C 0-0.4. */
export const themePreferencesSchema = z.preprocess(
  (input) => {
    if (typeof input === 'object' && input !== null) {
      const obj = { ...(input as Record<string, unknown>) };
      if ('vibrant' in obj && !('lightness' in obj)) {
        const v = typeof obj.vibrant === 'number' ? obj.vibrant : obj.vibrant === true ? 60 : 0;
        obj.lightness = Math.round(59 + (v / 100) * 36);
        delete obj.vibrant;
      }
      if ('accentHue' in obj && !('primaryHue' in obj)) {
        obj.primaryHue = obj.accentHue;
        delete obj.accentHue;
      }
      if (!('chroma' in obj)) obj.chroma = 19;
      if (!('lightness' in obj)) obj.lightness = 59;
      if (!('harmony' in obj)) obj.harmony = 'triadic';
      // The default lives only in `SECONDARY_SOURCE_DEFAULT`: a second copy would drift.
      return obj;
    }
    return input;
  },
  z
    .object({
      mode: themeModeSchema,
      primaryHue: primaryHueSchema,
      lightness: z.number().min(0).max(100).default(59),
      chroma: z.number().min(0).max(40).default(19),
      harmony: colorHarmonySchema.default('triadic'),
      // `secondaryLightness` and `secondaryChroma` are stored with the lock, or unlocking is inert.
      secondarySource: secondarySourceSchema.default(SECONDARY_SOURCE_DEFAULT),
      secondaryHue: primaryHueSchema.nullable().default(null),
      secondaryLightness: z.number().min(0).max(100).nullable().default(null),
      secondaryChroma: z.number().min(0).max(40).nullable().default(null),
      secondaryLock: z.boolean().default(true),
    })
    .passthrough()
);

/**
 * UI/Display preferences
 */
export const uiPreferencesSchema = z.object({
  radius: z.number().min(0).max(2).default(0.5),
  // `plex` is the default: `system` rendered each app in a different face per OS.
  fontSans: z.enum(['plex', 'system', 'inter', 'geist', 'jetbrains-mono']).default('plex'),
  iconSet: z.enum(['lucide']).default('lucide'),
  preset: z
    .enum(['slate', 'zinc', 'neutral', 'stone', 'rose', 'amber', 'green', 'blue'])
    .nullable()
    .default(null),
});

export const userPreferencesSchema = z
  .object({
    version: z.literal(2),
    theme: themePreferencesSchema,
    ui: uiPreferencesSchema.optional(),
  })
  .passthrough();
export type UserPreferences = z.infer<typeof userPreferencesSchema>;

export const DEFAULT_PREFERENCES: UserPreferences = {
  version: 2,
  theme: {
    mode: 'system',
    primaryHue: 140,
    lightness: 59,
    chroma: 19,
    harmony: 'triadic',
    secondarySource: SECONDARY_SOURCE_DEFAULT,
    secondaryHue: null,
    secondaryLightness: null,
    secondaryChroma: null,
    secondaryLock: true,
  },
  ui: {
    radius: 0.5,
    fontSans: 'plex',
    iconSet: 'lucide',
    preset: null,
  },
};

export const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};
