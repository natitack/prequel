/**
 * Shapes shared by the icon renderers. Pure and isomorphic: `renderIconSvg` takes glyph geometry,
 * never a name, which needs a module loader.
 */

export type IconPathNode = readonly [tag: string, attrs: Readonly<Record<string, string>>];

export type IconVariant = 'rounded' | 'square' | 'maskable';

export interface IconAsset {
  readonly path: string;
  readonly file: string;
  readonly kind: 'svg' | 'png' | 'ico';
  readonly size: number;
  readonly variant: IconVariant;
  readonly glyphRatio: number;
  readonly opaque: boolean;
  readonly manifestPurpose?: 'any' | 'maskable';
  readonly why: string;
}
