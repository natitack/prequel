/**
 * Shared route-mocked screenshot runner for the SPA apps: a real Chromium against an app's Vite dev
 * server, with auth and app data mocked at the browser boundary. The app supplies surfaces and
 * mocks.
 */

import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expectedScreenshots, screenshotName } from './screenshot-checks.mjs';

/** Mobile (375) + desktop (1280) at 2× — the shared default viewport set. */
export const VIEWPORTS = {
  mobile: { width: 375, height: 812 },
  desktop: { width: 1280, height: 900 },
};

export function defaultOut(importMetaUrl, sub = '.screenshots') {
  return path.join(path.dirname(fileURLToPath(importMetaUrl)), sub);
}

/** Parses `--base`, `--out` and `--only` from argv, falling back to per-harness defaults. */
export function parseScreenshotArgs(argv, defaults = {}) {
  const arg = (name, fallback) => {
    const i = argv.indexOf(`--${name}`);
    return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
  };
  return {
    base: arg('base', defaults.base),
    out: arg('out', defaults.out),
    only: arg('only', defaults.only ?? ''),
  };
}

/** The Chromium at `env.PLAYWRIGHT_CDP_ENDPOINT` when it is set, else a locally launched one. */
export function openBrowser(env = process.env) {
  // A local `chromium.launch()` never composites a frame in some devcontainers, so frame capture
  // hangs. A `--network host` Chromium container (`screenshot-chrome.sh`) serves capture instead.
  const endpoint = env.PLAYWRIGHT_CDP_ENDPOINT;
  return endpoint ? chromium.connectOverCDP(endpoint) : chromium.launch();
}

/**
 * Hands out `open()`'s page `every` times, then closes its context and opens another: a
 * long-lived page runs out of sockets. Each page owns its context, and none opens until asked.
 */
export function recycling(open, every = Infinity) {
  let current = null;
  let served = 0;
  return {
    async page() {
      if (current && served >= every) {
        await current.context().close();
        current = null;
      }
      if (!current) {
        current = await open();
        served = 0;
      }
      served += 1;
      return current;
    },
    async close() {
      const last = current;
      current = null;
      if (last) await last.context().close();
    },
  };
}

/**
 * Captures a PNG per viewport, theme and surface. A surface whose `settle` or `probe` throws is
 * logged and skipped, not written; pass a `report` to fail the run for that. `contextEvery` caps
 * the surfaces one browser context serves.
 */
export async function runScreenshots({
  base,
  out,
  only = '',
  surfaces,
  viewports = VIEWPORTS,
  installMocks,
  settle,
  probe,
  waitForFonts = true,
  themes = [{ name: '' }],
  report,
  contextEvery = Infinity,
}) {
  fs.mkdirSync(out, { recursive: true });
  const log = (...a) => console.log('[shots]', ...a);
  const written = [];
  const record = (file) => {
    written.push(file);
    report?.wrote(file);
  };
  report?.expect(expectedScreenshots({ surfaces, viewports, themes, only }));
  const browser = await openBrowser();
  try {
    for (const [vp, size] of Object.entries(viewports)) {
      for (const theme of themes) {
        const pages = recycling(async () => {
          const context = await browser.newContext({
            viewport: size,
            deviceScaleFactor: 2,
            reducedMotion: 'reduce',
          });
          if (theme.initScript) await context.addInitScript(theme.initScript);
          const page = await context.newPage();
          page.on('pageerror', (e) => log(`PAGEERROR ${vp}:`, e.message));
          await installMocks(page, { theme });
          return page;
        }, contextEvery);
        for (const s of surfaces) {
          if (only && !s.name.includes(only)) continue;
          const page = await pages.page();
          const label = screenshotName(s.name, vp, theme.name).slice(0, -'.png'.length);
          const shot = {
            viewport: vp,
            size,
            theme,
            capture: async (suffix, { fullPage = false } = {}) => {
              const file = path.join(out, screenshotName(`${s.name}-${suffix}`, vp, theme.name));
              await page.screenshot({ path: file, fullPage });
              record(file);
            },
          };
          try {
            await page.goto(base + s.path, { waitUntil: 'domcontentloaded' });
            if (waitForFonts) await page.evaluate(() => document.fonts.ready).catch(() => {});
            if (settle) await settle(page, s, shot);
            else await page.waitForTimeout(500);
            const bad = probe ? await probe(page, s, shot) : [];
            if (bad.length > 0) throw new Error(`@${size.width}: ${bad.join('; ')}`);
            const file = path.join(out, `${label}.png`);
            await page.screenshot({ path: file, fullPage: !!s.fullPage });
            record(file);
            log(`✓ ${label}`);
          } catch (e) {
            log(`✗ ${label}:`, e.message);
          }
        }
        await pages.close();
      }
    }
  } finally {
    await browser.close();
  }
  log('DONE →', out);
  return written;
}
