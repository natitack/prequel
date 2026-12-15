/**
 * Secondary accent: hue-safety guardrails. They are advisory and never snap a deliberate
 * hue: `checkHueCollision` reports a conflict, and `nearestClearHue` suggests one.
 */

import type { ColorHarmony, SecondarySource } from './types';
import {
  HARMONY_PRESETS,
  CHART_ROTATION_SLOTS,
  getSemanticHues,
  clamp,
  DEFAULT_LIGHTNESS,
  DEFAULT_CHROMA,
} from './oklch';

export type { SecondarySource };

export interface SecondaryPreference {
  source: SecondarySource;
  hue?: number;
  lightness?: number;
  chroma?: number;
  lock?: boolean;
}

export interface ResolvedSecondary {
  hue: number;
  lightness: number;
  chroma: number;
}

export const SECONDARY_DEFAULT: SecondaryPreference = { source: 'off', lock: true };

export const MIN_SEMANTIC_DELTA = 24;
/** Minimum arc to the primary. Harmony rotations start at 90, so only `custom` can trip it. */
export const MIN_PRIMARY_DELTA = 45;
/**
 * Minimum arc to a surviving chart rotation. It must stay above 12 (health's custom 320 case)
 * and below 30 (split-complementary's own rotations), so `harmony` never self-collides.
 */
export const MIN_CHART_DELTA = 18;
export const SECONDARY_L_TOLERANCE = 8;
export const SECONDARY_C_TOLERANCE = 6;

export function hueDelta(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

export function resolveSecondary(
  primaryHue: number,
  harmony: ColorHarmony,
  pref: SecondaryPreference = SECONDARY_DEFAULT,
  lightness = DEFAULT_LIGHTNESS,
  chroma = DEFAULT_CHROMA
): ResolvedSecondary | null {
  if (pref.source === 'off') return null;

  let hue: number;
  if (pref.source === 'harmony') {
    hue = (primaryHue + HARMONY_PRESETS[harmony][0]) % 360;
  } else {
    if (typeof pref.hue !== 'number' || Number.isNaN(pref.hue)) return null;
    hue = ((pref.hue % 360) + 360) % 360;
  }

  const locked = pref.lock !== false;
  const l = locked
    ? lightness
    : clamp(
        pref.lightness ?? lightness,
        lightness - SECONDARY_L_TOLERANCE,
        lightness + SECONDARY_L_TOLERANCE
      );
  const c = locked
    ? chroma
    : clamp(pref.chroma ?? chroma, chroma - SECONDARY_C_TOLERANCE, chroma + SECONDARY_C_TOLERANCE);

  return { hue, lightness: clamp(l, 0, 100), chroma: clamp(c, 0, 40) };
}

export interface HueCollision {
  ok: boolean;
  conflict:
    'error' | 'warning' | 'info' | 'yellow' | 'primary' | 'chart-3' | 'chart-4' | 'chart-5' | null;
  delta: number;
  suggestion: number | null;
}

/**
 * Rotation 0 is dropped: a resolved secondary overwrites it, so it never collides with itself.
 * `complementary` has no rotations left, and `applyTheme` removes `--chart-3..5` for it.
 */
function survivingRotations(primaryHue: number, harmony: ColorHarmony): number[] {
  return HARMONY_PRESETS[harmony]
    .slice(1, CHART_ROTATION_SLOTS)
    .map((rotation) => (primaryHue + rotation) % 360);
}

/**
 * Checks the shifted semantic hues (not the static table), the primary and chart rotations.
 * `harmony` is required so each settings row is judged against its own preset's rotations.
 */
export function checkHueCollision(
  hue: number,
  primaryHue: number,
  harmony: ColorHarmony
): HueCollision {
  const h = ((hue % 360) + 360) % 360;
  const semantics = getSemanticHues(primaryHue);

  let conflict: HueCollision['conflict'] = null;
  let delta = 180;

  for (const [name, semanticHue] of Object.entries(semantics)) {
    const d = hueDelta(h, semanticHue);
    if (d < MIN_SEMANTIC_DELTA && d < delta) {
      conflict = name as HueCollision['conflict'];
      delta = d;
    }
  }

  const primaryArc = hueDelta(h, primaryHue);
  if (primaryArc < MIN_PRIMARY_DELTA && primaryArc < delta) {
    conflict = 'primary';
    delta = primaryArc;
  }

  // Index i is --chart-(i + 3): index 0 is the second preset rotation.
  survivingRotations(primaryHue, harmony).forEach((rotation, i) => {
    const d = hueDelta(h, rotation);
    if (d < MIN_CHART_DELTA && d < delta) {
      conflict = `chart-${i + 3}` as HueCollision['conflict'];
      delta = d;
    }
  });

  if (!conflict) return { ok: true, conflict: null, delta: 180, suggestion: null };
  return { ok: false, conflict, delta, suggestion: nearestClearHue(h, primaryHue, harmony) };
}

/**
 * Lands on the binding threshold with no margin, deliberately: it is the nearest clear hue,
 * not a comfortable one. `harmony` goes to `isHueClear` so the two checks never disagree.
 */
export function nearestClearHue(
  desiredHue: number,
  primaryHue: number,
  harmony: ColorHarmony
): number {
  const start = ((desiredHue % 360) + 360) % 360;
  for (let offset = 0; offset <= 180; offset++) {
    for (const dir of offset === 0 ? [0] : [1, -1]) {
      const candidate = (((start + dir * offset) % 360) + 360) % 360;
      if (isHueClear(candidate, primaryHue, harmony)) return candidate;
    }
  }
  return start;
}

function isHueClear(hue: number, primaryHue: number, harmony: ColorHarmony): boolean {
  const semantics = getSemanticHues(primaryHue);
  for (const semanticHue of Object.values(semantics)) {
    if (hueDelta(hue, semanticHue) < MIN_SEMANTIC_DELTA) return false;
  }
  for (const rotation of survivingRotations(primaryHue, harmony)) {
    if (hueDelta(hue, rotation) < MIN_CHART_DELTA) return false;
  }
  return hueDelta(hue, primaryHue) >= MIN_PRIMARY_DELTA;
}
