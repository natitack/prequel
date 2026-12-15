#!/usr/bin/env node
/**
 * Captures every component and screen, light and dark, as PNGs from `preview.html` URLs.
 * Not a pixel-diff suite: layout differs legitimately, so the PNGs are for a person to look at.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createShotReport,
  defaultOut,
  openBrowser,
  parseScreenshotArgs,
  recycling,
  runScreenshots,
  VIEWPORTS,
} from '@workers/spa-e2e';
import { labSubjects, settleStage } from './src/lab-subjects.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODES = ['light', 'dark'];

const { base, out, only } = parseScreenshotArgs(process.argv.slice(2), {
  base: 'http://localhost:5199',
  out: defaultOut(import.meta.url),
  only: '',
});
const dryRun = process.argv.includes('--dry-run');

/** The mode rides in the URL, which the lab reads without persisting it. */
const surfaces = labSubjects(HERE).flatMap((name) =>
  MODES.map((mode) => ({
    name: `${name}-${mode}`,
    path: `/preview.html?c=${encodeURIComponent(name)}&mode=${mode}`,
    fullPage: true,
  }))
);
const selected = surfaces.filter((s) => !only || s.name.includes(only));

const settle = (page, surface) => settleStage(page, surface.name);

// A no-op, required by the runner: the lab has no backend, so there is nothing to mock.
const installMocks = async () => {};

/** Surfaces per browser context: a walk of the whole lab outlasts one context's sockets. */
const CONTEXT_EVERY = 24;

if (dryRun) {
  // The capture-free half, so the URL list can be checked where `page.screenshot()` cannot run.
  const browser = await openBrowser();
  const pages = recycling(async () => {
    const context = await browser.newContext({ viewport: VIEWPORTS.desktop });
    return context.newPage();
  }, CONTEXT_EVERY);
  let ok = 0;
  const failed = [];
  for (const surface of selected) {
    const page = await pages.page();
    try {
      await page.goto(base + surface.path, { waitUntil: 'domcontentloaded' });
      await settle(page, surface);
      ok++;
    } catch (error) {
      failed.push(`${surface.name}: ${error.message.split('\n')[0]}`);
    }
  }
  await pages.close();
  await browser.close();
  console.log(`[shots] dry run: ${ok}/${selected.length} surfaces reached a clean stage`);
  for (const failure of failed) console.log(`[shots]   ✗ ${failure}`);
  process.exit(failed.length ? 1 : 0);
}

// Identical PNGs are legitimate: a preview that owns the theme draws both modes alike.
const report = createShotReport({ label: 'lab', distinct: false });
await runScreenshots({
  base,
  out,
  surfaces: selected,
  installMocks,
  settle,
  report,
  contextEvery: CONTEXT_EVERY,
});

// A browser that captures nothing fails every surface alike, which points at the environment.
if (selected.length > 0 && report.written().length === 0) {
  report.problem(
    'every capture failed: screenshot capture is broken in this environment rather than in ' +
      'the lab; see lab/ui/README.md'
  );
}
report.finish();
