import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeOnlyFor } from '../../lib/code-only.mjs';
import { REPO_ROOT as ROOT } from '../../lib/repo-root.mjs';

/**
 * A fork pool starts one process per core, and a happy-dom fork holds about 300 MiB, so memory
 * followed the host's core count. Every config naming the fork pool caps its workers on CI.
 */

/** Workers a fork-pool suite may start on CI: what a 4-thread lane starts by itself. */
const FORK_WORKERS_ON_CI = 4;
const CAP = `maxWorkers: process.env.CI ? ${FORK_WORKERS_ON_CI} : undefined`;

const configs = execFileSync(
  'git',
  ['ls-files', '--', '*vitest*.ts', '*vitest*.js', '*vitest*.mjs'],
  {
    cwd: ROOT,
    encoding: 'utf8',
  }
)
  .split('\n')
  .filter((file) => /(^|\/)vitest[^/]*\.(ts|js|mjs)$/.test(file))
  .map((file) => ({ file, code: codeOnlyFor(readFileSync(join(ROOT, file), 'utf8'), file) }));

/** A config that can run its suite in the fork pool, by naming it. */
const namesForks = ({ code }) => /['"]forks['"]/.test(code);

describe('the fork-pool vitest configs', () => {
  it('are found: the React preset and the packages that choose the pool', () => {
    const files = configs.filter(namesForks).map(({ file }) => file);
    expect(files).toEqual(
      expect.arrayContaining([
        'packages/client-config/vitest.js',
        'packages/react-ui/vitest.config.ts',
        'packages/client-runtime/vitest.config.ts',
      ])
    );
  });

  it('each cap their workers on CI, at the one number', () => {
    expect(
      configs
        .filter(namesForks)
        .filter(({ code }) => !code.includes(CAP))
        .map(({ file }) => file)
    ).toEqual([]);
  });

  it('leave a Workers-pool suite at the one worker it declares', () => {
    const workers = configs.filter(({ code }) => /cloudflareTest|cloudflare:test/.test(code));
    expect(workers.length).toBeGreaterThan(0);
    for (const { file, code } of workers) expect(code, file).toMatch(/maxWorkers: 1\b/);
  });
});
