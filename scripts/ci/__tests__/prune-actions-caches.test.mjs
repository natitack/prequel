/**
 * prune-actions-caches.sh, against a `PRUNE_CACHES_FIXTURE`, so no network is touched.
 *
 * Longest-prefix bucketing is the subtle part: `turbo-` is a prefix of `turbo-v1-`, so a naive
 * walk files every v1 entry under the generic bucket and deletes the wrong ones, with no error.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';

const TMP = mkdtempSync(join(tmpdir(), 'prune-caches-test-'));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

/** A generic and a versioned save key, the shape that makes longest-prefix bucketing matter. */
const GENERIC = 'turbo-';
const SAVED = 'turbo-v2-';
const STALE = 'turbo-v0-';

// The script derives its prefixes from the workflows beside it, so it runs from a fixture tree.
const TREE = join(TMP, 'tree');
const SUT = join(TREE, 'scripts', 'ci', 'prune-actions-caches.sh');
mkdirSync(join(TREE, 'scripts', 'ci'), { recursive: true });
mkdirSync(join(TREE, '.github', 'workflows'), { recursive: true });
mkdirSync(join(TREE, '.github', 'actions'), { recursive: true });
copyFileSync(join(REPO_ROOT, 'scripts', 'ci', 'prune-actions-caches.sh'), SUT);
writeFileSync(
  join(TREE, '.github', 'workflows', 'build.yml'),
  [
    'jobs:',
    '  build:',
    '    steps:',
    '      - uses: actions/cache/restore@v4',
    '        with:',
    `          key: ${GENERIC}\${{ runner.os }}`,
    '      - uses: actions/cache/save@v4',
    '        with:',
    `          key: ${SAVED}\${{ runner.os }}-\${{ github.sha }}`,
    '',
  ].join('\n')
);

/** One cache entry; a higher `day` is a later `created` timestamp. */
const entry = (key, id, day, mb) => ({
  key,
  id,
  ref: 'refs/heads/main',
  size: mb * 1_048_576,
  created: `2026-08-${String(day).padStart(2, '0')}T00:00:00Z`,
});

/** Runs the pruner over `entries`; returns its combined output. */
function prune(name, entries, ...args) {
  const fixture = join(TMP, `${name}.json`);
  writeFileSync(fixture, JSON.stringify(entries));
  const r = spawnSync('bash', [SUT, ...args], {
    encoding: 'utf8',
    env: { ...process.env, PRUNE_CACHES_FIXTURE: fixture, GITHUB_REPOSITORY: 'fixture/fixture' },
  });
  return `${r.stdout}${r.stderr}`;
}

/** The pruner's own summary line for a bucket. */
const bucket = (prefix, n) => `${prefix.padEnd(34)} ${String(n).padStart(2)} entries`;

// Three entries per prefix: a broken longest-prefix rule would delete the newest live one.
const BUCKETS = [
  entry(`${STALE}Linux-X64-main-aaa`, 1, 1, 100),
  entry(`${STALE}Linux-X64-main-bbb`, 2, 2, 100),
  entry(`${STALE}Linux-X64-main-ccc`, 3, 3, 100),
  entry(`${SAVED}Linux-X64-main-aaa`, 4, 1, 100),
  entry(`${SAVED}Linux-X64-main-bbb`, 5, 2, 100),
  entry(`${SAVED}Linux-X64-main-ccc`, 6, 3, 100),
];

describe('prune-actions-caches: longest-prefix bucketing', () => {
  const out = prune('buckets', BUCKETS);

  it('the generic turbo bucket sees exactly 3', () => {
    expect(out).toContain(bucket(GENERIC, 3));
  });
  it('the saved turbo bucket sees exactly 3', () => {
    expect(out).toContain(bucket(SAVED, 3));
  });
  it('the oldest generic entry is pruned', () => {
    expect(out).toContain(`${STALE}Linux-X64-main-aaa`);
  });
  it('the oldest saved entry is pruned', () => {
    expect(out).toContain(`${SAVED}Linux-X64-main-aaa`);
  });
  it('the newest saved entry is not pruned', () => {
    expect(out).not.toContain(`${SAVED}Linux-X64-main-ccc`);
  });
  it('the newest generic entry is not pruned', () => {
    expect(out).not.toContain(`${STALE}Linux-X64-main-ccc`);
  });
});

describe('prune-actions-caches: keeps the newest by created, whatever the listing order', () => {
  const out = prune('recency', [
    entry('node-cache-Linux-x64-pnpm-new', 1, 9, 100),
    entry('node-cache-Linux-x64-pnpm-old', 2, 1, 100),
    entry('node-cache-Linux-x64-pnpm-mid', 3, 5, 100),
  ]);

  it('the oldest is pruned', () => {
    expect(out).toContain('node-cache-Linux-x64-pnpm-old');
  });
  it('the newest is kept', () => {
    expect(out).not.toContain('node-cache-Linux-x64-pnpm-new');
  });
  it('the second-newest is kept', () => {
    expect(out).not.toContain('node-cache-Linux-x64-pnpm-mid');
  });
});

describe('prune-actions-caches: what it leaves alone', () => {
  it('a prefix at or below --keep reports nothing to prune', () => {
    const out = prune('under', [
      entry(`${SAVED}Linux-X64-main-aaa`, 1, 1, 100),
      entry(`${SAVED}Linux-X64-main-bbb`, 2, 2, 100),
    ]);
    expect(out).toContain('nothing to prune.');
  });

  // A key matching no derived prefix survives, however many there are.
  const unmanaged = prune(
    'unmanaged',
    ['aaa', 'bbb', 'ccc', 'ddd'].map((s, i) =>
      entry(`some-other-tool-cache-${s}`, i + 1, i + 1, 100)
    )
  );
  it('unmanaged prefixes: nothing is pruned', () => {
    expect(unmanaged).toContain('nothing to prune.');
  });
  it('unmanaged prefixes: the key is untouched', () => {
    expect(unmanaged).not.toContain('some-other-tool-cache-aaa');
  });
});

describe('prune-actions-caches: --keep', () => {
  it('--keep 1 also prunes the second-newest generic entry', () => {
    expect(prune('keep1', BUCKETS, '--keep', '1')).toContain(`${STALE}Linux-X64-main-bbb`);
  });
  it('--keep 0 is refused', () => {
    expect(prune('keep0', BUCKETS, '--keep', '0')).toContain('must be at least 1');
  });
});

describe('prune-actions-caches: prefix derivation', () => {
  const out = prune('derive', BUCKETS);

  it('derives the turbo prefix from the workflows', () => {
    expect(out).toContain(SAVED);
  });
  it('derives node-cache-, which setup-node mints', () => {
    expect(out).toContain('node-cache-');
  });
});
