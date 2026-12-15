/**
 * The child-coverage provider, proven on a fixture a nested vitest measures with
 * `autoAttachSubprocess`: a spawned run's lines count once, at the lines it ran, beside the test
 * process's own.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PROVIDER = fileURLToPath(new URL('../vitest-child-coverage.mjs', import.meta.url));
const require = createRequire(import.meta.url);
const VITEST_PACKAGE = require.resolve('vitest/package.json');
const VITEST = join(dirname(VITEST_PACKAGE), require(VITEST_PACKAGE).bin.vitest);

const source = (...rows) => `${rows.join('\n')}\n`;

// Line numbers matter: the assertions below name them.
const FIXTURE = {
  'both.mjs': source(
    "import { pathToFileURL } from 'node:url';",
    '',
    'export function inProcess(n) {',
    "  return n > 0 ? 'pos' : 'neg';",
    '}',
    '',
    'export function viaChild(n) {',
    "  return n > 0 ? 'big' : 'small';",
    '}',
    '',
    'export function never() {',
    "  return 'never';",
    '}',
    '',
    'if (import.meta.url === pathToFileURL(process.argv[1]).href) {',
    '  console.log(viaChild(Number(process.argv[2])));',
    '}'
  ),
  'child-only.mjs': source(
    'function choose(arg) {',
    "  if (arg === 'yes') {",
    "    return 'taken';",
    '  }',
    "  return 'untaken';",
    '}',
    '',
    'console.log(choose(process.argv[2]));'
  ),
  'dyn.mjs': source(
    "import { pathToFileURL } from 'node:url';",
    '',
    'export async function lazy(input) {',
    "  const rows = input.rows ?? (await import('./leaf.mjs')).leaf(input.n);",
    '  return rows;',
    '}',
    '',
    'if (import.meta.url === pathToFileURL(process.argv[1]).href) {',
    '  console.log(await lazy({ n: 2 }));',
    '}'
  ),
  'leaf.mjs': source('export function leaf(n) {', '  return n * 2;', '}'),
  'hooks.mjs': source(
    "import { registerHooks } from 'node:module';",
    '',
    'registerHooks({',
    '  load(url, context, nextLoad) {',
    '    const result = nextLoad(url, context);',
    "    if (!url.endsWith('/both.mjs')) return result;",
    "    return { ...result, source: 'globalThis.injected = 1;\\n' + String(result.source) };",
    '  },',
    '});'
  ),
  't/fixture.test.mjs': source(
    "import { execFileSync } from 'node:child_process';",
    "import { fileURLToPath } from 'node:url';",
    "import { inProcess } from '../both.mjs';",
    "import { lazy } from '../dyn.mjs';",
    '',
    "const at = (name) => fileURLToPath(new URL('../' + name, import.meta.url));",
    "const node = (...args) => execFileSync(process.execPath, args, { encoding: 'utf8' }).trim();",
    '',
    "test('in process', async () => {",
    "  expect(inProcess(1)).toBe('pos');",
    '  expect(await lazy({ rows: 5 })).toBe(5);',
    '});',
    '',
    "test('in children', () => {",
    "  expect(node(at('both.mjs'), '1')).toBe('big');",
    "  expect(node(at('child-only.mjs'), 'yes')).toBe('taken');",
    "  expect(node(at('dyn.mjs'))).toBe('4');",
    "  expect(node('--import', at('hooks.mjs'), at('both.mjs'), '-1')).toBe('small');",
    '});'
  ),
  'vitest.config.mjs': source(
    'export default {',
    '  test: {',
    '    globals: true,',
    "    include: ['t/*.test.mjs'],",
    "    coverage: { exclude: ['t/**', 'hooks.mjs', 'vitest.config.mjs'] },",
    '  },',
    '};'
  ),
};

let dir;
let output;
let status;
let report;

beforeAll(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'child-coverage-')));
  for (const [name, text] of Object.entries(FIXTURE)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const reports = join(dir, 'coverage');
  // Named so Node does not pass this suite's `NODE_V8_COVERAGE` on: the nested vitest runs vite's
  // transform of the provider, which this suite would drop with a warning.
  const run = spawnSync(
    process.execPath,
    [
      VITEST,
      'run',
      '--root',
      dir,
      '--coverage.enabled',
      '--coverage.provider=custom',
      `--coverage.customProviderModule=${PROVIDER}`,
      '--coverage.autoAttachSubprocess',
      '--coverage.reporter=json',
      `--coverage.reportsDirectory=${reports}`,
    ],
    { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, NODE_V8_COVERAGE: undefined } }
  );
  output = `${run.stdout}${run.stderr}`;
  status = run.status;
  report = JSON.parse(readFileSync(join(reports, 'coverage-final.json'), 'utf8'));
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** One file's report: the hits per statement's start line, per function and per branch. */
function summary(name) {
  const file = report[join(dir, name)];
  const lines = {};
  const starts = [];
  for (const [id, loc] of Object.entries(file.statementMap)) {
    lines[loc.start.line] = Math.max(lines[loc.start.line] ?? 0, file.s[id]);
    starts.push(`${loc.start.line}:${loc.start.column}`);
  }
  const functions = Object.fromEntries(
    Object.entries(file.fnMap).map(([id, fn]) => [fn.name, file.f[id]])
  );
  const branches = Object.fromEntries(
    Object.entries(file.branchMap).map(([id, b]) => [`${b.type}@${b.loc.start.line}`, file.b[id]])
  );
  return { lines, starts, functions, branches, s: file.s };
}

describe('the child-coverage provider', () => {
  it('runs the fixture suite green', () => {
    expect(status, output).toBe(0);
  });

  it('counts a function only a spawned child runs, and leaves one nothing runs at zero', () => {
    const both = summary('both.mjs');
    expect(both.lines).toEqual({ 4: 1, 8: 1, 12: 0, 15: 2, 16: 1 });
    expect(both.functions).toEqual({ inProcess: 1, viaChild: 1, never: 0 });
  });

  it('takes one arm per ternary, whichever process took it', () => {
    expect(summary('both.mjs').branches).toEqual({
      'cond-expr@4': [1, 0],
      'cond-expr@8': [1, 0],
      'if@15': [1, 1],
    });
  });

  it('counts a CLI that only a child runs, arm by arm', () => {
    const cli = summary('child-only.mjs');
    expect(cli.lines).toEqual({ 2: 1, 3: 1, 5: 0, 8: 1 });
    expect(cli.functions).toEqual({ choose: 1 });
    expect(cli.branches).toEqual({ 'if@2': [1, 0] });
  });

  it('merges the two runs of a line beside a dynamic import into one statement', () => {
    const dyn = summary('dyn.mjs');
    const atFour = dyn.starts.filter((start) => start.startsWith('4:'));
    expect(atFour).toHaveLength(1);
    expect(dyn.lines[4]).toBe(2);
    expect(dyn.branches['binary-expr@4']).toEqual([2, 1]);
    expect(summary('leaf.mjs').lines).toEqual({ 2: 1 });
  });

  it('reports no negative count', () => {
    const counts = Object.values(report).flatMap((file) => [
      ...Object.values(file.s),
      ...Object.values(file.f),
      ...Object.values(file.b).flat(),
    ]);
    expect(counts.filter((count) => count < 0)).toEqual([]);
  });

  it('drops a child that ran other text than the file, once, by name', () => {
    const warning = `Child-process coverage of ${join(dir, 'both.mjs')} is dropped`;
    expect(output.split(warning)).toHaveLength(2);
  });
});
