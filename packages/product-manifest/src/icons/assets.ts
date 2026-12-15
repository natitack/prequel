/**
 * The emitted file set, as data. A second copy anywhere lets the head block and the disk drift.
 */
import type { IconAsset } from './types.js';

export const ICON_CORNER_RATIO = 0.2;

/** Glyph box for the tile variants: 9/16 keeps the 512, 192 and 32 px boxes integer. */
export const ICON_GLYPH_RATIO = 0.5625;

/** Glyph box for the maskable variant: inside Android's 80% circle, with margin for squircles. */
export const ICON_MASKABLE_GLYPH_RATIO = 0.5;

/** Android's safe-zone diameter, exported so the test asserts the glyph fits. */
export const MASKABLE_SAFE_ZONE_DIAMETER = 0.8;

export const ICON_ASSETS: readonly IconAsset[] = [
  {
    path: '/favicon.svg',
    file: 'favicon.svg',
    kind: 'svg',
    /** Maskable glyph box: inside Android's 80% safe circle, with margin for squircle masks. */
    size: 32,
    variant: 'rounded',
    glyphRatio: ICON_GLYPH_RATIO,
    opaque: false,
    why: 'Tab icon at any DPI (Chrome 80+, Firefox 41+, Safari 16.4+).',
  },
  {
    path: '/favicon.ico',
    file: 'favicon.ico',
    kind: 'ico',
    size: 32,
    variant: 'rounded',
    glyphRatio: ICON_GLYPH_RATIO,
    opaque: false,
    why: 'Bare /favicon.ico probes: bookmarks, crawlers, link unfurlers, older Safari.',
  },
  {
    path: '/favicon-96.png',
    file: 'favicon-96.png',
    kind: 'png',
    size: 96,
    variant: 'rounded',
    glyphRatio: ICON_GLYPH_RATIO,
    opaque: false,
    why: 'Raster tab-icon fallback where SVG favicons are unsupported.',
  },
  {
    path: '/apple-touch-icon.png',
    file: 'apple-touch-icon.png',
    kind: 'png',
    size: 180,
    // `square`, not `rounded`: iOS applies its own mask and composites transparency onto black.
    variant: 'square',
    glyphRatio: ICON_GLYPH_RATIO,
    opaque: true,
    why: 'iOS "Add to Home Screen". iOS accepts no SVG here — this is the one hard reason a rasterizer exists.',
  },
  {
    path: '/icon-192.png',
    file: 'icon-192.png',
    kind: 'png',
    size: 192,
    variant: 'rounded',
    glyphRatio: ICON_GLYPH_RATIO,
    opaque: false,
    manifestPurpose: 'any',
    why: "Chrome's install dialog; one of its two installability-required sizes.",
  },
  {
    path: '/icon-512.png',
    file: 'icon-512.png',
    kind: 'png',
    size: 512,
    variant: 'rounded',
    glyphRatio: ICON_GLYPH_RATIO,
    opaque: false,
    manifestPurpose: 'any',
    why: "Chrome's installability floor, the PWA splash icon, and installed-app icons.",
  },
  {
    path: '/icon-maskable-512.png',
    file: 'icon-maskable-512.png',
    kind: 'png',
    size: 512,
    variant: 'maskable',
    glyphRatio: ICON_MASKABLE_GLYPH_RATIO,
    opaque: true,
    manifestPurpose: 'maskable',
    why: 'Android adaptive icon. Without one, the launcher shrinks the "any" icon onto a white circle.',
  },
];

export const WEBMANIFEST_PATH = '/manifest.webmanifest';

/** The `.webmanifest` extension keeps `format:check`'s json glob from rewriting the file. */
export const WEBMANIFEST_FILE = 'manifest.webmanifest';

/** Not `immutable`: these names are fixed by convention, so a rebrand must be able to win. */
export const ICON_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';

/** The manifest's `Content-Type` is stated: `nosniff` makes a guessed type refuse the manifest. */
export const WEBMANIFEST_CONTENT_TYPE = 'application/manifest+json';
