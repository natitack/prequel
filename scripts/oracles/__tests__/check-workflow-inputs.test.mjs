import { afterAll, describe, expect, it } from 'vitest';
import { fixtureTrees, run, stage, write } from './oracle-fixture.mjs';

/**
 * `check-workflow-inputs.mjs` reads `.github/workflows/` beside its own
 * location, so each case stages it into a tree holding one caller and one
 * reusable callee.
 */
const trees = fixtureTrees('workflow-inputs');
afterAll(trees.cleanup);

const CALLEE = `on:
  workflow_call:
    inputs:
      environment:
        type: string
        required: true
      dry-run:
        type: boolean
        default: false
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      # inputs.prose-only is discussed here and declared nowhere
      - run: echo "\${{ inputs.environment }} \${{ inputs.dry-run }}"
`;

const caller = (withBlock = '      environment: staging\n') =>
  `on: push\njobs:\n  ship:\n    uses: ./.github/workflows/_deploy.yml\n    with:\n${withBlock}    secrets: inherit\n`;

function inputs({ callee = CALLEE, call = caller() } = {}) {
  const root = trees.tree();
  const oracle = stage(root, 'scripts/oracles/check-workflow-inputs.mjs');
  write(root, '.github/workflows/_deploy.yml', callee);
  write(root, '.github/workflows/staging.yml', call);
  const r = run(process.execPath, [oracle, '--json'], { cwd: root });
  return { code: r.code, ...JSON.parse(r.stdout) };
}

const where = (problems) => problems.map((p) => `${p.file}:${p.line}`);

describe('check-workflow-inputs.mjs', () => {
  it('accepts a call that passes every required input and no undeclared one', () => {
    const { code, problems, callCount } = inputs();
    expect(code).toBe(0);
    expect(problems).toEqual([]);
    expect(callCount).toBe(1);
  });

  it('W1 refuses a reusable workflow referencing an input it does not declare', () => {
    const callee = CALLEE.replace('inputs.dry-run', 'inputs.dryrun');
    const { code, problems } = inputs({ callee });
    expect(code).toBe(1);
    expect(where(problems)).toEqual(['.github/workflows/_deploy.yml:15']);
    expect(problems[0].message).toContain('references `inputs.dryrun`');
  });

  it('W2 refuses a caller passing a key the callee does not declare', () => {
    const { code, problems } = inputs({
      call: caller('      environment: staging\n      region: eu\n'),
    });
    expect(code).toBe(1);
    expect(where(problems)).toEqual(['.github/workflows/staging.yml:7']);
    expect(problems[0].message).toContain('passes `region` to `.github/workflows/_deploy.yml`');
  });

  it('W3 refuses a caller omitting a required input with no default', () => {
    const { code, problems } = inputs({ call: caller('      dry-run: true\n') });
    expect(code).toBe(1);
    expect(where(problems)).toEqual(['.github/workflows/staging.yml:4']);
    expect(problems[0].message).toContain('does not pass `environment`');
  });

  it('refuses a call to a workflow that cannot be called', () => {
    const { code, problems } = inputs({
      callee: CALLEE.replace(/^on:\n {2}workflow_call:/, 'on:\n  push:'),
    });
    expect(code).toBe(1);
    expect(problems.map((p) => p.message)).toContain(
      'calls `.github/workflows/_deploy.yml`, which has no `workflow_call` trigger — it cannot be called'
    );
  });
});
