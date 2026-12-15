#!/usr/bin/env node

/**
 * Generates each product's favicon, icon set and web manifest, and wires them in.
 * Icons are product identity, not theme: an OS snapshots a home-screen icon and never refetches it.
 * The live theme is the in-page `theme-color` meta, which `applyTheme` rewrites.
 *
 */

/**
 * Colours come from the real engine, not a copy: `packages/react-ui/src/theme/
 * oklch.ts` is imported directly (Node type-strips TypeScript), so the tile is
 * byte-identical to the `--primary-9` the app paints its solid buttons with and
 * the glyph is the matching `--primary-foreground`. Geometry comes from
 * lucide's own `__iconData.node`, so the icon and the app header draw the same mark.
 *
 *
 * A write keeps rasters whose SVG and bytes still match the lock: sharp is not byte-stable.
 *
 * `--check` re-renders every text artifact and verifies each raster's IHDR, bytes and source SVG.
 * It does not prove pixels are faithful, so a human checks the artwork after a geometry change.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getProduct, publicSurfaces } from '../../packages/product-manifest/dist/index.js';
import {
  ICON_ASSETS,
  WEBMANIFEST_FILE,
  renderIconSvg,
  renderWebmanifest,
  renderIconHeadBlock,
  injectIconHeadBlock,
  readPngHeader,
  encodeIco,
  renderThemeBoot,
  rasterIsCurrent,
} from '../../packages/product-manifest/dist/icons/index.js';
import { loadIconNode } from '../lib/lucide-geometry.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const check = process.argv.includes('--check');
const rerender = process.argv.includes('--rerender');

/**
 * The provenance lock lives in `config/`, not a worker's `public/`, where Vite would serve it.
 * `--check` derives expected sizes from `ICON_ASSETS`, so a hand-edited lock cannot pass.
 */
const LOCK_PATH = join(ROOT, 'config', 'app-icons.lock.json');

/** Every product gets an icon set. */
const iconSurfaces = () => publicSurfaces();

/**
 * Imports react-ui source directly, since it emits no dist; only leaf modules can be imported here.
 *
 */
async function loadEngine() {
  try {
    const [oklch, themeColor] = await Promise.all([
      import('../../packages/react-ui/src/theme/oklch.ts'),
      import('../../packages/react-ui/src/theme/theme-color.ts'),
    ]);
    return { ...oklch, ...themeColor };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      'Could not import the react-ui theme engine from TypeScript source.\n' +
        `  Node ${process.version} — TypeScript type-stripping is on by default only from v22.18.\n` +
        `  underlying: ${message}`,
      { cause: error }
    );
  }
}

/** `#rrggbb` tile + glyph colours for a surface, from the real engine. */
function brandColors(engine, surface) {
  const { hue, lightness, chroma } = surface.brand;
  // Step 9 (`--primary-9`) is the solid hero fill and mode-independent: one icon serves both.
  const bg = engine.computeStepHex(hue, 'light', 8, lightness, chroma);
  // `applyTheme` gives buttons the same foreground, so the icon matches the product's button.
  const fg = engine.getContrastColor(hue, lightness, chroma);

  // Contrast falls back to best-effort, so an unreadable hue must fail the build, not ship.
  const ratio = engine.wcagContrastRatio(bg, fg);
  if (ratio < engine.AA_NORMAL_TEXT) {
    throw new Error(
      `${surface.id}: glyph contrast is ${ratio.toFixed(2)}:1 against ${bg}, below ` +
        `${engine.AA_NORMAL_TEXT}:1. Adjust brand.hue/lightness/chroma in ` +
        `packages/product-manifest/src/products/${surface.id}.ts.`
    );
  }
  return { bg, fg };
}

function descriptionOf(worker) {
  const html = readFileSync(join(ROOT, 'workers', worker, 'index.html'), 'utf8');
  const match = /<meta\s+name="description"\s+content="([^"]*)"/i.exec(html);
  if (!match) {
    throw new Error(
      `workers/${worker}/index.html has no <meta name="description">. The web manifest's ` +
        '`description` is taken from it so the two cannot disagree.'
    );
  }
  return match[1];
}

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Everything derivable for one surface without rasterizing: `--check` calls only this, so it never
 * loads sharp.
 */
async function planSurface(engine, surface) {
  const worker = surface.worker;
  const { bg, fg } = brandColors(engine, surface);
  const glyph = await loadIconNode(surface.brand.glyph);

  const svgs = new Map(
    ICON_ASSETS.map((asset) => [
      asset.file,
      renderIconSvg({
        size: asset.size,
        variant: asset.variant,
        glyphRatio: asset.glyphRatio,
        bg,
        fg,
        glyph,
      }),
    ])
  );

  const edgeToEdge = getProduct(surface.id).edgeToEdge === true;
  const webmanifest = renderWebmanifest({
    name: surface.name,
    shortName: surface.brand.shortName,
    description: descriptionOf(surface.worker),
    themeColor: bg,
    backgroundColor: engine.PAGE_BACKGROUND.light,
    // An app that paints its own screen edges leaves the bars it cannot reach to the device.
    systemBars: edgeToEdge ? 'device' : 'manifest',
  });

  const headBlock = renderIconHeadBlock({
    shortName: surface.brand.shortName,
    themeColor: engine.PAGE_BACKGROUND.light,
    edgeToEdge,
  });
  // The ground comes from `PAGE_BACKGROUND`, so this cannot drift from `theme-color.ts`.
  const themeBoot = renderThemeBoot({
    ...getProduct(surface.id).themeStorage,
    darkBackground: engine.PAGE_BACKGROUND.dark,
  });

  return { worker, bg, fg, svgs, webmanifest, headBlock, themeBoot, edgeToEdge };
}

function lockKey(worker, file) {
  return `workers/${worker}/public/${file}`;
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------

async function write() {
  // Loaded only here, so `--check` never loads the native module.
  const { default: sharp } = await import('sharp');
  const engine = await loadEngine();
  const lock = {};
  const previous =
    rerender || !existsSync(LOCK_PATH) ? {} : JSON.parse(readFileSync(LOCK_PATH, 'utf8'));

  for (const surface of iconSurfaces()) {
    const plan = await planSurface(engine, surface);
    const publicDir = join(ROOT, 'workers', plan.worker, 'public');
    mkdirSync(publicDir, { recursive: true });

    const rasterize = async (asset) => {
      const svg = plan.svgs.get(asset.file);
      let pipeline = sharp(Buffer.from(svg, 'utf8'), { density: 384 }).resize(
        asset.size,
        asset.size
      );
      // iOS composites transparency onto black; Android crops a maskable icon's corners.
      if (asset.opaque) pipeline = pipeline.flatten({ background: plan.bg });
      return pipeline.png({ compressionLevel: 9, palette: false }).toBuffer();
    };

    for (const asset of ICON_ASSETS) {
      const svg = plan.svgs.get(asset.file);
      let bytes;

      const path = join(publicDir, asset.file);
      const onDisk = existsSync(path) ? readFileSync(path) : null;
      const current = rasterIsCurrent(
        previous[lockKey(plan.worker, asset.file)],
        sha256(svg),
        onDisk === null ? null : sha256(onDisk)
      );

      if (asset.kind === 'svg') {
        bytes = Buffer.from(svg, 'utf8');
      } else if (current) {
        bytes = onDisk;
      } else if (asset.kind === 'png') {
        bytes = await rasterize(asset);
      } else {
        bytes = Buffer.from(encodeIco([{ size: asset.size, png: await rasterize(asset) }]));
      }

      if (asset.kind === 'png') {
        // `--check` re-verifies these two properties; a wrong one is invisible outside a phone.
        const header = readPngHeader(bytes);
        if (header.width !== asset.size || header.height !== asset.size) {
          throw new Error(
            `${asset.file}: rasterized to ${header.width}x${header.height}, expected ` +
              `${asset.size}x${asset.size}`
          );
        }
        if (asset.opaque && header.colorType !== 2) {
          throw new Error(
            `${asset.file}: must have no alpha channel (PNG colour type 2) but got type ` +
              `${header.colorType}. iOS composites alpha onto black.`
          );
        }
      }

      if (!current) writeFileSync(path, bytes);
      lock[lockKey(plan.worker, asset.file)] = {
        svgSha256: sha256(svg),
        fileSha256: sha256(bytes),
        width: asset.size,
        height: asset.size,
        colorType: asset.kind === 'png' ? readPngHeader(bytes).colorType : null,
      };
    }

    writeFileSync(join(publicDir, WEBMANIFEST_FILE), plan.webmanifest, 'utf8');

    const indexPath = join(ROOT, 'workers', plan.worker, 'index.html');
    const injected = injectIconHeadBlock(readFileSync(indexPath, 'utf8'), plan.headBlock);
    if (injected.outcome !== 'unchanged') writeFileSync(indexPath, injected.html, 'utf8');
    writeFileSync(join(publicDir, 'theme-boot.js'), plan.themeBoot, 'utf8');

    console.info(`  ${plan.worker}: ${ICON_ASSETS.length} icons + manifest (tile ${plan.bg})`);
  }

  writeFileSync(LOCK_PATH, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
  console.info(
    `\nWrote icons for ${iconSurfaces().length} surfaces. Lock: config/app-icons.lock.json`
  );
  console.info('Look at the artwork — a green gate does not mean it reads well at 48px.');
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------

async function verify() {
  const engine = await loadEngine();
  const problems = [];

  // Anti-vacuity floor: an empty traversal must not read as a pass.
  if (iconSurfaces().length === 0) {
    problems.push('no products found in the manifest — this check would pass vacuously');
  }

  let lock = null;
  if (!existsSync(LOCK_PATH)) {
    problems.push('config/app-icons.lock.json is missing');
  } else {
    try {
      lock = JSON.parse(readFileSync(LOCK_PATH, 'utf8'));
    } catch (error) {
      problems.push(
        `config/app-icons.lock.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  for (const surface of iconSurfaces()) {
    const plan = await planSurface(engine, surface);
    const publicDir = join(ROOT, 'workers', plan.worker, 'public');

    for (const asset of ICON_ASSETS) {
      const rel = lockKey(plan.worker, asset.file);
      const path = join(publicDir, asset.file);
      if (!existsSync(path)) {
        problems.push(`${rel} is missing`);
        continue;
      }
      const bytes = readFileSync(path);

      if (asset.kind === 'svg') {
        if (bytes.toString('utf8') !== plan.svgs.get(asset.file)) {
          problems.push(`${rel} is stale`);
        }
        continue;
      }

      if (asset.kind === 'png') {
        let header;
        try {
          header = readPngHeader(bytes);
        } catch (error) {
          problems.push(`${rel} is corrupt: ${error instanceof Error ? error.message : error}`);
          continue;
        }
        if (header.width !== asset.size || header.height !== asset.size) {
          problems.push(
            `${rel} is ${header.width}x${header.height}, expected ${asset.size}x${asset.size}`
          );
        }
        if (asset.opaque && header.colorType !== 2) {
          problems.push(
            `${rel} has an alpha channel (PNG colour type ${header.colorType}); it must be ` +
              'type 2 — iOS composites transparency onto black'
          );
        }
      }

      const entry = lock?.[rel];
      if (!entry) {
        if (lock) problems.push(`${rel} has no entry in config/app-icons.lock.json`);
        continue;
      }
      if (entry.svgSha256 !== sha256(plan.svgs.get(asset.file))) {
        problems.push(`${rel} is stale — the brand it was rendered from has changed`);
      } else if (entry.fileSha256 !== sha256(bytes)) {
        problems.push(`${rel} has been modified since it was generated`);
      }
    }

    const manifestPath = join(publicDir, WEBMANIFEST_FILE);
    if (!existsSync(manifestPath)) {
      problems.push(`workers/${plan.worker}/public/${WEBMANIFEST_FILE} is missing`);
    } else if (readFileSync(manifestPath, 'utf8') !== plan.webmanifest) {
      problems.push(`workers/${plan.worker}/public/${WEBMANIFEST_FILE} is stale`);
    }

    const indexPath = join(ROOT, 'workers', plan.worker, 'index.html');
    const html = readFileSync(indexPath, 'utf8');
    const injected = injectIconHeadBlock(html, plan.headBlock);
    if (injected.outcome === 'inserted') {
      problems.push(`workers/${plan.worker}/index.html is missing the generated app-icon block`);
    } else if (injected.outcome === 'replaced') {
      problems.push(`workers/${plan.worker}/index.html's generated app-icon block is stale`);
    }
    // Translucent status bars leave a band iOS paints black; the hand-written viewport is asserted.
    if (plan.edgeToEdge && !/<meta name="viewport"[^>]*viewport-fit=cover/.test(html)) {
      problems.push(
        `workers/${plan.worker}/index.html's viewport has no viewport-fit=cover, which ` +
          "the product manifest's edgeToEdge needs"
      );
    }

    assertThemeBoot(plan, problems);
  }

  if (problems.length > 0) {
    console.error('App icons are out of date:\n');
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error('\nFix: pnpm run gen:app-icons');
    process.exit(1);
  }
  console.info(`app icons OK (${iconSurfaces().length} surfaces x ${ICON_ASSETS.length} files)`);
}

/**
 * Each app's `public/theme-boot.js` is rendered from its manifest `themeStorage`, so edits show.
 */
function assertThemeBoot(plan, problems) {
  const rel = `workers/${plan.worker}/public/theme-boot.js`;
  const path = join(ROOT, rel);
  if (!existsSync(path)) {
    problems.push(
      `${rel} is missing — without it the app flashes the wrong mode and the wrong ` +
        'status-bar colour on every cold load'
    );
  } else if (readFileSync(path, 'utf8') !== plan.themeBoot) {
    problems.push(
      `${rel} is stale — it no longer matches the product's themeStorage, or ` +
        'PAGE_BACKGROUND.dark in packages/react-ui/src/theme/theme-color.ts'
    );
  }
}

await (check ? verify() : write());
