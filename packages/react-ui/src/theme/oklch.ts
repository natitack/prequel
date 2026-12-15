// OKLCH color engine: 12-step scales from any hue, computed in the perceptual OKLCH space.
// OKLCH → OKLab → linear sRGB → sRGB → hex. See docs/THEMING.md#oklch-color-engine

function oklchToOklab(l: number, c: number, h: number): [number, number, number] {
  const hRad = (h * Math.PI) / 180;
  return [l, c * Math.cos(hRad), c * Math.sin(hRad)];
}

function oklabToLinearSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function linearToSrgb(c: number): number {
  if (c <= 0.0031308) return 12.92 * c;
  return 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function isInGamut(r: number, g: number, b: number): boolean {
  const epsilon = 0.0001;
  return (
    r >= -epsilon &&
    r <= 1 + epsilon &&
    g >= -epsilon &&
    g <= 1 + epsilon &&
    b >= -epsilon &&
    b <= 1 + epsilon
  );
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}

/** Reduces chroma by binary search until the color is inside sRGB. */
export function oklchToHex(l: number, c: number, h: number): string {
  let lo = 0;
  let hi = c;
  let bestR = 0,
    bestG = 0,
    bestB = 0;

  const [labL, labA, labB] = oklchToOklab(l, c, h);
  const [lr, lg, lb] = oklabToLinearSrgb(labL, labA, labB);

  if (isInGamut(lr, lg, lb)) {
    bestR = lr;
    bestG = lg;
    bestB = lb;
  } else {
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      const [mL, mA, mB] = oklchToOklab(l, mid, h);
      const [mr, mg, mb] = oklabToLinearSrgb(mL, mA, mB);

      if (isInGamut(mr, mg, mb)) {
        lo = mid;
        bestR = mr;
        bestG = mg;
        bestB = mb;
      } else {
        hi = mid;
      }
    }
  }

  const r = clampByte(linearToSrgb(bestR));
  const g = clampByte(linearToSrgb(bestG));
  const b = clampByte(linearToSrgb(bestB));

  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function srgbToLinear(c: number): number {
  if (c <= 0.04045) return c / 12.92;
  return Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearSrgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}

export function oklabToOklch(L: number, a: number, b: number): [number, number, number] {
  const c = Math.sqrt(a * a + b * b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return [L, c, h];
}

export function hexToOklch(hex: string): { l: number; c: number; h: number } {
  const clean = hex.replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  const r = srgbToLinear(parseInt(full.slice(0, 2), 16) / 255);
  const g = srgbToLinear(parseInt(full.slice(2, 4), 16) / 255);
  const b = srgbToLinear(parseInt(full.slice(4, 6), 16) / 255);

  const [L, a, bLab] = linearSrgbToOklab(r, g, b);
  const [, c, h] = oklabToOklch(L, a, bLab);
  return { l: L, c, h };
}

function hslToSrgb(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return ln - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

function toThemeScale(
  l: number,
  c: number,
  h: number
): { hue: number; lightness: number; chroma: number } {
  return {
    hue: Math.round(((h % 360) + 360) % 360),
    lightness: Math.round(Math.max(0, Math.min(100, l * 100))),
    chroma: Math.round(Math.max(0, Math.min(40, c * 100))),
  };
}

/** Theme-scale OKLCH from hex, rgb, oklch or hsl; `null` when the string does not parse. */
export function parseColorInput(
  input: string
): { hue: number; lightness: number; chroma: number } | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;

  const hexMatch = s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hexMatch) {
    const { l, c, h } = hexToOklch(hexMatch[1]);
    return toThemeScale(l, c, h);
  }

  const rgbMatch = s.match(/^rgb\(\s*(\d{1,3})[,\s]+(\d{1,3})[,\s]+(\d{1,3})\s*\)$/);
  if (rgbMatch) {
    const lr = srgbToLinear(parseInt(rgbMatch[1]) / 255);
    const lg = srgbToLinear(parseInt(rgbMatch[2]) / 255);
    const lb = srgbToLinear(parseInt(rgbMatch[3]) / 255);
    const [L, a, bLab] = linearSrgbToOklab(lr, lg, lb);
    const [, c, h] = oklabToOklch(L, a, bLab);
    return toThemeScale(L, c, h);
  }

  const oklchMatch = s.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (oklchMatch) {
    let l = parseFloat(oklchMatch[1]);
    if (oklchMatch[2] === '%') l /= 100;
    const c = parseFloat(oklchMatch[3]);
    const h = parseFloat(oklchMatch[4]);
    return toThemeScale(l, c, h);
  }

  const hslMatch = s.match(/^hsl\(\s*([\d.]+)[,\s]+([\d.]+)%[,\s]+([\d.]+)%\s*\)$/);
  if (hslMatch) {
    const [r, g, b] = hslToSrgb(
      parseFloat(hslMatch[1]),
      parseFloat(hslMatch[2]),
      parseFloat(hslMatch[3])
    );
    const lr = srgbToLinear(r);
    const lg = srgbToLinear(g);
    const lb = srgbToLinear(b);
    const [L, a, bLab] = linearSrgbToOklab(lr, lg, lb);
    const [, c, h] = oklabToOklch(L, a, bLab);
    return toThemeScale(L, c, h);
  }

  return null;
}

export function hexToLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return (
    0.2126 * (r <= 0.03928 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4)) +
    0.7152 * (g <= 0.03928 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4)) +
    0.0722 * (b <= 0.03928 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4))
  );
}

export function wcagContrastRatio(hex1: string, hex2: string): number {
  const l1 = hexToLuminance(hex1);
  const l2 = hexToLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export const DEFAULT_LIGHTNESS = 59;

export const DEFAULT_CHROMA = 19;

const BASELINE_STEP9_CHROMA = 0.185;

// [lightness, chroma] for steps 1-12; each step's use: docs/THEMING.md#12-step-color-scale
const LIGHT_STEPS: Array<[number, number]> = [
  [0.985, 0.005],
  [0.965, 0.012],
  [0.925, 0.03],
  [0.895, 0.045],
  [0.865, 0.055],
  [0.82, 0.065],
  [0.76, 0.085],
  [0.68, 0.115],
  [0.59, 0.185],
  [0.55, 0.175],
  [0.46, 0.14],
  [0.3, 0.07],
];

const DARK_STEPS: Array<[number, number]> = [
  [0.13, 0.005],
  [0.155, 0.012],
  [0.2, 0.03],
  [0.24, 0.04],
  [0.275, 0.05],
  [0.31, 0.055],
  [0.36, 0.065],
  [0.42, 0.085],
  [0.59, 0.185],
  [0.63, 0.175],
  [0.76, 0.13],
  [0.93, 0.04],
];

// Dark mode mirrors a low seed lightness upward, so a dark seed becomes a light accent.
// Seeds at L >= 50 are unchanged in both modes, so the flip moves nothing that was usable.
function resolveStep9L(mode: 'light' | 'dark', userL: number): number {
  return mode === 'dark' ? Math.max(userL, 1 - userL) : userL;
}

/** One step's hex, without building the full scale, for slider gradient previews. */
export function computeStepHex(
  hue: number,
  mode: 'light' | 'dark',
  stepIndex: number,
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA
): string {
  const steps = mode === 'light' ? LIGHT_STEPS : DARK_STEPS;
  const userL = lightness / 100;
  const userC = chroma / 100;
  const chromaScale = userC / BASELINE_STEP9_CHROMA;

  let l = steps[stepIndex][0];
  if (stepIndex === 8) {
    l = resolveStep9L(mode, userL);
  } else if (stepIndex === 9) {
    const offset = mode === 'light' ? -0.04 : 0.04;
    l = Math.max(0.05, Math.min(0.95, resolveStep9L(mode, userL) + offset));
  }
  const c = steps[stepIndex][1] * chromaScale;
  return oklchToHex(l, c, hue);
}

/** A 12-step accent scale from an OKLCH seed; step 9 is the hero color. */
export function generateAccentScale(
  hue: number,
  mode: 'light' | 'dark',
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA
): string[] {
  const steps = mode === 'light' ? LIGHT_STEPS : DARK_STEPS;
  const userL = lightness / 100;
  const userC = chroma / 100;
  const chromaScale = userC / BASELINE_STEP9_CHROMA;

  return steps.map(([baseL, baseC], i) => {
    let l = baseL;
    if (i === 8) {
      l = resolveStep9L(mode, userL);
    } else if (i === 9) {
      const offset = mode === 'light' ? -0.04 : 0.04;
      l = Math.max(0.05, Math.min(0.95, resolveStep9L(mode, userL) + offset));
    }
    const c = baseC * chromaScale;
    return oklchToHex(l, c, hue);
  });
}

const GRAY_CHROMA_LIGHT: number[] = [
  0.002, 0.003, 0.005, 0.006, 0.007, 0.008, 0.009, 0.01, 0.01, 0.01, 0.008, 0.005,
];

const GRAY_CHROMA_DARK: number[] = [
  0.002, 0.003, 0.005, 0.006, 0.007, 0.008, 0.009, 0.01, 0.01, 0.01, 0.008, 0.003,
];

/** A 12-step gray scale tinted by the accent hue, with chroma scaled to the seed. */
export function generateGrayScale(
  hue: number,
  mode: 'light' | 'dark',
  chroma = DEFAULT_CHROMA
): string[] {
  const steps = mode === 'light' ? LIGHT_STEPS : DARK_STEPS;
  const chromas = mode === 'light' ? GRAY_CHROMA_LIGHT : GRAY_CHROMA_DARK;
  const chromaScale = chroma / 100 / BASELINE_STEP9_CHROMA;
  return steps.map(([l], i) => oklchToHex(l, chromas[i] * chromaScale, hue));
}

import type { ColorHarmony } from './types';

export const HARMONY_PRESETS: Record<ColorHarmony, readonly number[]> = {
  tetradic: [90, 180, 270, 45],
  triadic: [120, 240],
  'split-complementary': [150, 180, 210],
  complementary: [180],
} as const;

// `applyTheme` paints rotation `i` to `--chart-${i + 2}`, and `checkHueCollision` reads this too.
export const CHART_ROTATION_SLOTS = 4;

export interface HarmonyColor {
  step3: string; // UI background
  step6: string; // Border
  step9: string; // Solid fill (primary use in charts)
  step10: string; // Hover solid
  step11: string; // Text/stroke
}

export interface HarmonyPalette {
  colors: HarmonyColor[];
  hues: number[];
  harmony: ColorHarmony;
}

/** Harmony palette: the base hue rotated per preset, with key steps 3, 6, 9, 10 and 11 only. */
export function generateHarmonyPalette(
  hue: number,
  mode: 'light' | 'dark',
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA,
  harmony: ColorHarmony = 'tetradic'
): HarmonyPalette {
  const steps = mode === 'light' ? LIGHT_STEPS : DARK_STEPS;
  const chromaScale = chroma / 100 / BASELINE_STEP9_CHROMA;
  const step9L = resolveStep9L(mode, lightness / 100);
  const step10Offset = mode === 'light' ? -0.04 : 0.04;
  const step10L = Math.max(0.05, Math.min(0.95, step9L + step10Offset));

  const rotations = HARMONY_PRESETS[harmony];
  const hues = rotations.map((r) => (hue + r) % 360);

  const colors = hues.map((h) => ({
    step3: oklchToHex(steps[2][0], steps[2][1] * chromaScale, h),
    step6: oklchToHex(steps[5][0], steps[5][1] * chromaScale, h),
    step9: oklchToHex(step9L, steps[8][1] * chromaScale, h),
    step10: oklchToHex(step10L, steps[9][1] * chromaScale, h),
    step11: oklchToHex(steps[10][0], steps[10][1] * chromaScale, h),
  }));

  return { colors, hues, harmony };
}

/**
 * @deprecated Use generateHarmonyPalette instead
 */
export function generateTetradicPalette(
  hue: number,
  mode: 'light' | 'dark',
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA
): HarmonyPalette {
  return generateHarmonyPalette(hue, mode, lightness, chroma, 'tetradic');
}

/** WCAG 2.x AA minimum contrast ratio for normal-size text. */
export const AA_NORMAL_TEXT = 4.5;

// Step 12 is too light for mid-lightness hues, so the 0.20 and 0.12 rungs follow it.
// `contrast-aa.test.ts` sweeps the slider space for 4.5:1; docs/THEMING.md#color-accessibility.
const DEEP_DARK_LIGHTNESS = [0.2, 0.12] as const;

/** Dark text candidate at step 12's hue and the given lightness, scaled by the chroma ratio. */
export function getDarkCandidate(
  hue: number,
  _lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA,
  candidateLightness = LIGHT_STEPS[11][0]
): string {
  const chromaScale = chroma / 100 / BASELINE_STEP9_CHROMA;
  const [, stepC] = LIGHT_STEPS[11];
  return oklchToHex(candidateLightness, stepC * chromaScale, hue);
}

// Order is preference, not quality: white first, so a solid button keeps its light label.
// Darker candidates are tried only when white fails AA, and only as far as needed.
function contrastCandidates(hue: number, lightness: number, chroma: number): string[] {
  return [
    '#ffffff',
    getDarkCandidate(hue, lightness, chroma),
    ...DEEP_DARK_LIGHTNESS.map((l) => getDarkCandidate(hue, lightness, chroma, l)),
  ];
}

/** The first candidate that clears AA, else the highest-contrast one. */
function selectContrastColor(bgHex: string, candidates: string[]): string {
  let best = candidates[0];
  let bestRatio = 0;

  for (const candidate of candidates) {
    const ratio = wcagContrastRatio(bgHex, candidate);
    if (ratio >= AA_NORMAL_TEXT) return candidate;
    if (ratio > bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
  }

  return best;
}

// Defined through `getContrastColor`, so the two checks cannot disagree.
export function needsDarkText(
  hue: number,
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA,
  mode: 'light' | 'dark' = 'light'
): boolean {
  return getContrastColor(hue, lightness, chroma, mode) !== '#ffffff';
}

// Walks white, step 12, then deeper darks, returning the first that clears AA (4.5:1).
// The step 9 judged is the mode's rendered one, so callers pass the resolved mode.
export function getContrastColor(
  hue: number,
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA,
  mode: 'light' | 'dark' = 'light'
): string {
  const bgHex = oklchToHex(resolveStep9L(mode, lightness / 100), chroma / 100, hue);
  return selectContrastColor(bgHex, contrastCandidates(hue, lightness, chroma));
}

/** Contrast text color for an already-computed background hex, using the same ladder. */
export function getContrastColorForHex(bgHex: string, darkCandidates: string[]): string {
  return selectContrastColor(bgHex, ['#ffffff', ...darkCandidates]);
}

export interface PresetHue {
  readonly name: string;
  readonly hue: number;
}

/** Curated preset hue angles for the theme picker UI */
export const PRESET_HUES: readonly PresetHue[] = [
  { name: 'Rose', hue: 0 },
  { name: 'Coral', hue: 25 },
  { name: 'Amber', hue: 55 },
  { name: 'Yellow', hue: 90 },
  { name: 'Lime', hue: 125 },
  { name: 'Forest', hue: 145 },
  { name: 'Teal', hue: 175 },
  { name: 'Sky', hue: 210 },
  { name: 'Ocean', hue: 235 },
  { name: 'Indigo', hue: 265 },
  { name: 'Purple', hue: 295 },
  { name: 'Magenta', hue: 330 },
] as const;

/** Hue angles for legacy Radix color names, the keys a stored preference may still hold. */
export const LEGACY_COLOR_TO_HUE: Record<string, number> = {
  tomato: 20,
  red: 25,
  ruby: 10,
  crimson: 350,
  pink: 340,
  plum: 320,
  purple: 300,
  violet: 285,
  iris: 270,
  indigo: 255,
  blue: 235,
  sky: 210,
  cyan: 195,
  mint: 170,
  teal: 175,
  jade: 160,
  green: 150,
  grass: 140,
  lime: 125,
  yellow: 90,
  amber: 60,
  orange: 45,
  brown: 50,
};

export const SEMANTIC_HUES = {
  error: 25,
  warning: 55,
  info: 235,
  yellow: 85,
} as const;

/** Shifts `hue` toward `targetHue` along the shorter arc, by at most `maxShift` degrees. */
export function shiftHueToward(hue: number, targetHue: number, maxShift = 15): number {
  const h = ((hue % 360) + 360) % 360;
  const t = ((targetHue % 360) + 360) % 360;

  let delta = t - h;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;

  const shift = Math.abs(delta) <= maxShift ? delta : Math.sign(delta) * maxShift;

  return (((h + shift) % 360) + 360) % 360;
}

/** Semantic hues, each shifted toward the primary by at most 15° to stay recognizable. */
export function getSemanticHues(primaryHue: number): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [name, hue] of Object.entries(SEMANTIC_HUES)) {
    result[name] = shiftHueToward(hue, primaryHue);
  }
  return result;
}

export const SEMANTIC_LIGHTNESS_RANGE = [45, 70] as const;
export const SEMANTIC_CHROMA_RANGE = [10, 25] as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
