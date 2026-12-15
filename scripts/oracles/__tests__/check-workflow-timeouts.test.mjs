import { afterAll, describe, expect, it } from 'vitest';
import { fixtureTrees, run, stage, write } from './oracle-fixture.mjs';

/**
 * `check-workflow-timeouts.mjs` reads the workflows beside its own location, so each case stages
 * it into a fixture tree. `--json` gives each refusal its rule id and job.
 */
const trees = fixtureTrees('workflow-timeouts');
afterAll(trees.cleanup);

const CI = '.github/workflows/ci.yml';
const workflow = (timeout = '    timeout-minutes: 10\n') =>
  `name: CI\non: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n${timeout}    steps:\n      - run: echo build\n  reuse:\n    uses: ./.github/workflows/_called.yml\n`;

function timeouts(yml = workflow(), args = ['--json']) {
  const root = trees.tree();
  const oracle = stage(root, 'scripts/oracles/check-workflow-timeouts.mjs');
  write(root, CI, yml);
  return run(process.execPath, [oracle, ...args], { cwd: root });
}

describe('check-workflow-timeouts.mjs', () => {
  it('accepts a bounded job, exempting the delegating job', () => {
    const r = timeouts();
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ problems: [], checked: 1, exempt: 1 });
  });

  it('B1 refuses a job with no timeout-minutes, naming its line', () => {
    const r = timeouts(workflow(''));
    expect(r.code).toBe(1);
    const { problems } = JSON.parse(r.stdout);
    expect(problems.map((p) => `${p.rule} ${p.file}:${p.line}`)).toEqual([`B1 ${CI}:4`]);
    expect(problems[0].message).toContain("Job 'build' has no timeout-minutes");
  });

  it('prints an annotation without --json, and a summary when every job is bounded', () => {
    const bad = timeouts(workflow(''), []);
    expect(bad.code).toBe(1);
    expect(bad.stderr).toContain(`::error file=${CI},line=4::[B1]`);
    const good = timeouts(workflow(), []);
    expect(good.code).toBe(0);
    expect(good.stdout).toContain('All 1 runner job(s) across 1 workflow(s)');
  });
});
