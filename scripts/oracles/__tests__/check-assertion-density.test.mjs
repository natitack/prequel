import { afterAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { REPO, fixtureTrees, run, write } from './oracle-fixture.mjs';

/** A soft gate: the script exits 0 whatever it finds, so a test reads its warnings. */
const ORACLE = join(REPO, 'scripts/oracles/check-assertion-density.sh');
const trees = fixtureTrees('assertion-density');
afterAll(trees.cleanup);

// The oracle counts lines matching `expect(` and `it(`, so each sits on its own.
const DENSE = "it('a', () => {\n  expect(1).toBe(1);\n  expect(2).toBe(2);\n});\n";
const THIN = "it('a', () => {\n  work();\n});\nit('b', () => {\n  expect(1).toBe(1);\n});\n";

function density(files, env = {}) {
  const root = trees.tree();
  for (const [rel, text] of Object.entries(files)) write(root, rel, text);
  return run('bash', [ORACLE], { cwd: root, env });
}

describe('check-assertion-density.sh', () => {
  it('accepts a tree whose every test file meets the threshold', () => {
    const r = density({ 'packages/a/test/a.test.ts': DENSE, 'workers/b/test/b.test.ts': DENSE });
    expect(r.code).toBe(0);
    expect(r.out).toContain('All test files meet assertion density threshold');
    expect(r.out).toContain('Files checked: 2');
  });

  it('flags the thin file by name, and still exits 0 because it only warns', () => {
    const r = density({ 'packages/a/test/a.test.ts': DENSE, 'workers/b/test/thin.test.ts': THIN });
    expect(r.code).toBe(0);
    expect(r.out).toContain('⚠ workers/b/test/thin.test.ts');
    expect(r.out).toContain('1 expects / 2 tests = 0.50 (below 1.5)');
    expect(r.out).not.toContain('packages/a/test/a.test.ts');
    expect(r.out).toContain('1 file(s) below threshold');
  });

  it('reads its threshold from ASSERTION_DENSITY_THRESHOLD', () => {
    const r = density({ 'packages/a/test/a.test.ts': DENSE }, { ASSERTION_DENSITY_THRESHOLD: '3' });
    expect(r.out).toContain('⚠ packages/a/test/a.test.ts');
    expect(r.out).toContain('(below 3)');
  });
});
