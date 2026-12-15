import { describe, test } from 'vitest';
import {
  themePreferencesSchema,
  userPreferencesSchema,
  DEFAULT_PREFERENCES,
} from '../src/schemas/preferences.js';

// ============================================================================
// Preferences Schema Parsing
// ============================================================================

describe('Preferences schema parsing', () => {
  const validTheme = {
    mode: 'system',
    primaryHue: 140,
    lightness: 59,
    chroma: 19,
    harmony: 'triadic',
  };

  const legacyTheme = {
    mode: 'light',
    accentHue: 200,
    vibrant: 75,
  };

  // Locals, so the timed loop reads no module-export getter (vitest warns that
  // those skew the figures).
  const themeSchema = themePreferencesSchema;
  const userSchema = userPreferencesSchema;
  const defaults = DEFAULT_PREFERENCES;

  test('parse', async ({ bench }) => {
    await bench.compare(
      bench('themePreferencesSchema.parse (no migration)', () => {
        themeSchema.parse(validTheme);
      }),
      bench('themePreferencesSchema.parse (legacy migration)', () => {
        themeSchema.parse(legacyTheme);
      }),
      bench('userPreferencesSchema.parse (DEFAULT_PREFERENCES)', () => {
        userSchema.parse(defaults);
      })
    );
  });
});
