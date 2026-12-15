import type { ColorHarmony, SecondarySource } from './types';

/**
 * Colour-affecting state only: `radius` and `density` change spacing, not chart paint.
 */
export interface ThemeSignatureInput {
  resolvedMode: 'light' | 'dark';
  primaryHue: number;
  lightness: number;
  chroma: number;
  harmony: ColorHarmony;
  secondarySource: SecondarySource;
  secondaryHue: number | null;
  secondaryLightness: number | null;
  secondaryChroma: number | null;
  secondaryLock: boolean;
}

/**
 * Chart colours are CSS variables, invisible to React, so this string is what repaints them.
 */
export function themeSignature(input: ThemeSignatureInput): string {
  // `resolvedMode` stays first: provider.test.tsx asserts the `dark:` prefix.
  // Interpolated, not `join`, so null and undefined stay distinct.
  return (
    `${input.resolvedMode}:${input.primaryHue}:${input.lightness}:${input.chroma}:${input.harmony}` +
    `:${input.secondarySource}:${input.secondaryHue}:${input.secondaryLightness}` +
    `:${input.secondaryChroma}:${input.secondaryLock}`
  );
}
