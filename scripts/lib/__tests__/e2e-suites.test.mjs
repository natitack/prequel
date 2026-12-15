import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { E2E_TASK, browserSuites, runSuites, suitesFor } from '../e2e-suites.mjs';

describe('browserSuites', () => {
  const root = mkdtempSync(join(tmpdir(), 'e2e-suites-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const worker = (dir, scripts) => {
    mkdirSync(join(root, 'workers', dir), { recursive: true });
    if (scripts) {
      writeFileSync(join(root, 'workers', dir, 'package.json'), JSON.stringify({ scripts }));
    }
  };
  worker('b-app-worker', { [E2E_TASK]: 'playwright test' });
  worker('a-app-worker', { [E2E_TASK]: 'playwright test' });
  worker('api-worker', { test: 'vitest run' });
  worker('no-manifest', null);

  it('finds every worker that declares test:e2e, in directory order', () => {
    expect(browserSuites(root)).toEqual([
      { worker: 'a-app-worker', dir: 'workers/a-app-worker' },
      { worker: 'b-app-worker', dir: 'workers/b-app-worker' },
    ]);
  });
});

describe('suitesFor', () => {
  const suites = [
    { worker: 'a', dir: 'workers/a' },
    { worker: 'b', dir: 'workers/b' },
  ];

  it('runs every suite with no argument, after the `--` pnpm passes through', () => {
    expect(suitesFor(suites, [])).toEqual(suites);
    expect(suitesFor(suites, ['--'])).toEqual(suites);
  });

  it('narrows to one worker, and names the suites when it has none', () => {
    expect(suitesFor(suites, ['--worker', 'b'])).toEqual([suites[1]]);
    expect(() => suitesFor(suites, ['--worker', 'c'])).toThrow(/The suites are: a, b/);
    expect(() => suitesFor(suites, ['--shard', '1/2'])).toThrow(/usage/);
  });
});

describe('runSuites', () => {
  it('runs every suite and names each that failed', () => {
    const ran = [];
    const result = runSuites(
      [{ worker: 'a' }, { worker: 'b' }, { worker: 'c' }],
      ({ worker }) => (ran.push(worker), worker === 'b' ? 1 : 0)
    );
    expect(ran).toEqual(['a', 'b', 'c']);
    expect(result).toEqual({ code: 1, lines: ['❌ 1 of 3 browser suites failed: b'] });
  });

  it('passes when every suite passes', () => {
    expect(runSuites([{ worker: 'a' }], () => 0)).toEqual({
      code: 0,
      lines: ['✅ 1 browser suite(s) passed.'],
    });
  });
});
