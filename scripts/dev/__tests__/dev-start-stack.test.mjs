import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins which workers `scripts/dev/dev-start.sh` starts, through its `--print-stack` flag, which
 * prints the set and starts nothing: every worker in the committed topology.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, 'scripts', 'dev', 'dev-start.sh');
const TOPOLOGY = JSON.parse(readFileSync(join(REPO, 'config', 'product-topology.json'), 'utf8'));

/** dev-start.sh's exit status, and its output as lines. */
function devStart(...args) {
  const result = spawnSync('bash', [SCRIPT, ...args, '--print-stack'], {
    cwd: REPO,
    encoding: 'utf8',
  });
  return { status: result.status, lines: `${result.stdout}${result.stderr}`.trim().split('\n') };
}

describe('dev-start.sh: the stack it starts', () => {
  it('starts every worker in the topology, with or without --mode full and a literal --', () => {
    const every = { status: 0, lines: TOPOLOGY.workers.map((worker) => worker.dir) };
    expect(devStart('--mode', 'full')).toEqual(every);
    expect(devStart('--')).toEqual(every);
  });

  it('refuses any other mode and an unknown option', () => {
    const lite = devStart('--mode', 'lite');
    expect(lite.status).toBe(1);
    expect(lite.lines[0]).toContain("--mode must be full (got 'lite')");
    expect(devStart('--product', 'notes').status).toBe(1);
  });
});
