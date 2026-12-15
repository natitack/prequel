import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describeStale, staleBuiltPackages } from '../dist-freshness.mjs';

/**
 * Pins the stale-`dist` detector: a source file newer than every built file is stale.
 */

const fixtures = mkdtempSync(join(tmpdir(), 'distfresh-'));
const SCRIPT = join(process.cwd(), 'dev', 'dist-freshness.mjs');
const OLD = new Date('2026-01-01T00:00:00Z');
const NEW = new Date('2026-02-01T00:00:00Z');

function file(root, rel, when) {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, 'x\n');
  utimesSync(p, when, when);
}

function tree(name, files, packages = [{ name: '@workers/a', dir: 'a' }]) {
  const root = join(fixtures, name);
  mkdirSync(join(root, 'config'), { recursive: true });
  writeFileSync(
    join(root, 'config', 'product-topology.json'),
    JSON.stringify({ builtPackages: packages })
  );
  for (const [rel, when] of files) file(root, rel, when);
  return root;
}

afterAll(() => {
  rmSync(fixtures, { recursive: true, force: true });
});

describe('staleBuiltPackages', () => {
  it('reports nothing when dist is newer than every source file', () => {
    const root = tree('fresh', [
      ['packages/a/src/index.ts', OLD],
      ['packages/a/dist/index.js', NEW],
    ]);
    expect(staleBuiltPackages(root)).toEqual([]);
  });

  it('names a package whose source is newer than its dist', () => {
    const root = tree('switched', [
      ['packages/a/src/index.ts', OLD],
      ['packages/a/src/deep/changed.ts', NEW],
      ['packages/a/dist/index.js', OLD],
    ]);
    expect(staleBuiltPackages(root)).toEqual([
      {
        name: '@workers/a',
        dir: 'packages/a',
        reason: 'older',
        newest: 'packages/a/src/deep/changed.ts',
      },
    ]);
  });

  it('names a package with no dist at all', () => {
    const root = tree('unbuilt', [['packages/a/src/index.ts', OLD]]);
    expect(staleBuiltPackages(root)).toEqual([
      { name: '@workers/a', dir: 'packages/a', reason: 'missing', newest: null },
    ]);
  });

  it('ignores test files, which the build does not emit', () => {
    const root = tree('tests-edited', [
      ['packages/a/src/index.ts', OLD],
      ['packages/a/src/__tests__/index.test.ts', NEW],
      ['packages/a/src/other.spec.ts', NEW],
      ['packages/a/dist/index.js', OLD],
    ]);
    expect(staleBuiltPackages(root)).toEqual([]);
  });

  it('checks every built package and returns only the stale ones', () => {
    const root = tree(
      'two',
      [
        ['packages/a/src/index.ts', OLD],
        ['packages/a/dist/index.js', NEW],
        ['packages/b/src/index.ts', NEW],
        ['packages/b/dist/index.js', OLD],
      ],
      [
        { name: '@workers/a', dir: 'a' },
        { name: '@workers/b', dir: 'b' },
      ]
    );
    expect(staleBuiltPackages(root).map((p) => p.name)).toEqual(['@workers/b']);
  });

  it('reports nothing when the topology is unreadable', () => {
    const root = join(fixtures, 'no-topology');
    mkdirSync(root, { recursive: true });
    expect(staleBuiltPackages(root)).toEqual([]);
  });
});

describe('describeStale', () => {
  it('is empty for a fresh tree', () => {
    expect(describeStale([])).toBe('');
  });

  it('names each package and the remedy', () => {
    const text = describeStale([
      { name: '@workers/a', dir: 'packages/a', reason: 'older', newest: 'packages/a/src/x.ts' },
      { name: '@workers/b', dir: 'packages/b', reason: 'missing', newest: null },
    ]);
    expect(text).toContain('@workers/a (packages/a/src/x.ts is newer)');
    expect(text).toContain('@workers/b (no dist)');
    expect(text).toContain('pnpm run worktree:init');
  });
});

describe('dist-freshness CLI', () => {
  it('prints the warning for a stale tree and exits 0', () => {
    const root = tree('cli-stale', [
      ['packages/a/src/index.ts', NEW],
      ['packages/a/dist/index.js', OLD],
    ]);
    const r = spawnSync('node', [SCRIPT, root], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('@workers/a');
  });

  it('prints nothing for a fresh tree', () => {
    const root = tree('cli-fresh', [
      ['packages/a/src/index.ts', OLD],
      ['packages/a/dist/index.js', NEW],
    ]);
    const r = spawnSync('node', [SCRIPT, root], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
  });
});
