/**
 * check-workflow-hardening.mjs, driven on synthetic workflows and spawned
 * against a fixture tree and the committed one. Each rule has a case that must
 * fail and the nearest case that must not.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';
import {
  freeTextDispatchInputs,
  interpolatedFreeText,
  isCalledOnly,
  scriptBodyLines,
  triggersOf,
  unpinnedUses,
} from '../check-workflow-hardening.mjs';

const ORACLE = join(REPO_ROOT, 'scripts', 'oracles', 'check-workflow-hardening.mjs');
const SHA = 'fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09';

const dirs = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

/** Run the oracle in a throwaway tree holding exactly these workflows. */
function runOn(workflows) {
  const dir = mkdtempSync(join(tmpdir(), 'workflow-hardening-'));
  dirs.push(dir);
  mkdirSync(join(dir, '.github', 'workflows'), { recursive: true });
  for (const [name, text] of Object.entries(workflows))
    writeFileSync(join(dir, '.github', 'workflows', name), text);
  const r = spawnSync('node', [ORACLE], { cwd: dir, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const workflow = ({
  on = 'on:\n  push:\n',
  permissions = 'permissions:\n  contents: read\n',
  steps,
}) =>
  `name: probe\n${on}${permissions}jobs:\n  probe:\n    runs-on: ubuntu-latest\n    steps:\n${steps}`;

const DISPATCH = [
  'on:',
  '  workflow_dispatch:',
  '    inputs:',
  '      reason:',
  "        description: 'Why'",
  '        type: string',
  '      untyped:',
  "        description: 'No type is a string'",
  '      target:',
  '        type: choice',
  '        options:',
  '          - all',
  '      dry-run:',
  '        type: boolean',
  '',
].join('\n');

describe('W1: external actions are pinned to a commit', () => {
  it('reports a tag, a branch and a short sha', () => {
    const text = [
      '      - uses: actions/checkout@v5',
      '      - uses: pnpm/action-setup@main',
      '        uses: actions/cache/save@caa2961',
    ].join('\n');
    expect(unpinnedUses(text).map((h) => h.ref)).toEqual([
      'actions/checkout@v5',
      'pnpm/action-setup@main',
      'actions/cache/save@caa2961',
    ]);
  });

  it('accepts a 40-hex commit with its version as a comment, a local action and an image', () => {
    const text = [
      `      - uses: actions/checkout@${SHA} # v5.1.0`,
      '      - uses: ./.github/actions/setup-node',
      '      - uses: docker://alpine:3.20',
      '    uses: ./.github/workflows/_e2e.yml',
    ].join('\n');
    expect(unpinnedUses(text)).toEqual([]);
  });

  it('names the line', () => {
    expect(unpinnedUses('jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v5')).toEqual([
      { line: 4, ref: 'actions/checkout@v5' },
    ]);
  });
});

describe('W2: which workflows must declare permissions', () => {
  it('reads the triggers of a mapping, a list and a scalar', () => {
    expect(triggersOf('on:\n  push:\n    branches: [main]\n  workflow_dispatch:\njobs:\n')).toEqual(
      ['push', 'workflow_dispatch']
    );
    expect(triggersOf('on: [push, pull_request]\njobs:\n')).toEqual(['push', 'pull_request']);
    expect(triggersOf('on: workflow_call\njobs:\n')).toEqual(['workflow_call']);
  });

  it('exempts only a workflow nothing but a caller starts', () => {
    expect(
      isCalledOnly('on:\n  workflow_call:\n    inputs:\n      a:\n        type: string\n')
    ).toBe(true);
    expect(isCalledOnly('on:\n  workflow_call:\n  workflow_dispatch:\n')).toBe(false);
    expect(isCalledOnly('jobs:\n')).toBe(false);
  });
});

describe('W3: free text is never substituted into a script body', () => {
  it('finds the dispatch inputs a person types text into', () => {
    expect(freeTextDispatchInputs(DISPATCH)).toEqual(['reason', 'untyped']);
    expect(freeTextDispatchInputs('on:\n  push:\n')).toEqual([]);
  });

  it('reads run and script bodies and nothing else', () => {
    const text = [
      '      - name: ${{ inputs.reason }}',
      '        run: echo one',
      '      - run: |',
      '          echo two',
      '',
      '          echo three',
      '        env:',
      '          A: ${{ inputs.reason }}',
      '        with:',
      '          script: |',
      '            four()',
    ].join('\n');
    expect(scriptBodyLines(text).map((l) => l.text.trim())).toEqual([
      'echo one',
      'echo two',
      '',
      'echo three',
      'four()',
    ]);
  });

  it('reports a string input in run and in script, by either spelling', () => {
    const text = workflow({
      on: DISPATCH,
      steps: [
        '      - run: |',
        '          echo "${{ github.event.inputs.reason }}"',
        '          echo "${{ inputs.untyped }}"',
        '      - uses: actions/github-script@x',
        '        with:',
        '          script: |',
        "            const n = Number('${{ needs.a.outputs.n }}' || '${{ inputs.reason }}');",
      ].join('\n'),
    });
    expect(interpolatedFreeText(text).map((h) => h.expression)).toEqual([
      'github.event.inputs.reason',
      'inputs.untyped',
      'inputs.reason',
    ]);
  });

  it('reads an input name literally, whatever regex characters it holds', () => {
    const on = [
      'on:',
      '  workflow_dispatch:',
      '    inputs:',
      '      a.b:',
      '        type: string',
      '      c\\:',
      '        type: string',
    ].join('\n');
    const text = workflow({ on, steps: '      - run: echo "${{ inputs.a.b }} ${{ inputs.axb }}"' });
    expect(interpolatedFreeText(text).map((h) => h.expression)).toEqual(['inputs.a.b']);
  });

  it('reports event text an outsider writes', () => {
    const text = workflow({
      steps: [
        '      - run: |',
        '          echo "${{ github.event.issue.title }}"',
        '          echo "${{ github.event.pull_request.head.ref }}"',
        '          echo "${{ github.head_ref }}"',
        '          echo "${{ github.event.head_commit.message }}"',
      ].join('\n'),
    });
    expect(interpolatedFreeText(text)).toHaveLength(4);
  });

  it('leaves a choice, a boolean, an id, a sha and an env binding alone', () => {
    const text = workflow({
      on: DISPATCH,
      steps: [
        '      - run: |',
        '          echo "${{ inputs.target }}" "${{ inputs.dry-run && \'--dry-run\' || \'\' }}"',
        '          echo "${{ github.event.before }}" "${{ github.event.pull_request.number }}"',
        '          echo "$REASON" "${{ needs.a.outputs.reasonable }}"',
        '        env:',
        '          REASON: ${{ inputs.reason }}',
        "    if: inputs.reason != ''",
      ].join('\n'),
    });
    expect(interpolatedFreeText(text)).toEqual([]);
  });

  it('does not mistake an input whose name extends a free-text one', () => {
    const on =
      'on:\n  workflow_dispatch:\n    inputs:\n      pr:\n        type: string\n      pr-count:\n        type: number\n';
    const text = workflow({ on, steps: '      - run: echo ${{ inputs.pr-count }}' });
    expect(interpolatedFreeText(text)).toEqual([]);
  });
});

describe('the oracle, spawned', () => {
  it('passes the committed tree and says how much it read', () => {
    const r = spawnSync('node', [ORACLE], { cwd: REPO_ROOT, encoding: 'utf8' });
    expect(r.stdout).toMatch(/✅ workflow hardening: \d+ workflow\(s\)/);
    expect(r.stdout).not.toMatch(/ 0 external/);
    expect(r.status).toBe(0);
  });

  it('fails one finding per rule, each naming its rule', () => {
    const { status, out } = runOn({
      'bad.yml': workflow({
        on: DISPATCH,
        permissions: '',
        steps: '      - uses: actions/checkout@v5\n      - run: echo "${{ inputs.reason }}"\n',
      }),
    });
    expect(status).toBe(1);
    expect(out).toContain('[W1] .github/workflows/bad.yml:');
    expect(out).toContain('[W2] .github/workflows/bad.yml');
    expect(out).toContain('[W3] .github/workflows/bad.yml:');
    expect(out).toContain('3 finding(s)');
  });

  it('passes a called-only workflow with no permissions block', () => {
    const { status, out } = runOn({
      '_called.yml': workflow({
        on: 'on:\n  workflow_call:\n',
        permissions: '',
        steps: `      - uses: actions/checkout@${SHA} # v5.1.0\n`,
      }),
    });
    expect(out).toContain('✅');
    expect(status).toBe(0);
  });
});
