import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { stringify } from 'yaml';
import {
  expandMatrix,
  main,
  matrixEntries,
  splitProblems,
  suitesRunBy,
  testSuites,
} from '../check-ci-test-split.mjs';

const SUITES = [
  { name: '@demo/lib', dir: 'packages/lib', task: 'test:coverage' },
  { name: '@demo/tool', dir: 'packages/tool', task: 'test' },
  { name: 'a-worker', dir: 'workers/a-worker', task: 'test:coverage' },
  { name: 'b-worker', dir: 'workers/b-worker', task: 'test:coverage' },
];

const SCRIPTS = {
  'test:lib:coverage': 'pnpm --filter @demo/lib run test:coverage',
  'test:tool': 'pnpm --filter @demo/tool run test',
  'test:workers:coverage': "turbo run test:coverage --filter='./workers/*' --concurrency 2",
  'test:coverage': 'pnpm run test:lib:coverage && pnpm run test:workers:coverage',
};

const matrixWorkflow = (suites) => ({
  jobs: {
    test: {
      strategy: { matrix: { suite: suites } },
      steps: [{ uses: 'actions/checkout@v5' }, { run: 'pnpm run ${{ matrix.suite }}' }],
    },
  },
});

describe('matrixEntries and expandMatrix', () => {
  it('crosses the axes, appends include entries, and gives one empty entry without a matrix', () => {
    expect(matrixEntries({})).toEqual([{}]);
    expect(
      matrixEntries({ strategy: { matrix: { a: [1, 2], b: ['x'], include: [{ a: 3 }] } } })
    ).toEqual([{ a: 1, b: 'x' }, { a: 2, b: 'x' }, { a: 3 }]);
    expect(matrixEntries({ strategy: { matrix: { include: [] } } })).toEqual([{}]);
  });

  it('substitutes a known key and leaves an unknown one as written', () => {
    expect(expandMatrix('pnpm run ${{ matrix.suite }} ${{ matrix.other }}', { suite: 'x' })).toBe(
      'pnpm run x ${{ matrix.other }}'
    );
  });
});

describe('suitesRunBy', () => {
  it('follows a root chain to the filtered workspace and the turbo glob', () => {
    const claimed = suitesRunBy('pnpm run test:coverage', SCRIPTS, SUITES);
    expect([...claimed].map((s) => s.name).sort()).toEqual(['@demo/lib', 'a-worker', 'b-worker']);
  });

  it('drops a worker the glob excludes by name', () => {
    const claimed = suitesRunBy(
      "turbo run test:coverage --filter='./workers/*' --filter='!b-worker'",
      {},
      SUITES
    );
    expect([...claimed].map((s) => s.name)).toEqual(['a-worker']);
  });

  it('does not loop on a script that runs itself', () => {
    expect(suitesRunBy('pnpm run loop', { loop: 'pnpm run loop' }, SUITES).size).toBe(0);
  });

  it('claims nothing for a task the workspace does not owe', () => {
    expect(suitesRunBy('pnpm --filter @demo/lib run test', {}, SUITES).size).toBe(0);
  });
});

describe('splitProblems', () => {
  it('passes a matrix that runs every suite once', () => {
    const wf = matrixWorkflow(['test:lib:coverage', 'test:tool', 'test:workers:coverage']);
    expect(splitProblems(wf, SCRIPTS, SUITES)).toEqual([]);
  });

  it('names a suite no unit runs', () => {
    const wf = matrixWorkflow(['test:lib:coverage', 'test:workers:coverage']);
    const problems = splitProblems(wf, SCRIPTS, SUITES);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("@demo/tool declares 'test' but no");
  });

  it('names a suite two units run, and both units', () => {
    const wf = matrixWorkflow(['test:coverage', 'test:lib:coverage', 'test:tool']);
    const problems = splitProblems(wf, SCRIPTS, SUITES);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/@demo\/lib's 'test:coverage' is run by 2 units/);
    expect(problems[0]).toContain('test (test:coverage); test (test:lib:coverage)');
  });

  it('counts plain steps of matrix-less jobs too', () => {
    const wf = {
      jobs: {
        unit: { steps: [{ run: 'pnpm run test:coverage' }, { run: 'pnpm run test:tool' }] },
        lint: { steps: [{ run: 'pnpm run lint' }, { uses: 'x' }] },
      },
    };
    expect(splitProblems(wf, SCRIPTS, SUITES)).toEqual([]);
  });
});

describe('against a tree on disk', () => {
  let root;
  afterEach(() => root && rmSync(root, { recursive: true, force: true }));

  const put = (rel, text) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };

  const tree = (matrix) => {
    root = mkdtempSync(join(tmpdir(), 'ci-test-split-'));
    put('pnpm-workspace.yaml', "packages:\n  - 'packages/*'\n");
    put('packages/lib/package.json', JSON.stringify({ name: '@demo/lib', scripts: SCRIPTS_LIB }));
    put(
      'packages/tool/package.json',
      JSON.stringify({ name: '@demo/tool', scripts: { test: 'x' } })
    );
    put('packages/tool/src/a.test.ts', '');
    put(
      'packages/bare/package.json',
      JSON.stringify({ name: '@demo/bare', scripts: { test: 'x' } })
    );
    put('package.json', JSON.stringify({ scripts: SCRIPTS }));
    if (matrix) put('.github/workflows/ci.yml', stringify(matrixWorkflow(matrix)));
  };
  const SCRIPTS_LIB = { test: 'vitest', 'test:coverage': 'vitest --coverage' };

  it('owes a coverage suite, and a plain test only where test files exist', () => {
    tree(null);
    expect(testSuites(root)).toEqual([
      { name: '@demo/lib', dir: 'packages/lib', task: 'test:coverage' },
      { name: '@demo/tool', dir: 'packages/tool', task: 'test' },
    ]);
  });

  it('exits 0 and says how many it checked when the split holds', () => {
    tree(['test:lib:coverage', 'test:tool']);
    const out = [];
    expect(main(root, { log: (l) => out.push(l), error: (l) => out.push(l) })).toBe(0);
    expect(out.join('\n')).toContain('All 2 workspace test suite(s)');
  });

  it('exits 1 naming the gap, and 1 when ci.yml is missing', () => {
    tree(['test:lib:coverage']);
    const out = [];
    expect(main(root, { log: () => {}, error: (l) => out.push(l) })).toBe(1);
    expect(out.join('\n')).toContain('@demo/tool');
    rmSync(join(root, '.github'), { recursive: true });
    expect(main(root, { log: () => {}, error: () => {} })).toBe(1);
  });

  it('exits 2 when it finds no suite at all', () => {
    tree(['test:lib:coverage']);
    put('pnpm-workspace.yaml', "packages:\n  - 'nothing/*'\n");
    expect(main(root, { log: () => {}, error: () => {} })).toBe(2);
  });
});
