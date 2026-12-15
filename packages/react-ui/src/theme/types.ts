/**
 * Mirrors the `@workers/shared` schema unions, re-declared so this package stays
 * dependency-closed. String-literal unions keep values assignable both ways without casts.
 */

export type ThemeMode = 'light' | 'dark' | 'system';

export type ColorHarmony = 'tetradic' | 'triadic' | 'split-complementary' | 'complementary';

/**
 * `'off'` writes no `--secondary-*` scale, so a product opts in.
 */
export type SecondarySource = 'off' | 'harmony' | 'custom';
