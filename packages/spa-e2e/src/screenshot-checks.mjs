/**
 * Checks that make a screenshot run fail loudly. `runScreenshots` catches a surface's error and
 * carries on, so a clean exit proves nothing. Three checks close that: a probe that throws before a
 * wrong PNG is written, the completeness of the file set, and the distinctness of the files.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** A PNG under this many bytes is a blank render at the kit's 2× viewports. */
export const MIN_SCREENSHOT_BYTES = 8000;

export function screenshotName(surface, viewport, theme = '') {
  return `${surface}-${viewport}${theme ? `-${theme}` : ''}.png`;
}

/**
 * Every file name a run is expected to write, narrowed by `only` as `runScreenshots` narrows it.
 */
export function expectedScreenshots({ surfaces, viewports, themes = [{ name: '' }], only = '' }) {
  const names = [];
  for (const surface of surfaces) {
    if (only && !surface.name.includes(only)) continue;
    for (const viewport of Object.keys(viewports)) {
      for (const theme of themes) names.push(screenshotName(surface.name, viewport, theme.name));
    }
  }
  return names;
}

const baseName = (file) => path.basename(file);

export function findMissingScreenshots(expected, written, nameOf = baseName) {
  const got = new Set(written.map((file) => nameOf(file)));
  return [...new Set(expected)]
    .filter((name) => !got.has(name))
    .map((name) => `missing ${name} — its settle() or probe threw; see the ✗ line above`);
}

/** Problems for files too small to be a picture, or byte-for-byte copies of another. */
export function findDuplicateOrBlankScreenshots(
  files,
  {
    minBytes = MIN_SCREENSHOT_BYTES,
    distinct = true,
    readFile = fs.readFileSync,
    nameOf = baseName,
  } = {}
) {
  const problems = [];
  const bySha = new Map();
  for (const file of files) {
    const bytes = readFile(file);
    const name = nameOf(file);
    if (bytes.length < minBytes) problems.push(`${name} is ${bytes.length}B — blank?`);
    if (!distinct) continue;
    const sha = createHash('sha1').update(bytes).digest('hex');
    const seen = bySha.get(sha);
    if (seen) problems.push(`${name} is byte-identical to ${nameOf(seen)}`);
    else bySha.set(sha, file);
  }
  return problems;
}

/**
 * Gathers one harness's runs and says whether they can be believed. `nameOf` turns a written path
 * into the name `expect` was given, its base name by default.
 */
export function createShotReport({ label = 'API', ...fileChecks } = {}) {
  const expected = [];
  const written = [];
  const unmatchedLists = [];
  const extra = [];

  const problems = () => {
    const unmatched = [...new Set(unmatchedLists.flat())];
    return [
      ...extra,
      ...findMissingScreenshots(expected, written, fileChecks.nameOf),
      ...findDuplicateOrBlankScreenshots(written, fileChecks),
      ...(unmatched.length > 0 ? [`unmocked ${label} paths: ${unmatched.join(', ')}`] : []),
    ];
  };

  return {
    expect: (names) => void expected.push(...names),
    wrote: (file) => void written.push(file),
    unmatched: (list) => void unmatchedLists.push(list),
    problem: (text) => void extra.push(text),
    written: () => [...written],
    problems,
    /** Prints the verdict, exits 1 on any problem, and returns the problems. */
    finish({ exit = process.exit, log = console.log, error = console.error } = {}) {
      const found = problems();
      if (found.length > 0) {
        error('\n[shots] FAILED — the screenshots do not show what they claim:');
        for (const problem of found) error(`  • ${problem}`);
        exit(1);
      } else {
        const distinct = fileChecks.distinct === false ? '' : ' and distinct';
        log(`[shots] ${written.length} screenshots, all present${distinct}.`);
      }
      return found;
    },
  };
}

/**
 * Problems that make a PNG a lie, measured inside the page. It is serialised into the browser,
 * so it closes over nothing. Returns one string per problem.
 */
export function findCommonProblems({
  loading = true,
  busy = false,
  overflow = false,
  overlays = false,
  touchTargets = null,
} = {}) {
  const bad = [];
  if (
    loading &&
    document.querySelector('[role="status"][aria-label="Loading"], [data-loading-state]')
  ) {
    bad.push('still loading');
  }
  if (busy && document.querySelector('[aria-busy="true"]')) bad.push('a skeleton is still showing');

  const root = document.documentElement;
  if (overflow && root.scrollWidth > root.clientWidth) {
    bad.push(`the page scrolls sideways: ${root.scrollWidth}px in ${root.clientWidth}px`);
  }

  const name = (el) =>
    (el.getAttribute('aria-label') ?? el.textContent ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
  const drawn = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };

  if (overlays) {
    // Something that floats must float on the screen, not half off its edge.
    for (const el of document.querySelectorAll(
      '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
    )) {
      if (!drawn(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.left < -1 || box.right > innerWidth + 1) {
        bad.push(`${el.getAttribute('role')} "${name(el)}" leaves the screen sideways`);
      }
    }
  }

  if (touchTargets && innerWidth < touchTargets.below) {
    const hidden = ['[aria-hidden="true"]', '[inert]', touchTargets.exempt]
      .filter(Boolean)
      .join(', ');
    const controls = document.querySelectorAll(
      'button, a[href], input, textarea, select, [role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]'
    );
    for (const el of controls) {
      // A skip link is drawn only once it is focused.
      if (!drawn(el) || el.closest(hidden) || el.classList.contains('sr-only')) continue;
      const box = el.getBoundingClientRect();
      if (box.height < 43.5 || box.width < 43.5) {
        bad.push(`"${name(el)}" is a ${Math.round(box.width)}×${Math.round(box.height)}px target`);
      }
    }
  }
  return bad;
}

/** {@link findCommonProblems}, run in `page`. Compose it into a `probe` with an app's own. */
export function commonProblems(page, options = {}) {
  return page.evaluate(findCommonProblems, options);
}
