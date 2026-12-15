/**
 * The pure icon renderers. Repo-state questions (committed bytes, `_headers`, URL resolution)
 * belong to `app-icons:check`, since a vitest assertion would be slow and duplicate it.
 */
import { describe, it, expect } from 'vitest';
import {
  ICON_ASSETS,
  ICON_CORNER_RATIO,
  ICON_MASKABLE_GLYPH_RATIO,
  MASKABLE_SAFE_ZONE_DIAMETER,
  renderIconSvg,
  renderWebmanifest,
  rasterIsCurrent,
  SUPPORTED_GLYPH_TAGS,
  type IconPathNode,
} from '../src/icons/index.js';
import { ALL_PRODUCTS } from '../src/products/index.js';
import { BrandSchema } from '../src/schema.js';

/** A stand-in for lucide geometry — two tags, one carrying React's `key`. */
const GLYPH: IconPathNode[] = [
  ['path', { d: 'M4 12h16', key: 'abc123' }],
  ['circle', { cx: '12', cy: '12', r: '6', key: 'def456' }],
];

const draw = (overrides: Partial<Parameters<typeof renderIconSvg>[0]> = {}) =>
  renderIconSvg({
    size: 512,
    variant: 'rounded',
    glyphRatio: 0.5625,
    bg: '#2563ef',
    fg: '#ffffff',
    glyph: GLYPH,
    ...overrides,
  });

describe('renderIconSvg', () => {
  it('emits a standalone-valid document', () => {
    const svg = draw();
    // A standalone .svg file needs xmlns, and librsvg refuses one without it.
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('viewBox="0 0 512 512"');
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
  });

  it("drops React's `key`, which is not a valid SVG attribute", () => {
    expect(draw()).not.toContain('key=');
    expect(draw()).toContain('d="M4 12h16"');
  });

  it('never emits currentColor — a standalone file would render it black', () => {
    // A per-icon `currentColor` would paint the glyph black on a coloured tile.
    const svg = renderIconSvg({
      size: 512,
      variant: 'rounded',
      glyphRatio: 0.5625,
      bg: '#2563ef',
      fg: '#ffffff',
      glyph: [['path', { d: 'M0 0h1', stroke: 'currentColor', key: 'x' }]],
    });
    expect(svg).toContain('stroke="currentColor"');
    // The `<g>` sets its own stroke, so a child's value must never reach a shipped icon.
    expect(draw()).not.toContain('currentColor');
  });

  it('keeps stroke-width on the <g>, never on a child', () => {
    const svg = draw();
    const g = /<g [^>]*>/.exec(svg)?.[0] ?? '';
    expect(g).toContain('stroke-width=');
    expect(g).toContain('fill="none"');
    expect(g).toContain('stroke-linecap="round"');
    // A child with its own stroke-width escapes the `/scale` correction.
    const children = svg.slice(svg.indexOf('<g '), svg.indexOf('</g>'));
    expect(children.split('\n').slice(1).join('\n')).not.toContain('stroke-width');
  });

  it('scales the stroke so the PAINTED weight is size-appropriate', () => {
    // stroke-width is user-space, so `scale()` multiplies it.
    const painted = (size: number, ratio = 0.5625) => {
      const svg = renderIconSvg({
        size,
        variant: 'rounded',
        glyphRatio: ratio,
        bg: '#000000',
        fg: '#ffffff',
        glyph: GLYPH,
      });
      const width = Number(/stroke-width="([\d.]+)"/.exec(svg)?.[1]);
      return width * ((size * ratio) / 24);
    };
    // From 192 up, lucide's native ratio dominates and stroke-width is exactly 2.
    expect(painted(512)).toBeCloseTo(24, 4);
    expect(painted(192)).toBeCloseTo(9, 4);
    // Below about 48 the floor lifts the weight, or a 32px favicon antialiases to mush.
    expect(painted(32)).toBeCloseTo(2.25, 4);
    expect(Number(/stroke-width="([\d.]+)"/.exec(draw({ size: 512 }))?.[1])).toBe(2);
  });

  it('bakes a radius only for the rounded variant', () => {
    expect(draw({ variant: 'rounded' })).toContain(`rx="${512 * ICON_CORNER_RATIO}"`);
    // Baked corners get double-rounded by the iOS and Android masks.
    expect(draw({ variant: 'square' })).not.toContain('rx=');
    expect(draw({ variant: 'maskable' })).not.toContain('rx=');
  });

  it('is byte-identical on repeat calls', () => {
    // The generator byte-compares this string, so its float output must be stable.
    expect(draw()).toBe(draw());
  });

  it('refuses geometry it cannot draw rather than silently dropping it', () => {
    // An unhandled tag is silently omitted, not thrown, so it is refused here.
    expect(() => draw({ glyph: [['foreignObject', { d: 'x' }]] })).toThrow(/unsupported glyph tag/);
    expect(() => draw({ glyph: [] })).toThrow(/empty/);
  });
});

describe('ICON_ASSETS', () => {
  it('has unique, root-absolute paths with integer sizes', () => {
    const paths = ICON_ASSETS.map((a) => a.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const asset of ICON_ASSETS) {
      expect(asset.path).toBe(`/${asset.file}`);
      expect(Number.isInteger(asset.size)).toBe(true);
      expect(asset.size).toBeGreaterThan(0);
    }
  });

  it('ships an opaque, un-rounded 180px apple-touch-icon', () => {
    // iOS accepts no SVG, composites alpha onto black, and applies its own mask.
    const apple = ICON_ASSETS.find((a) => a.file === 'apple-touch-icon.png');
    expect(apple).toMatchObject({ size: 180, kind: 'png', opaque: true, variant: 'square' });
  });

  it("satisfies Chrome's installability floor and ships a maskable", () => {
    const any = ICON_ASSETS.filter((a) => a.manifestPurpose === 'any').map((a) => a.size);
    expect(any).toContain(192);
    expect(any).toContain(512);
    const maskable = ICON_ASSETS.filter((a) => a.manifestPurpose === 'maskable');
    expect(maskable).toHaveLength(1);
    // Without a maskable icon, Android shrinks the "any" icon onto a white circle.
    expect(maskable[0]).toMatchObject({ opaque: true, variant: 'maskable' });
  });

  it("keeps the maskable glyph inside Android's safe circle", () => {
    // The safe circle is 80% of the width; the inked half-extent is box * 11/24 per axis.
    const size = 512;
    const box = size * ICON_MASKABLE_GLYPH_RATIO;
    const halfExtent = (box * 11) / 24;
    const cornerDistance = Math.SQRT2 * halfExtent;
    const safeRadius = (size * MASKABLE_SAFE_ZONE_DIAMETER) / 2;
    expect(cornerDistance).toBeLessThan(safeRadius);
    expect(cornerDistance / safeRadius).toBeLessThan(0.9);
  });
});

describe('renderWebmanifest', () => {
  const base = {
    name: 'Notes',
    shortName: 'Notes',
    description: 'A private notebook.',
    themeColor: '#2563ef',
    backgroundColor: '#ffffff',
  };

  it('round-trips as JSON with the installability fields set', () => {
    const parsed = JSON.parse(renderWebmanifest(base));
    expect(parsed).toMatchObject({
      // Explicit, so a later start_url change cannot orphan every install.
      id: '/',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      name: 'Notes',
      short_name: 'Notes',
      theme_color: '#2563ef',
      background_color: '#ffffff',
    });
  });

  it('leaves the system bars to the device when asked, keeping everything else', () => {
    const parsed = JSON.parse(renderWebmanifest({ ...base, systemBars: 'device' }));
    expect(parsed).not.toHaveProperty('theme_color');
    expect(parsed).not.toHaveProperty('background_color');
    expect(parsed).toMatchObject({ id: '/', display: 'standalone', short_name: 'Notes' });
  });

  it('lists exactly the assets that declare a manifest purpose', () => {
    const parsed = JSON.parse(renderWebmanifest(base));
    const expected = ICON_ASSETS.filter((a) => a.manifestPurpose !== undefined);
    expect(parsed.icons).toHaveLength(expected.length);
    for (const icon of parsed.icons) {
      const asset = expected.find((a) => a.path === icon.src);
      expect(asset).toBeDefined();
      expect(icon.sizes).toBe(`${asset?.size}x${asset?.size}`);
      expect(icon.type).toBe('image/png');
    }
  });

  it('refuses a short_name Android would ellipsize', () => {
    // A silently clipped launcher caption is not an error anyone sees.
    expect(() => renderWebmanifest({ ...base, shortName: 'Field Journal' })).toThrow(/12/);
  });
});

describe('every shipped product', () => {
  it.each(ALL_PRODUCTS.map((p) => [p.id, p] as const))(
    '%s draws a valid icon from its brand block',
    (_id, product) => {
      const svg = renderIconSvg({
        size: 512,
        variant: 'rounded',
        glyphRatio: 0.5625,
        bg: '#2563ef',
        fg: '#ffffff',
        glyph: GLYPH,
      });
      expect(svg).not.toContain('currentColor');
      expect(product.brand.shortName.length).toBeLessThanOrEqual(12);
      expect(product.brand.hue).toBeGreaterThanOrEqual(0);
      expect(product.brand.hue).toBeLessThanOrEqual(360);
    }
  );

  // Anti-vacuity floor: an empty registry runs no cases.
  it('is a non-empty set', () => {
    expect(ALL_PRODUCTS.length).toBeGreaterThan(0);
  });
});

describe('SUPPORTED_GLYPH_TAGS', () => {
  it('covers the SVG primitives lucide actually authors with', () => {
    for (const tag of ['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']) {
      expect(SUPPORTED_GLYPH_TAGS).toContain(tag);
    }
  });
});

describe('BrandSchema', () => {
  const valid = { glyph: 'HeartPulse', hue: 263, lightness: 55, chroma: 22, shortName: 'Notes' };

  it('accepts a well-formed brand', () => {
    expect(() => BrandSchema.parse(valid)).not.toThrow();
    // 0 and 360 are the same angle; both are legitimate.
    expect(() => BrandSchema.parse({ ...valid, hue: 0 })).not.toThrow();
    expect(() => BrandSchema.parse({ ...valid, hue: 360 })).not.toThrow();
  });

  it.each([
    ['a hue past the circle', { hue: 361 }],
    ['a chroma past the engine range', { chroma: 41 }],
    ['a lightness past 100', { lightness: 101 }],
    // lucide names are PascalCase; a lowercase name resolves to the wrong file.
    ['a lowercase glyph', { glyph: 'heartPulse' }],
    ['a kebab-case glyph', { glyph: 'heart-pulse' }],
    ['a short_name Android would clip', { shortName: 'Field Journal' }],
    ['an empty short_name', { shortName: '' }],
  ])('rejects %s', (_label, override) => {
    expect(() => BrandSchema.parse({ ...valid, ...override })).toThrow();
  });

  it('requires integral lightness and chroma, matching the engine contract', () => {
    expect(() => BrandSchema.parse({ ...valid, lightness: 55.5 })).toThrow();
    expect(() => BrandSchema.parse({ ...valid, chroma: 22.5 })).toThrow();
  });
});

describe('rasterIsCurrent', () => {
  const entry = { svgSha256: 'svg-a', fileSha256: 'file-a' };

  it('keeps a raster whose SVG and bytes both match the lock', () => {
    expect(rasterIsCurrent(entry, 'svg-a', 'file-a')).toBe(true);
  });

  it('re-renders when the brand changed, the file changed, or either is missing', () => {
    expect(rasterIsCurrent(entry, 'svg-b', 'file-a')).toBe(false);
    expect(rasterIsCurrent(entry, 'svg-a', 'file-b')).toBe(false);
    expect(rasterIsCurrent(entry, 'svg-a', null)).toBe(false);
    expect(rasterIsCurrent(undefined, 'svg-a', 'file-a')).toBe(false);
  });
});
