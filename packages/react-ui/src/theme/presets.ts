/** shadcn/ui-compatible primary colors as OKLCH seeds, each within ΔE00 3 of its step-9 hex. */

export type ThemePresetId =
  'slate' | 'zinc' | 'neutral' | 'stone' | 'rose' | 'amber' | 'green' | 'blue';

export interface ThemePreset {
  id: ThemePresetId;
  label: string;
  /** Hue angle 0-360° (matches `primaryHueSchema`) */
  primaryHue: number;
  /** OKLCH L as integer 0-100 (matches `themePreferencesSchema.lightness`) */
  lightness: number;
  /** OKLCH C as integer 0-40 (matches `themePreferencesSchema.chroma`) */
  chroma: number;
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  { id: 'slate', label: 'Slate', primaryHue: 266, lightness: 21, chroma: 4 },
  { id: 'zinc', label: 'Zinc', primaryHue: 303, lightness: 22, chroma: 1 },
  { id: 'neutral', label: 'Neutral', primaryHue: 0, lightness: 20, chroma: 0 },
  { id: 'stone', label: 'Stone', primaryHue: 67, lightness: 21, chroma: 1 },
  { id: 'rose', label: 'Rose', primaryHue: 18, lightness: 59, chroma: 22 },
  { id: 'amber', label: 'Amber', primaryHue: 59, lightness: 67, chroma: 16 },
  { id: 'green', label: 'Green', primaryHue: 149, lightness: 63, chroma: 17 },
  { id: 'blue', label: 'Blue', primaryHue: 263, lightness: 55, chroma: 22 },
] as const;
