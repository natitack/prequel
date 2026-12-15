import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { COMPONENT_NAMES, SCREEN_NAMES, loadPreview, type LoadedPreview } from '../src/registry';

/**
 * The lab's corpus, checked without a browser: properties of the files, not their geometry.
 * Geometry (tap targets, overflow, landmarks, console) is checked by `audit.mjs`, on demand.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LAB = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(LAB, '../..');

/** Names starting with `_` are infrastructure, excluded by the lab's nav and `shots.mjs`. */
const filesIn = (dir: string): string[] =>
  readdirSync(path.join(LAB, dir))
    .filter((file) => file.endsWith('.tsx') && !file.startsWith('_'))
    .map((file) => file.replace(/\.tsx$/, ''))
    .sort((a, b) => a.localeCompare(b));

const previewFiles = filesIn('previews');
const screenFiles = filesIn('screens');
const subjects = [...COMPONENT_NAMES, ...SCREEN_NAMES];

/**
 * Suppression keys `audit.mjs` honours, read from its source, so a renamed flag fails here.
 * Both the `skip` and `skipped` spellings count, since the console rule uses the second.
 */
const honouredChecks = new Set(
  [
    ...readFileSync(path.join(LAB, 'audit.mjs'), 'utf8').matchAll(/\bskip(?:ped)?\.([a-z]+)\b/g),
  ].map((m) => m[1])
);

/**
 * Loaded one at a time: `vmThreads` races concurrent imports that share a dependency in its linker.
 */
const loaded = new Map<string, LoadedPreview>();

beforeAll(async () => {
  for (const name of subjects) {
    const preview = await loadPreview(name);
    if (preview) loaded.set(name, preview);
  }
}, 300_000);

/** The subject as loaded, or a failure naming it rather than a null dereference. */
const preview = (name: string): LoadedPreview => {
  const found = loaded.get(name);
  expect(found, `loadPreview(${name}) returned null — no preview module matched`).toBeDefined();
  return found!;
};

describe('the corpus is non-empty, so nothing below can pass vacuously', () => {
  it('finds previews and screens on disk', () => {
    expect(previewFiles.length).toBeGreaterThan(30);
    expect(screenFiles.length).toBeGreaterThan(0);
  });

  it('reads a non-empty set of suppression keys out of audit.mjs', () => {
    // A broken regex fails every `unknown suppression` check, so the floor is stated here.
    expect(honouredChecks.size).toBeGreaterThan(0);
    expect([...honouredChecks].sort()).toContain('tap');
  });
});

describe('registry integrity — every subject the lab lists actually loads', () => {
  it('the glob-derived registry matches the directory, in both directions', () => {
    // Two independent views of one set (`import.meta.glob` and `readdirSync`) must agree.
    expect([...COMPONENT_NAMES]).toEqual(previewFiles);
    expect([...SCREEN_NAMES]).toEqual(screenFiles);
  });

  it.each(subjects)('%s parses and exports at least one story', (name) => {
    const { stories } = preview(name);
    // A preview with `export const meta` and no component renders an empty story bar, unnoticed.
    expect(stories.length, `${name} exports no story component`).toBeGreaterThan(0);
    for (const story of stories) {
      expect(typeof story.Component, `${name}.${story.name} is not a component`).toBe('function');
      expect(story.name).toMatch(/^[A-Z]/);
    }
  });

  it('puts the primary story first, which is the one shots.mjs captures', () => {
    for (const name of subjects) {
      const { meta, stories } = preview(name);
      const primary = meta.primaryStory ?? 'Default';
      // Ordering is asserted only where the named primary exists; `loadPreview` sorts instead.
      if (stories.some((s) => s.name === primary)) {
        expect(stories[0].name, `${name}: primary story is not first`).toBe(primary);
      }
    }
  });

  it('answers null for a name no module provides', async () => {
    expect(await loadPreview('NoSuchSubjectExists')).toBeNull();
  });
});

describe('the TimeZoneSetting long-zone story renders the capped trigger', () => {
  const longZone = 'America/Argentina/ComodRivadavia';

  it('registers a LongZone story beside the default TimeZoneSetting preview', () => {
    const { stories } = preview('TimeZoneSetting');
    expect(
      stories.map((story) => story.name),
      'TimeZoneSetting has no LongZone story'
    ).toContain('LongZone');
  });

  it('renders the long-zone story with the trigger cap in its markup', async () => {
    const previewModule = await loadPreview('TimeZoneSetting');
    expect(previewModule, 'no TimeZoneSetting preview module').not.toBeNull();
    const story = previewModule!.stories.find((story) => story.name === 'LongZone');
    expect(story, 'no LongZone story to render').toBeDefined();
    const html = renderToString(createElement(story!.Component));
    expect(typeof html).toBe('string');
    expect(html).toContain('max-w-72');
    expect(html).toContain(longZone.replace(/"/g, '&quot;'));
  });
});

describe('the DataTable inline-links story renders an inline link cell', () => {
  it('registers an InlineLinks story beside the default DataTable preview', () => {
    const { stories } = preview('DataTable');
    expect(
      stories.map((story) => story.name),
      'DataTable has no InlineLinks story'
    ).toContain('InlineLinks');
  });

  it('renders the inline-links story with the inline TextLink classes in its markup', async () => {
    const previewModule = await loadPreview('DataTable');
    expect(previewModule, 'no DataTable preview module').not.toBeNull();
    const story = previewModule!.stories.find((story) => story.name === 'InlineLinks');
    expect(story, 'no InlineLinks story to render').toBeDefined();
    const html = renderToString(createElement(story!.Component));
    expect(typeof html).toBe('string');
    expect(html).toContain('underline-offset-2');
    expect(html).toContain('inline');
  });
});

describe('meta.audit — the suppression ledger', () => {
  it('every suppression names a check audit.mjs honours, with a real reason', () => {
    let suppressions = 0;
    for (const name of subjects) {
      const ledger = preview(name).meta.audit;
      if (!ledger) continue;
      for (const [check, reason] of Object.entries(ledger)) {
        suppressions += 1;
        expect(
          honouredChecks.has(check),
          `${name}: meta.audit.${check} suppresses a check audit.mjs does not run — ` +
            `it honours ${[...honouredChecks].sort().join(', ')}`
        ).toBe(true);
        // An empty string satisfies the type; a required reason must be non-empty to mean anything.
        expect(typeof reason, `${name}: meta.audit.${check} has no reason`).toBe('string');
        expect(
          (reason as string).trim().length,
          `${name}: meta.audit.${check} carries no usable reason (${JSON.stringify(reason)})`
        ).toBeGreaterThan(15);
      }
    }
    // A ledger check with no entries proves nothing, so one must exist.
    expect(
      suppressions,
      'no preview declares meta.audit — the ledger check ran on nothing'
    ).toBeGreaterThan(0);
  });

  it('survives the JSON round trip Stage.tsx and audit.mjs make it take', () => {
    // A reason that does not survive `Stage`'s DOM round trip silently un-suppresses its check.
    for (const name of subjects) {
      const ledger = preview(name).meta.audit;
      if (!ledger) continue;
      expect(JSON.parse(JSON.stringify(ledger)), `${name}: meta.audit does not round-trip`).toEqual(
        ledger
      );
    }
  });
});

describe('consistency with preview-coverage:check', () => {
  /**
   * The oracle's expected set comes from its own run, not from a copy of its parser.
   */
  interface Report {
    expected?: number;
    previews?: number;
    problems: { kind: string; name: string; detail?: string }[];
  }

  // The oracle exits 1 on findings yet still prints its report, so a non-zero exit is an answer.
  const run = (): Report => {
    const args = [path.join(REPO_ROOT, 'scripts/oracles/check-preview-coverage.mjs'), '--json'];
    try {
      return JSON.parse(execFileSync('node', args, { cwd: REPO_ROOT, encoding: 'utf8' }));
    } catch (error) {
      const stdout = (error as { stdout?: string }).stdout;
      if (typeof stdout !== 'string' || stdout.trim() === '') throw error;
      return JSON.parse(stdout);
    }
  };

  const report = run();

  it('the lab covers every component react-ui exports, and orphans none', () => {
    expect(report.problems).toEqual([]);
  });

  it('the oracle and the lab are looking at the same corpus', () => {
    expect(report.expected).toBeGreaterThan(0);
    // The oracle passing is evidence about the lab only if the set it walked is the lab's set.
    expect(report.previews).toBe(COMPONENT_NAMES.length);
  });
});
