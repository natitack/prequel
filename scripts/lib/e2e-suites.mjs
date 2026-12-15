import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const E2E_TASK = 'test:e2e';

/** Every worker whose package.json declares `test:e2e`, sorted by directory. */
export function browserSuites(root) {
  const workers = join(root, 'workers');
  return readdirSync(workers)
    .sort()
    .filter((worker) => {
      const manifest = join(workers, worker, 'package.json');
      return (
        existsSync(manifest) &&
        Object.hasOwn(JSON.parse(readFileSync(manifest, 'utf8')).scripts ?? {}, E2E_TASK)
      );
    })
    .map((worker) => ({ worker, dir: `workers/${worker}` }));
}

export function suitesFor(suites, argv) {
  // pnpm passes through the `--` that separated its own arguments.
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  if (args.length === 0) return suites;
  const [flag, worker, ...rest] = args;
  if (flag !== '--worker' || worker === undefined || rest.length > 0) {
    throw new Error('usage: test:e2e:apps [--worker <name>]');
  }
  const found = suites.filter((suite) => suite.worker === worker);
  if (found.length === 0) {
    const known = suites.map((suite) => suite.worker).join(', ');
    throw new Error(`\`${worker}\` has no browser suite of its own. The suites are: ${known}`);
  }
  return found;
}

/**
 * Runs every suite, a failure included, so each failing worker is named.
 * @param {{ worker: string, dir: string }[]} suites
 * @param {(suite: { worker: string, dir: string }) => number} run its exit code
 */
export function runSuites(suites, run) {
  const failed = suites.filter((suite) => run(suite) !== 0).map((suite) => suite.worker);
  if (failed.length === 0) {
    return { code: 0, lines: [`✅ ${suites.length} browser suite(s) passed.`] };
  }
  return {
    code: 1,
    lines: [`❌ ${failed.length} of ${suites.length} browser suites failed: ${failed.join(', ')}`],
  };
}
