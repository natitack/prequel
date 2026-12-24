// @vitest-environment node
/**
 * The OKLCH engine's laws, over generated inputs: a case list is right at its points and says
 * nothing between them. Every tolerance here was measured first; the figures are in the commit.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { computeStepHex, hexToLuminance, hexToOklch, oklchToHex } from '../src/theme/oklch';

/** The engine's own input ranges: L and C in 0..1, hue in degrees. */
const lightness = () => fc.double({ min: 0, max: 1, noNaN: true });
const chroma = () => fc.double({ min: 0, max: 0.5, noNaN: true });
const hue = () => fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true });
const byte = () => fc.integer({ min: 0, max: 255 });
const nibble = () => fc.integer({ min: 0, max: 15 });
const HEX = /^#[0-9a-f]{6}$/;

const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const channels = (hex: string) =>
  [0, 1, 2].map((i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16));

describe('the OKLCH engine, as properties', () => {
  // Exact: the worst channel delta measured over the cube was 0, so a tolerance would hide one.
  it('round-trips any sRGB colour through OKLCH without moving a channel', async () => {
    await fc.assert(
      fc.property(byte(), byte(), byte(), (r, g, b) => {
        const original = toHex(r, g, b);
        const { l, c, h } = hexToOklch(original);
        expect(oklchToHex(l, c, h)).toBe(original);
      }),
      { numRuns: 500 }
    );
  });

  it('reads a three-digit hex as the six-digit one it abbreviates', async () => {
    await fc.assert(
      fc.property(fc.array(nibble(), { minLength: 3, maxLength: 3 }), (nibbles) => {
        const short = nibbles.map((n) => n.toString(16)).join('');
        const long = short
          .split('')
          .map((ch) => ch + ch)
          .join('');
        expect(hexToOklch(`#${short}`)).toEqual(hexToOklch(`#${long}`));
      }),
      { numRuns: 200 }
    );
  });

  it('treats hue as periodic, so a turn either way is the same colour', async () => {
    await fc.assert(
      fc.property(
        lightness(),
        chroma(),
        hue(),
        fc.integer({ min: -3, max: 3 }),
        (l, c, h, turns) => {
          expect(oklchToHex(l, c, h + turns * 360)).toBe(oklchToHex(l, c, h));
        }
      ),
      { numRuns: 500 }
    );
  });

  // Total because the chroma search is: a chroma sRGB cannot hold is reduced until it can.
  it('answers every input with a six-digit lowercase hex, in gamut', async () => {
    await fc.assert(
      fc.property(lightness(), chroma(), hue(), (l, c, h) => {
        const hex = oklchToHex(l, c, h);
        expect(hex).toMatch(HEX);
        for (const v of channels(hex)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(255);
        }
      }),
      { numRuns: 500 }
    );
  });

  // A mapping, not a clamp: 3° is the 2.094° worst drift measured, plus the search's last step.
  it('reduces chroma to reach sRGB, and keeps the hue it was asked for', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.2, max: 0.8, noNaN: true }),
        fc.double({ min: 0.3, max: 0.5, noNaN: true }),
        hue(),
        (l, c, h) => {
          const back = hexToOklch(oklchToHex(l, c, h));
          fc.pre(back.c >= 0.02);
          const drift = Math.min(Math.abs(back.h - h), 360 - Math.abs(back.h - h));
          expect(drift).toBeLessThanOrEqual(3);
          expect(back.c).toBeLessThanOrEqual(c + 1e-9);
        }
      ),
      { numRuns: 400 }
    );
  });

  // Channels round independently, so grey is within one 8-bit step rather than exactly equal.
  it('ignores hue entirely when chroma is zero, and answers a neutral grey', async () => {
    await fc.assert(
      fc.property(lightness(), hue(), hue(), (l, h1, h2) => {
        const hex = oklchToHex(l, 0, h1);
        expect(oklchToHex(l, 0, h2)).toBe(hex);
        const [r, g, b] = channels(hex);
        expect(Math.abs(r - g)).toBeLessThanOrEqual(1);
        expect(Math.abs(g - b)).toBeLessThanOrEqual(1);
      }),
      { numRuns: 300 }
    );
  });

  // The modes run opposite ways: a light scale darkens as it goes, a dark one lightens.
  it.each(['light', 'dark'] as const)(
    'orders a %s scale by luminance, step by step',
    async (mode) => {
      await fc.assert(
        fc.property(hue(), (h) => {
          const luminance = Array.from({ length: 12 }, (_, step) =>
            hexToLuminance(computeStepHex(h, mode, step))
          );
          for (let step = 1; step < luminance.length; step += 1) {
            const previous = luminance[step - 1];
            const current = luminance[step];
            if (mode === 'light') expect(current).toBeLessThanOrEqual(previous + 1e-9);
            else expect(current).toBeGreaterThanOrEqual(previous - 1e-9);
          }
        }),
        { numRuns: 200 }
      );
    }
  );
});
