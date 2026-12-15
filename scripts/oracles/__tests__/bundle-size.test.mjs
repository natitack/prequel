/**
 * check-bundle-size.sh against throwaway workers: an assets-only worker (a
 * static site, no `main`) is skipped with a line saying why, and a worker with a
 * `main` is still measured. `npx` is stubbed to fail, so "measured" shows as an
 * attempted dry-run and nothing reaches the network or a real wrangler.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'check-bundle-size.sh');
const roots = [];

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** Run the script over `workers/<name>/wrangler.toml` files holding `tomls`. */
function run(tomls, { npx = '#!/bin/sh\necho "stub npx: $*" >&2\nexit 1\n', env = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'bundle-size-test-'));
  roots.push(root);
  for (const [name, toml] of Object.entries(tomls)) {
    mkdirSync(join(root, 'workers', name), { recursive: true });
    writeFileSync(join(root, 'workers', name, 'wrangler.toml'), toml);
  }
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'npx'), npx);
  chmodSync(join(bin, 'npx'), 0o755);
  return spawnSync('bash', [SCRIPT], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      BUNDLE_SIZE_WORKERS: Object.keys(tomls).join(' '),
      PROBE_DIR: root,
      ...env,
    },
  });
}

/**
 * An `npx` that appends `start` and `end` to one file around a short sleep, so
 * the most dry-runs alive at once can be read back from the order of the lines.
 */
const SLOW_NPX =
  '#!/bin/sh\necho start >> "$PROBE_DIR/events"\nsleep 0.3\necho end >> "$PROBE_DIR/events"\nexit 1\n';

function mostAtOnce(root) {
  let alive = 0;
  let most = 0;
  for (const line of readFileSync(join(root, 'events'), 'utf8').trim().split('\n')) {
    alive += line === 'start' ? 1 : -1;
    most = Math.max(most, alive);
  }
  return most;
}

const MEASURED = (name) =>
  `name = "${name}"\nmain = "src/index.ts"\ncompatibility_date = "2024-12-01"\n`;
const SIX = Object.fromEntries(
  ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => [`${n}-worker`, MEASURED(n)])
);

const SITE = `name = "blog"
compatibility_date = "2024-12-01"

[assets]
directory = "./dist"
not_found_handling = "404-page"
`;

describe('check-bundle-size.sh', () => {
  it('skips an assets-only worker, saying why, instead of failing on "no JS bundle"', () => {
    const result = run({ 'blog-worker': SITE });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('blog-worker: assets-only (no `main`) — no script to measure');
  });

  it('still measures a worker that declares a main', () => {
    const result = run({
      'api-worker': `name = "api"\nmain = "src/index.ts"\ncompatibility_date = "2024-12-01"\n`,
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('api-worker: wrangler dry-run failed');
  });

  it('reads main from the top-level block only, where wrangler reads it', () => {
    // A `main` key inside a later table is not the worker's entry point.
    const result = run({ 'blog-worker': `${SITE}\n[vars]\nmain = "not-an-entry"\n` });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('assets-only');
  });

  it('runs no more dry-runs at once than BUNDLE_SIZE_JOBS, and still reports every worker', () => {
    const result = run(SIX, { npx: SLOW_NPX, env: { BUNDLE_SIZE_JOBS: '2' } });
    expect(result.status).toBe(1);
    expect(mostAtOnce(roots.at(-1))).toBe(2);
    for (const name of Object.keys(SIX)) {
      expect(result.stdout).toContain(`${name}: wrangler dry-run failed`);
    }
  });

  it('bounds the dry-runs when BUNDLE_SIZE_JOBS is not set', () => {
    run(SIX, { npx: SLOW_NPX, env: { BUNDLE_SIZE_JOBS: '' } });
    expect(mostAtOnce(roots.at(-1))).toBeLessThan(6);
  });

  it('keeps each bundle under BUNDLE_SIZE_KEEP when asked, and nothing otherwise', () => {
    // An `npx` that writes the bundle wrangler would, at the `--outdir` it is given.
    const npx =
      '#!/bin/sh\nwhile [ "$1" != "--outdir" ]; do shift; done\nmkdir -p "$2"\necho "export default {}" > "$2/index.js"\n';
    const keep = mkdtempSync(join(tmpdir(), 'bundle-size-keep-'));
    roots.push(keep);
    const kept = run({ 'a-worker': MEASURED('a') }, { npx, env: { BUNDLE_SIZE_KEEP: keep } });
    expect(kept.status, kept.stdout + kept.stderr).toBe(0);
    expect(kept.stdout).toContain('✅ a-worker');
    expect(readFileSync(join(keep, 'a-worker', 'index.js'), 'utf8')).toContain('export default');
    expect(run({ 'a-worker': MEASURED('a') }, { npx }).status).toBe(0);
  });

  it('refuses a BUNDLE_SIZE_JOBS that is not a positive integer', () => {
    const result = run(SIX, { env: { BUNDLE_SIZE_JOBS: '0' } });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('BUNDLE_SIZE_JOBS');
  });
});
