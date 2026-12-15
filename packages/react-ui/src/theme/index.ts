/**
 * OKLCH theme engine: scale generation, presets, and the DOM-writing `applyTheme`.
 * Persistence stays in the consumer, injected through the provider's adapters (`./adapter`).
 */

import type { ThemeMode, ColorHarmony, SecondarySource } from './types';

import { resolveSecondary, SECONDARY_DEFAULT, type SecondaryPreference } from './secondary';

import { PAGE_BACKGROUND, syncThemeColorMeta } from './theme-color';

import {
  generateAccentScale,
  generateGrayScale,
  generateTetradicPalette,
  generateHarmonyPalette,
  computeStepHex,
  getContrastColor,
  getDarkCandidate,
  getContrastColorForHex,
  AA_NORMAL_TEXT,
  hexToLuminance,
  wcagContrastRatio,
  SEMANTIC_HUES,
  PRESET_HUES,
  LEGACY_COLOR_TO_HUE,
  HARMONY_PRESETS,
  oklchToHex,
  hexToOklch,
  DEFAULT_LIGHTNESS,
  DEFAULT_CHROMA,
  parseColorInput,
  shiftHueToward,
  getSemanticHues,
  clamp,
  CHART_ROTATION_SLOTS,
  SEMANTIC_LIGHTNESS_RANGE,
  SEMANTIC_CHROMA_RANGE,
} from './oklch';

export type { ThemeMode, ColorHarmony, SecondarySource };
export type { PresetHue, HarmonyColor, HarmonyPalette } from './oklch';
export type { ThemePreset, ThemePresetId } from './presets';
export { THEME_PRESETS } from './presets';
export { themeSignature, type ThemeSignatureInput } from './signature';

// The page ground, and its `<meta name="theme-color">` mirror, are read from one definition.
export { PAGE_BACKGROUND, syncThemeColorMeta, type PageBackgroundMode } from './theme-color';

// Re-exported because knip would otherwise read the collision helpers as dead exports.
export {
  resolveSecondary,
  checkHueCollision,
  nearestClearHue,
  hueDelta,
  SECONDARY_DEFAULT,
  MIN_SEMANTIC_DELTA,
  MIN_PRIMARY_DELTA,
  MIN_CHART_DELTA,
  SECONDARY_L_TOLERANCE,
  SECONDARY_C_TOLERANCE,
  type SecondaryPreference,
  type ResolvedSecondary,
  type HueCollision,
} from './secondary';

// Provider and hooks: the state layer above the pure engine surface.
export {
  ThemeProvider,
  useTheme,
  useThemeSignature,
  type ThemeContextValue,
  type ThemeProviderProps,
} from './provider';
export {
  createLocalStorageThemeAdapter,
  bootTheme,
  toSecondaryPreference,
  type ThemeState,
  type ThemeStorageAdapter,
  type ThemeSyncAdapter,
  type PersistMode,
  type FontSans,
  type IconSet,
} from './adapter';
export {
  generateAccentScale,
  generateGrayScale,
  generateTetradicPalette,
  generateHarmonyPalette,
  computeStepHex,
  getContrastColor,
  getDarkCandidate,
  getContrastColorForHex,
  AA_NORMAL_TEXT,
  hexToLuminance,
  wcagContrastRatio,
  PRESET_HUES,
  LEGACY_COLOR_TO_HUE,
  HARMONY_PRESETS,
  oklchToHex,
  DEFAULT_LIGHTNESS,
  DEFAULT_CHROMA,
  parseColorInput,
  SEMANTIC_HUES,
  shiftHueToward,
  getSemanticHues,
  clamp,
  SEMANTIC_LIGHTNESS_RANGE,
  SEMANTIC_CHROMA_RANGE,
};

/**
 * Get the resolved mode (light or dark) based on theme mode setting
 */
export function getResolvedMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

/**
 * Step 9, the solid colour, for a hue: swatches and slider gradient previews.
 */
export function getAccentColor9(
  hue: number,
  mode: 'light' | 'dark' = 'light',
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA
): string {
  return computeStepHex(hue, mode, 8, lightness, chroma);
}

// `CHART_ROTATION_SLOTS` in `oklch.ts` caps the harmony rotations; `secondary.ts` reads it too.

/**
 * Secondary steps: 1 is a background; 4, 5 and 8 are interaction states, which belong to primary.
 */
const SECONDARY_STEPS = [2, 3, 6, 7, 9, 10, 11, 12] as const;

/**
 * `applyTheme`'s UI preferences; omitted fields take their defaults.
 */
export interface ApplyThemeUi {
  radius?: number;
  fontSans?: 'plex' | 'system' | 'inter' | 'geist' | 'jetbrains-mono';
}

const DENSITY_PAD_BUTTON: Record<'compact' | 'comfortable' | 'spacious', string> = {
  compact: '0.5rem 0.75rem',
  comfortable: '0.5rem 1rem',
  spacious: '0.75rem 1.25rem',
};

const DENSITY_PAD_INPUT: Record<'compact' | 'comfortable' | 'spacious', string> = {
  compact: '0.375rem 0.5rem',
  comfortable: '0.5rem 0.75rem',
  spacious: '0.625rem 1rem',
};

const DENSITY_ROW_HEIGHT: Record<'compact' | 'comfortable' | 'spacious', string> = {
  compact: '32px',
  comfortable: '40px',
  spacious: '44px',
};

/**
 * Resolves the layout density from the viewport: compact below `md`, spacious at `lg` and up.
 * A control bound to `--density-row-height` keeps `min-h-11` for the 44px floor (WCAG 2.5.5).
 */
export function resolveDensity(): 'compact' | 'comfortable' | 'spacious' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'comfortable';
  }
  if (window.matchMedia('(min-width: 1024px)').matches) {
    return 'spacious';
  }
  if (window.matchMedia('(min-width: 768px)').matches) {
    return 'comfortable';
  }
  return 'compact';
}

const FONT_SANS: Record<NonNullable<ApplyThemeUi['fontSans']>, string> = {
  plex: '"IBM Plex Sans Variable", ui-sans-serif, system-ui, sans-serif',
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  inter: '"Inter Variable", system-ui, sans-serif',
  geist: '"Geist Variable", system-ui, sans-serif',
  'jetbrains-mono': '"JetBrains Mono Variable", ui-monospace, monospace',
};

/** The monospace stack: a static family name, since IBM Plex Mono ships no variable build. */
const FONT_MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

/** Layout density tier; `resolveDensity()` picks one from the viewport. */
export type Density = 'compact' | 'comfortable' | 'spacious';

export interface ThemeSeed {
  mode: 'light' | 'dark';
  hue: number;
  lightness?: number;
  chroma?: number;
  harmony?: ColorHarmony;
  ui?: ApplyThemeUi;
  secondary?: SecondaryPreference;
  density?: Density;
}

/** How much of the unvisited link's chroma a visited one keeps. */
const VISITED_CHROMA_SHARE = 0.35;
/** Below this a brand is too grey for muting to show, so a visited link takes the darker step. */
const VISITED_MIN_CHROMA = 0.03;

/** The brand's own link colour, muted: it stays in the theme and reads as already seen. */
function visitedLinkColor(accentScale: readonly string[]): string {
  const { l, c, h } = hexToOklch(accentScale[10]);
  if (c < VISITED_MIN_CHROMA) return accentScale[11];
  return oklchToHex(l, c * VISITED_CHROMA_SHARE, h);
}

/** The chart and secondary variables a theme may leave unset; `applyTheme` clears them. */
const CLEARABLE_VARIABLES: readonly string[] = [
  ...Array.from({ length: CHART_ROTATION_SLOTS }, (_, i) =>
    ['', '-3', '-6', '-10', '-11', '-contrast'].map((suffix) => `--chart-${i + 2}${suffix}`)
  ).flat(),
  ...SECONDARY_STEPS.map((step) => `--secondary-${step}`),
  '--secondary-foreground',
];

/**
 * Every CSS variable a theme sets, by name, as pure values a build step can write to a stylesheet.
 * The secondary variables are written only when `secondary.source` is not 'off'.
 */
export function computeThemeVariables(seed: ThemeSeed): Record<string, string> {
  const {
    mode,
    hue: primaryHue,
    lightness = DEFAULT_LIGHTNESS,
    chroma = DEFAULT_CHROMA,
    harmony = 'tetradic',
    ui = {},
    secondary = SECONDARY_DEFAULT,
    density = 'comfortable',
  } = seed;
  const vars: Record<string, string> = {};

  const accentScale = generateAccentScale(primaryHue, mode, lightness, chroma);
  for (let i = 0; i < 12; i++) vars[`--primary-${i + 1}`] = accentScale[i];

  const accentContrast = getContrastColor(primaryHue, lightness, chroma, mode);
  vars['--primary-foreground'] = accentContrast;

  vars['--chart-1'] = accentScale[8];
  vars['--chart-1-3'] = accentScale[2];
  vars['--chart-1-6'] = accentScale[5];
  vars['--chart-1-10'] = accentScale[9];
  vars['--chart-1-11'] = accentScale[10];
  vars['--chart-1-contrast'] = accentContrast;

  const grayScale = generateGrayScale(primaryHue, mode, chroma);
  for (let i = 0; i < 12; i++) vars[`--neutral-${i + 1}`] = grayScale[i];

  const harmonyPalette = generateHarmonyPalette(primaryHue, mode, lightness, chroma, harmony);
  for (let i = 0; i < harmonyPalette.colors.length && i < CHART_ROTATION_SLOTS; i++) {
    const color = harmonyPalette.colors[i];
    const slot = `--chart-${i + 2}`;
    vars[slot] = color.step9;
    vars[`${slot}-3`] = color.step3;
    vars[`${slot}-6`] = color.step6;
    vars[`${slot}-10`] = color.step10;
    vars[`${slot}-11`] = color.step11;
    vars[`${slot}-contrast`] = getContrastColor(harmonyPalette.hues[i], lightness, chroma, mode);
  }
  vars['--chart-palette-size'] = String(1 + harmonyPalette.colors.length);

  // A secondary overrides --chart-2 after the harmony loop, so a series and a chip share a colour.
  // With no secondary there are no `--secondary-*` variables, rather than a grey fallback.
  const resolvedSecondary = resolveSecondary(primaryHue, harmony, secondary, lightness, chroma);
  if (resolvedSecondary) {
    const { hue, lightness: sL, chroma: sC } = resolvedSecondary;
    const secondaryScale = generateAccentScale(hue, mode, sL, sC);
    const secondaryContrast = getContrastColor(hue, sL, sC, mode);
    for (const step of SECONDARY_STEPS) vars[`--secondary-${step}`] = secondaryScale[step - 1];
    vars['--secondary-foreground'] = secondaryContrast;
    vars['--chart-2'] = secondaryScale[8];
    vars['--chart-2-3'] = secondaryScale[2];
    vars['--chart-2-6'] = secondaryScale[5];
    vars['--chart-2-10'] = secondaryScale[9];
    vars['--chart-2-11'] = secondaryScale[10];
    vars['--chart-2-contrast'] = secondaryContrast;
  }

  // Semantic scales shift toward the accent; the `error` key is written as `--destructive-N`.
  const shiftedSemantics = getSemanticHues(primaryHue);
  const semanticL = clamp(lightness, SEMANTIC_LIGHTNESS_RANGE[0], SEMANTIC_LIGHTNESS_RANGE[1]);
  const semanticC = clamp(chroma, SEMANTIC_CHROMA_RANGE[0], SEMANTIC_CHROMA_RANGE[1]);
  for (const [name, hue] of Object.entries(shiftedSemantics)) {
    const cssName = name === 'error' ? 'destructive' : name;
    const contrastSuffix = name === 'error' ? 'foreground' : 'contrast';
    const scale = generateAccentScale(hue, mode, semanticL, semanticC);
    for (let i = 0; i < 12; i++) vars[`--${cssName}-${i + 1}`] = scale[i];
    vars[`--${cssName}-${contrastSuffix}`] = getContrastColor(hue, semanticL, semanticC, mode);
  }

  vars['--link-visited'] = visitedLinkColor(accentScale);

  vars['--neutral-foreground'] = getContrastColorForHex(grayScale[8], [grayScale[11], '#000000']);

  // The page ground; `applyTheme` points the browser chrome at the same value.
  vars['--color-background'] = PAGE_BACKGROUND[mode];

  vars['--radius'] = `${ui.radius ?? 0.5}rem`;
  vars['--ring-width'] = '2px';
  vars['--ring-offset'] = '2px';
  vars['--density-pad-button'] = DENSITY_PAD_BUTTON[density];
  vars['--density-pad-input'] = DENSITY_PAD_INPUT[density];
  vars['--density-row-height'] = DENSITY_ROW_HEIGHT[density];
  vars['--font-sans'] = FONT_SANS[ui.fontSans ?? 'plex'];
  vars['--font-mono'] = FONT_MONO;

  // Per-axis density tokens, so `px-[var(--density-pad-button-x)]` keeps asymmetric padding.
  const [padButtonY, padButtonX] = DENSITY_PAD_BUTTON[density].split(' ');
  const [padInputY, padInputX] = DENSITY_PAD_INPUT[density].split(' ');
  vars['--density-pad-button-y'] = padButtonY;
  vars['--density-pad-button-x'] = padButtonX;
  vars['--density-pad-input-y'] = padInputY;
  vars['--density-pad-input-x'] = padInputX;

  return vars;
}

/**
 * Applies a theme to the document root: toggles `.dark` and writes every variable it computes.
 * Clears unset chart and secondary variables and syncs the theme-color meta tag.
 */
export function applyTheme(
  mode: ThemeMode,
  primaryHue: number,
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA,
  harmony: ColorHarmony = 'tetradic',
  ui: ApplyThemeUi = {},
  secondary: SecondaryPreference = SECONDARY_DEFAULT
): void {
  const resolvedMode = getResolvedMode(mode);
  const root = document.documentElement;
  root.classList.toggle('dark', resolvedMode === 'dark');

  const vars = computeThemeVariables({
    mode: resolvedMode,
    hue: primaryHue,
    lightness,
    chroma,
    harmony,
    ui,
    secondary,
    density: resolveDensity(),
  });
  for (const name of CLEARABLE_VARIABLES) {
    if (!(name in vars)) root.style.removeProperty(name);
  }
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);

  // Every theme change runs here, so the page ground and mobile toolbar cannot drift.
  // `color-scheme` gives the canvas and native controls the same mode as `theme-boot.js`.
  syncThemeColorMeta(vars['--color-background']);
  root.style.backgroundColor = vars['--color-background'];
  root.style.colorScheme = resolvedMode;
}
