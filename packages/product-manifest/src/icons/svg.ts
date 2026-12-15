/** Renders one icon as a standalone SVG string, in the product's own palette. */
import { ICON_CORNER_RATIO } from './assets.js';
import type { IconPathNode, IconVariant } from './types.js';

const LUCIDE_GRID = 24;

/** Stroke as a fraction of the canvas, floored below ~48px so it does not antialias to mush. */
const STROKE_RATIO = 0.046875;
const MIN_PAINTED_STROKE = 2.25;

/** Tags `renderIconSvg` serializes; an unhandled one silently drops part of the glyph. */
export const SUPPORTED_GLYPH_TAGS: readonly string[] = [
  'path',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'ellipse',
];

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** Trims float noise so output stays byte-stable across platforms, for the `--check` compare. */
function num(value: number): string {
  return Number.parseFloat(value.toFixed(4)).toString();
}

export interface RenderIconSvgOptions {
  size: number;
  variant: IconVariant;
  glyphRatio: number;
  bg: string;
  fg: string;
  glyph: readonly IconPathNode[];
}

export function renderIconSvg({
  size,
  variant,
  glyphRatio,
  bg,
  fg,
  glyph,
}: RenderIconSvgOptions): string {
  if (glyph.length === 0) {
    throw new Error('renderIconSvg: glyph geometry is empty — the icon would be a blank tile');
  }
  for (const [tag] of glyph) {
    if (!SUPPORTED_GLYPH_TAGS.includes(tag)) {
      throw new Error(
        `renderIconSvg: unsupported glyph tag <${tag}>. Add it to SUPPORTED_GLYPH_TAGS and ` +
          'handle it here — silently skipping it would drop part of the mark.'
      );
    }
  }

  const box = size * glyphRatio;
  const inset = (size - box) / 2;
  const scale = box / LUCIDE_GRID;
  const painted = Math.max(STROKE_RATIO * size, MIN_PAINTED_STROKE);
  // The scale multiplies `stroke-width`, so dividing first keeps the painted stroke exact.
  const strokeWidth = painted / scale;
  // Only `rounded` bakes a radius; `square` and `maskable` are full-bleed for the OS mask.
  const radius = variant === 'rounded' ? size * ICON_CORNER_RATIO : 0;

  const children = glyph
    .map(([tag, attrs]) => {
      const serialized = Object.entries(attrs)
        // `key` is React bookkeeping and is not a valid SVG attribute.
        .filter(([name]) => name !== 'key')
        .map(([name, value]) => ` ${kebab(name)}="${value}"`)
        .join('');
      return `    <${tag}${serialized} />`;
    })
    .join('\n');

  const rect =
    radius > 0
      ? `  <rect width="${num(size)}" height="${num(size)}" rx="${num(radius)}" ry="${num(radius)}" fill="${bg}" />`
      : `  <rect width="${num(size)}" height="${num(size)}" fill="${bg}" />`;

  // `xmlns` is required for a standalone .svg; `stroke-width` lives on the <g> alone.
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(size)}" height="${num(size)}" viewBox="0 0 ${num(size)} ${num(size)}">`,
    rect,
    `  <g transform="translate(${num(inset)} ${num(inset)}) scale(${num(scale)})" fill="none" stroke="${fg}" stroke-width="${num(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round">`,
    children,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}
