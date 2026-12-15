#!/usr/bin/env node
// `pnpm run test:e2e:apps [-- --worker <name>]`: every worker's own browser suite, one after
// another. A suite is a worker whose package.json declares `test:e2e`; it brings its own server.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { E2E_TASK, browserSuites, runSuites, suitesFor } from '../lib/e2e-suites.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');

try {
  const suites = suitesFor(browserSuites(ROOT), process.argv.slice(2));
  const { code, lines } = runSuites(suites, ({ dir }) => {
    const ran = spawnSync('pnpm', ['--dir', dir, 'run', E2E_TASK], { cwd: ROOT, stdio: 'inherit' });
    return ran.status ?? 1;
  });
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exitCode = code;
} catch (err) {
  process.stderr.write(`test:e2e:apps: ${err.message}\n`);
  process.exitCode = 2;
}
