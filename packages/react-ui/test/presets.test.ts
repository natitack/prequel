// @vitest-environment node
/**
 * Each preset's step-9 hex stays within ΔE00 3 of its shadcn/ui reference.
 */

import { describe, it, expect } from 'vitest';
import { THEME_PRESETS, computeStepHex, type ThemePresetId } from '../src/theme/index';

function srgbToLinear(c: number): number {
  if (c <= 0.04045) return c / 12.92;
  return Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexToLab(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '');
  const r = srgbToLinear(parseInt(clean.slice(0, 2), 16) / 255);
  const g = srgbToLinear(parseInt(clean.slice(2, 4), 16) / 255);
  const b = srgbToLinear(parseInt(clean.slice(4, 6), 16) / 255);

  // linear `sRGB` to `XYZ`, under the `D65` white point
  const X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b;
  const Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const Z = 0.0193339 * r + 0.119192 * g + 0.9503041 * b;

  // Normalize to D65 reference white
  const Xn = X / 0.95047;
  const Yn = Y / 1.0;
  const Zn = Z / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(Xn);
  const fy = f(Yn);
  const fz = f(Zn);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE00(hex1: string, hex2: string): number {
  const [L1, a1, b1] = hexToLab(hex1);
  const [L2, a2, b2] = hexToLab(hex2);
  const avgL = (L1 + L2) / 2;
  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const avgC = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Math.pow(avgC, 7) / (Math.pow(avgC, 7) + Math.pow(25, 7))));
  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);
  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);
  const avgCp = (C1p + C2p) / 2;
  let h1p = (Math.atan2(b1, a1p) * 180) / Math.PI;
  if (h1p < 0) h1p += 360;
  let h2p = (Math.atan2(b2, a2p) * 180) / Math.PI;
  if (h2p < 0) h2p += 360;
  const avgHp = Math.abs(h1p - h2p) > 180 ? (h1p + h2p + 360) / 2 : (h1p + h2p) / 2;
  const T =
    1 -
    0.17 * Math.cos(((avgHp - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * avgHp * Math.PI) / 180) +
    0.32 * Math.cos(((3 * avgHp + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * avgHp - 63) * Math.PI) / 180);
  let deltaHp = h2p - h1p;
  if (Math.abs(deltaHp) > 180) deltaHp = deltaHp > 0 ? deltaHp - 360 : deltaHp + 360;
  const deltaLp = L2 - L1;
  const deltaCp = C2p - C1p;
  const deltaHpFinal = 2 * Math.sqrt(C1p * C2p) * Math.sin(((deltaHp / 2) * Math.PI) / 180);
  const SL = 1 + (0.015 * Math.pow(avgL - 50, 2)) / Math.sqrt(20 + Math.pow(avgL - 50, 2));
  const SC = 1 + 0.045 * avgCp;
  const SH = 1 + 0.015 * avgCp * T;
  const deltaTheta = 30 * Math.exp(-Math.pow((avgHp - 275) / 25, 2));
  const RC = 2 * Math.sqrt(Math.pow(avgCp, 7) / (Math.pow(avgCp, 7) + Math.pow(25, 7)));
  const RT = -RC * Math.sin((2 * deltaTheta * Math.PI) / 180);
  return Math.sqrt(
    Math.pow(deltaLp / SL, 2) +
      Math.pow(deltaCp / SC, 2) +
      Math.pow(deltaHpFinal / SH, 2) +
      RT * (deltaCp / SC) * (deltaHpFinal / SH)
  );
}

const SHADCN_REFERENCE_HEX: Record<ThemePresetId, string> = {
  slate: '#0f172a',
  zinc: '#18181b',
  neutral: '#171717',
  stone: '#1c1917',
  rose: '#e11d48',
  amber: '#d97706',
  green: '#16a34a',
  blue: '#2563eb',
};

/** Tolerance for ΔE00 against the shadcn reference step-9 hex. */
const DELTA_E_THRESHOLD = 3;

describe('THEME_PRESETS', () => {
  it('exports exactly 8 presets', () => {
    expect(THEME_PRESETS).toHaveLength(8);
  });

  it('preset ids are unique and match the expected set', () => {
    const ids = THEME_PRESETS.map((p) => p.id);
    const expectedIds: ThemePresetId[] = [
      'slate',
      'zinc',
      'neutral',
      'stone',
      'rose',
      'amber',
      'green',
      'blue',
    ];
    expect(new Set(ids)).toEqual(new Set(expectedIds));
    expect(ids.length).toBe(new Set(ids).size);
  });

  it('every preset has a non-empty label', () => {
    for (const preset of THEME_PRESETS) {
      expect(typeof preset.label).toBe('string');
      expect(preset.label.length).toBeGreaterThan(0);
    }
  });

  describe('step-9 hex vs shadcn reference (ΔE00)', () => {
    for (const preset of THEME_PRESETS) {
      it(`${preset.id}: generated step-9 hex is within ΔE00 < ${DELTA_E_THRESHOLD} of ${SHADCN_REFERENCE_HEX[preset.id]}`, () => {
        const reference = SHADCN_REFERENCE_HEX[preset.id];
        // stepIndex 8 is step 9, the hero solid color.
        const generated = computeStepHex(
          preset.primaryHue,
          'light',
          8,
          preset.lightness,
          preset.chroma
        );
        const delta = deltaE00(generated, reference);
        expect(delta).toBeLessThan(DELTA_E_THRESHOLD);
      });
    }
  });
});
