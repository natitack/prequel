/**
 * Every product's `brand.glyph` resolves to lucide geometry that `renderIconSvg` draws.
 * `BrandSchema` checks only the name's shape, so resolution is proven here, at `pnpm test`.
 */
import { describe, it, expect } from 'vitest';
import {
  listIconNames,
  loadIconNode,
  lucideFileName,
} from '../../../scripts/lib/lucide-geometry.mjs';
import { SUPPORTED_GLYPH_TAGS } from '../src/icons/index.js';
import { ALL_PRODUCTS } from '../src/products/index.js';

describe('lucideFileName', () => {
  it.each([
    ['HeartPulse', 'heart-pulse'],
    ['Activity', 'activity'],
    ['Dumbbell', 'dumbbell'],
    ['Newspaper', 'newspaper'],
    ['Box', 'box'],
    ['QrCode', 'qr-code'],
  ])('maps %s -> %s', (pascal, kebab) => {
    expect(lucideFileName(pascal)).toBe(kebab);
  });
});

describe('every product brand glyph', () => {
  it.each(ALL_PRODUCTS.map((p) => [p.id, p.brand.glyph] as const))(
    '%s: %s resolves to drawable geometry',
    async (_id, glyph) => {
      const node = await loadIconNode(glyph);
      expect(node.length).toBeGreaterThan(0);

      for (const entry of node) {
        expect(Array.isArray(entry)).toBe(true);
        const [tag, attrs] = entry;
        // The main assertion: an unhandled tag is silently omitted, not thrown.
        expect(SUPPORTED_GLYPH_TAGS).toContain(tag);
        expect(typeof attrs).toBe('object');
        // A per-node `currentColor` would win over the `<g>` stroke.
        expect(JSON.stringify(attrs)).not.toContain('currentColor');
      }
    }
  );

  // Anti-vacuity floor: an empty registry runs no cases.
  it('covers a non-empty product set', () => {
    expect(ALL_PRODUCTS.length).toBeGreaterThan(0);
  });
});

describe('loadIconNode', () => {
  it('fails loudly, with suggestions, on a name lucide does not have', async () => {
    await expect(loadIconNode('HeartPulze')).rejects.toThrow(/lucide has no icon "HeartPulze"/);
    await expect(loadIconNode('HeartPulze')).rejects.toThrow(/Did you mean: .*heart/);
  });

  it('sees the whole icon set, so the suggestions are real', () => {
    const names = listIconNames();
    expect(names.length).toBeGreaterThan(500);
    expect(names).toContain('heart-pulse');
    // `Box` is the scaffolder's placeholder; losing it breaks icon generation.
    expect(names).toContain('box');
  });
});
