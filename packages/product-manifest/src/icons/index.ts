/**
 * Pure renderers for each product's favicon, icon set, web manifest and first-paint theme script.
 * Pure: no `node:*`, no DOM, so the Node generator and the suite run it identically.
 */
export type { IconAsset, IconPathNode, IconVariant } from './types.js';
export {
  ICON_ASSETS,
  ICON_CACHE_CONTROL,
  ICON_CORNER_RATIO,
  ICON_GLYPH_RATIO,
  ICON_MASKABLE_GLYPH_RATIO,
  MASKABLE_SAFE_ZONE_DIAMETER,
  WEBMANIFEST_CONTENT_TYPE,
  WEBMANIFEST_FILE,
  WEBMANIFEST_PATH,
} from './assets.js';
export { renderIconSvg, SUPPORTED_GLYPH_TAGS, type RenderIconSvgOptions } from './svg.js';
export { renderWebmanifest, type WebmanifestInput } from './webmanifest.js';
export {
  ICON_BLOCK_BEGIN,
  ICON_BLOCK_END,
  iconHeadLinks,
  injectIconHeadBlock,
  renderIconHeadBlock,
  type IconHeadBlockInput,
  type IconHeadLink,
  type IconHeadInjection,
} from './head.js';
export { encodeIco, readPngHeader, type IcoEntry, type PngHeader } from './png.js';
export { renderThemeBoot, THEME_BOOT_MARKER, type ThemeBootInput } from './theme-boot.js';
export { rasterIsCurrent, type IconLockEntry } from './lock.js';
