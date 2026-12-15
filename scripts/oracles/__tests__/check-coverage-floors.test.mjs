import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT as ROOT } from '../../lib/repo-root.mjs';
import {
  floorProblems,
  floorsOf,
  readConfigs,
  readScripts,
  scopeOf,
  thresholdsOf,
} from '../check-coverage-floors.mjs';

const GATEWAY = 'workers/api-gateway-worker/vitest.config.ts';
const ledger = () =>
  JSON.parse(readFileSync(join(ROOT, 'config/coverage-floors.json'), 'utf8')).floors;
const gatewayText = () => readFileSync(join(ROOT, GATEWAY), 'utf8');

describe('thresholdsOf', () => {
  it('reads a literal thresholds object, and null from a config that sets none', () => {
    const text = `export default { test: { coverage: {
      // thresholds: { statements: 1 } was the old floor
      thresholds: { statements: 90, branches: 85.5, functions: 90 },
    } } };`;
    expect(thresholdsOf(text, 'vitest.config.ts')).toEqual({
      statements: 90,
      branches: 85.5,
      functions: 90,
    });
    expect(thresholdsOf('export default { test: {} };', 'vitest.config.ts')).toBeNull();
  });

  it('cannot read a floor held in a variable, or a second block, and says so', () => {
    expect(thresholdsOf('const t = 1; export default { thresholds: FLOORS };', 'a.ts')).toBe(
      undefined
    );
    expect(thresholdsOf('x({ thresholds: { lines: low } })', 'a.ts')).toBe(undefined);
    expect(
      thresholdsOf('a({ thresholds: { lines: 1 } }); b({ thresholds: { lines: 2 } });', 'a.ts')
    ).toBe(undefined);
  });
});

describe('scopeOf', () => {
  const config = (body) => `export default { test: { ${body} } };`;

  it('reads the coverage scope and the suite exclude a config declares', () => {
    const text = config(`
      exclude: ['test/slow.test.ts'],
      coverage: {
        include: ['src/**'],
        exclude: ['src/main.ts', '**/*.d.ts'],
        thresholds: { statements: 90 },
      },
    `);
    expect(scopeOf(text, 'vitest.config.ts')).toEqual({
      include: ['src/**'],
      exclude: ['**/*.d.ts', 'src/main.ts'],
      testExclude: ['test/slow.test.ts'],
    });
  });

  it("does not read coverage's own exclude as the suite's", () => {
    const text = config(`coverage: { include: ['src/**'], exclude: ['src/main.ts'] }`);
    expect(scopeOf(text, 'vitest.config.ts')).toEqual({
      include: ['src/**'],
      exclude: ['src/main.ts'],
    });
  });

  it('is null for a config that declares no scope of its own', () => {
    expect(scopeOf('export default f({ thresholds: { lines: 90 } });', 'a.ts')).toBeNull();
  });

  it('records an element that is not a string literal by its source token', () => {
    const text = config(`coverage: { exclude: [...defaults.exclude, GENERATED] }`);
    expect(scopeOf(text, 'vitest.config.ts').exclude).toEqual(['...defaults.exclude', 'GENERATED']);
  });

  it('ignores a scope named only in a comment', () => {
    const text = config(`
      // coverage: { include: ['everything/**'] } was the old scope
      coverage: { include: ['src/**'] }
    `);
    expect(scopeOf(text, 'vitest.config.ts').include).toEqual(['src/**']);
  });

  it('records how child processes are measured, with the provider beside it', () => {
    const text = config(`coverage: {
      provider: 'custom',
      customProviderModule: './lib/child-coverage.mjs',
      autoAttachSubprocess: true,
      exclude: ['test/**'],
    }`);
    expect(scopeOf(text, 'vitest.config.mjs')).toEqual({
      exclude: ['test/**'],
      provider: 'custom',
      customProviderModule: './lib/child-coverage.mjs',
      autoAttachSubprocess: true,
    });
  });

  it('records no provider for a config that measures no child process', () => {
    const text = config(`coverage: { provider: 'istanbul', include: ['src/**'] }`);
    expect(scopeOf(text, 'vitest.config.ts')).toEqual({ include: ['src/**'] });
  });
});

describe('the ledger, against this tree', () => {
  it('holds every config at its row', () => {
    expect(floorProblems(ledger(), readConfigs(ROOT))).toEqual([]);
  });

  it('fails a config whose branch floor was lowered, and names the ledger', () => {
    const floor = Number(/branches: (\d+)\b/.exec(gatewayText())?.[1]);
    const lowered = gatewayText().replace(/branches: \d+\b/, 'branches: 40');
    expect(floor).toBeGreaterThan(40);
    const configs = { ...readConfigs(ROOT), [GATEWAY]: floorsOf(lowered, GATEWAY) };
    expect(floorProblems(ledger(), configs)).toEqual([
      expect.stringMatching(
        new RegExp(
          `^workers/api-gateway-worker/vitest\\.config\\.ts lowers branches to 40, below its floor of ${floor} in config/coverage-floors\\.json`
        )
      ),
    ]);
  });
});

describe('the scope a floor is measured over, against its row', () => {
  it('fails a config that excludes a file its row does not, naming both', () => {
    const configs = readConfigs(ROOT);
    const narrowed = {
      ...configs,
      [GATEWAY]: {
        ...configs[GATEWAY],
        scope: { ...configs[GATEWAY].scope, exclude: ['src/the-hard-one.ts'] },
      },
    };
    expect(floorProblems(ledger(), narrowed)).toEqual([
      expect.stringMatching(
        /^workers\/api-gateway-worker\/vitest\.config\.ts measures coverage over .*the-hard-one/
      ),
    ]);
  });

  it('fails a config that stops declaring a scope at all', () => {
    const configs = readConfigs(ROOT);
    const withoutScope = Object.fromEntries(
      Object.entries(configs[GATEWAY]).filter(([key]) => key !== 'scope')
    );
    expect(floorProblems(ledger(), { ...configs, [GATEWAY]: withoutScope })).toEqual([
      expect.stringMatching(/measures coverage over none, and its row .* records \{/),
    ]);
  });

  // A config delegating to a shared factory declares none, and the factory is protected instead.
  it('passes the SPA React configs, which take their scope from client-config', () => {
    const delegating = Object.entries(readConfigs(ROOT)).filter(
      ([file, floors]) => file.endsWith('vitest.config.react.ts') && floors && !floors.scope
    );
    expect(delegating.length).toBeGreaterThanOrEqual(1);
    const rows = Object.fromEntries(delegating.map(([file]) => [file, ledger()[file]]));
    expect(floorProblems(rows, Object.fromEntries(delegating))).toEqual([]);
  });
});

describe('child-process coverage, against its row', () => {
  const SCRIPTS = 'scripts/vitest.config.mjs';
  const scriptsText = () => readFileSync(join(ROOT, SCRIPTS), 'utf8');

  it.each([
    [
      'switched off',
      (text) => text.replace('autoAttachSubprocess: true', 'autoAttachSubprocess: false'),
    ],
    ['dropped', (text) => text.replace(/\n\s*autoAttachSubprocess: true,/, '')],
    ['back on the stock provider', (text) => text.replace("provider: 'custom'", "provider: 'v8'")],
    [
      'on another module',
      (text) => text.replace(/customProviderModule: '[^']+'/, "customProviderModule: './x.mjs'"),
    ],
  ])("fails the scripts suite's config with it %s, and names the row to move", (_, edit) => {
    const edited = edit(scriptsText());
    expect(edited).not.toBe(scriptsText());
    const configs = { ...readConfigs(ROOT), [SCRIPTS]: floorsOf(edited, SCRIPTS) };
    expect(floorProblems(ledger(), configs)).toEqual([
      expect.stringMatching(
        /^scripts\/vitest\.config\.mjs measures coverage over .* config\/coverage-floors\.json .*make the same edit to the row/
      ),
    ]);
  });
});

describe('a coverage setting on a package.json command line', () => {
  const row = { statements: 80, branches: 70, functions: 80, lines: 80 };
  const floors = {
    'w/vitest.config.ts': row,
    'w/vitest.config.react.ts': null,
    'v/vitest.config.ts': row,
  };
  const check = (scripts, file = 'w/package.json') =>
    floorProblems(floors, floors, { [file]: scripts });
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const refusal = (name, offence) =>
    expect.stringMatching(
      new RegExp(
        `^w/package\\.json \`${escape(name)}\` runs .*${escape(offence)}.* Set it in ` +
          'w/vitest\\.config\\.ts instead, where config/coverage-floors\\.json holds it; a ' +
          'coverage run is `vitest run \\[--config <ledgered config>\\] --coverage`\\.$'
      )
    );

  it.each([
    [
      'a threshold',
      'vitest run --coverage --coverage.thresholds.lines=0',
      '`--coverage.thresholds.lines=0`',
    ],
    [
      'coverage switched off',
      'vitest run --coverage --coverage.enabled=false',
      '`--coverage.enabled=false`',
    ],
    [
      '`--no-coverage` beside `--coverage`',
      'vitest run --no-coverage --coverage',
      '`--no-coverage`',
    ],
    ['an excluded file', 'vitest run --coverage --exclude src/x.ts', '`--exclude src/x.ts`'],
    ['a positional file filter', 'vitest run --coverage test/a.test.ts', '`test/a.test.ts`'],
    ['a shard', 'vitest run --coverage --shard 1/2', '`--shard 1/2`'],
    [
      'a config with no row',
      'vitest run --config vitest.other.config.ts --coverage',
      '`--config vitest.other.config.ts`',
    ],
    ['no `--coverage` at all', 'vitest run', 'no `--coverage`'],
    [
      'a vitest other than the workspace’s',
      '../v/node_modules/.bin/vitest run --coverage',
      '`../v/node_modules/.bin/vitest`',
    ],
    [
      'another workspace’s ledgered config',
      'vitest run --config ../v/vitest.config.ts --coverage',
      '`--config ../v/vitest.config.ts`',
    ],
  ])('refuses %s in a coverage task', (_, body, offence) => {
    expect(check({ 'test:coverage': body })).toEqual([refusal('test:coverage', offence)]);
  });

  it('refuses a coverage flag in a script of any name, vitest or not', () => {
    expect(
      check({
        cov: 'vitest run --coverage.include=x',
        'cov:pass': 'pnpm run test:coverage --coverage.thresholds.lines=0',
      })
    ).toEqual([
      refusal('cov', '`--coverage.include=x`'),
      refusal('cov:pass', '`--coverage.thresholds.lines=0`'),
    ]);
  });

  it('refuses a bare coverage run in a directory with no ledgered config', () => {
    expect(check({ 'test:coverage': 'vitest run --coverage' }, 'x/package.json')).toEqual([
      expect.stringMatching(/^x\/package\.json `test:coverage` runs .*no `vitest\.config\.\*`/),
    ]);
  });

  it('passes a bare run, a ledgered config, a second run after it, and a run with no coverage', () => {
    expect(
      check({
        test: 'vitest run && pnpm run test:other',
        'test:coverage':
          'vitest run --coverage && vitest run --config vitest.config.react.ts --coverage',
        'test:react:coverage': 'vitest run --config vitest.config.react.ts --coverage',
        'test:watch': 'vitest',
        cov: 'vitest run --coverage | tee coverage.log',
      })
    ).toEqual([]);
  });

  describe('a coverage task in a directory with a row', () => {
    const rule =
      'In a directory with a row in config/coverage-floors.json, a coverage task is a `&&` ' +
      'chain of `vitest run [--config <ledgered config>] --coverage`, so it exits as its ' +
      'suites do.';
    const refused = (name, text) =>
      expect.stringMatching(
        new RegExp(`^w/package\\.json \`${escape(name)}\` runs ${escape(text)}\\. ${escape(rule)}$`)
      );
    const notARun = (leg) => `\`${leg}\`, which is not a coverage run of w`;
    const swallows = (leg, op) => `\`${leg}\`, whose ${op} can exit 0 when the suite fails`;

    it.each([
      ['a script that runs no suite', 'pnpm run test', notARun('pnpm run test')],
      ['a skip', 'echo skipped', notARun('echo skipped')],
      ['a run from another directory', 'cd sub && vitest run --coverage', notARun('cd sub')],
      [
        'a failure swallowed',
        'vitest run --coverage || true',
        swallows('vitest run --coverage || true', '`||`'),
      ],
      [
        'an exit after the run',
        'vitest run --coverage; exit 0',
        swallows('vitest run --coverage; exit 0', '`;`'),
      ],
      [
        'a pipe',
        'vitest run --coverage | tee log',
        swallows('vitest run --coverage | tee log', '`|`'),
      ],
      [
        'a run in the background',
        'vitest run --coverage & wait',
        swallows('vitest run --coverage & wait', '`&`'),
      ],
      [
        'a second line',
        'vitest run --coverage\nexit 0',
        swallows('vitest run --coverage\\nexit 0', 'newline'),
      ],
    ])('refuses %s', (_, body, text) => {
      expect(check({ 'test:coverage': body })).toEqual([refused('test:coverage', text)]);
    });

    it('holds test:react:coverage to the same chain', () => {
      expect(check({ 'test:react:coverage': 'pnpm run test:react' })).toEqual([
        refused('test:react:coverage', notARun('pnpm run test:react')),
      ]);
    });

    it('passes the root’s orchestration, which has no row', () => {
      expect(
        floorProblems(
          {},
          {},
          {
            'package.json': {
              'test:coverage': 'pnpm run test:shared:coverage && turbo run test:coverage',
              'test:react:coverage': "turbo run test:react:coverage --filter='./workers/*'",
            },
          }
        )
      ).toEqual([]);
    });
  });

  describe('against this tree', () => {
    const PKG = 'scripts/package.json';

    it('holds every coverage run in a tracked package.json to its ledgered config', () => {
      expect(floorProblems(ledger(), readConfigs(ROOT), readScripts(ROOT))).toEqual([]);
    });

    it('fails a threshold added to a workspace test:coverage, naming the package.json', () => {
      const scripts = readScripts(ROOT);
      const body = scripts[PKG]['test:coverage'];
      expect(body).toContain('--coverage');
      const edited = {
        ...scripts,
        [PKG]: { ...scripts[PKG], 'test:coverage': `${body} --coverage.thresholds.lines=0` },
      };
      expect(floorProblems(ledger(), readConfigs(ROOT), edited)).toEqual([
        expect.stringMatching(
          /^scripts\/package\.json `test:coverage` runs .*`--coverage\.thresholds\.lines=0`.* Set it in scripts\/vitest\.config\.mjs instead/
        ),
      ]);
    });

    it('fails a workspace test:coverage that swallows its exit', () => {
      const scripts = readScripts(ROOT);
      const edited = {
        ...scripts,
        [PKG]: { ...scripts[PKG], 'test:coverage': `${scripts[PKG]['test:coverage']} || true` },
      };
      expect(floorProblems(ledger(), readConfigs(ROOT), edited)).toEqual([
        expect.stringMatching(/^scripts\/package\.json `test:coverage` runs .*, whose `\|\|` /),
      ]);
    });
  });
});

describe('floorProblems', () => {
  const row = { statements: 80, branches: 70, functions: 80, lines: 80 };

  it('passes a config at its row, and one that sets none against a null row', () => {
    expect(
      floorProblems({ 'a.ts': row, 'b.ts': null }, { 'a.ts': { ...row }, 'b.ts': null })
    ).toEqual([]);
  });

  it('fails a floor that was dropped, as a lowering to nothing', () => {
    const rest = { statements: 80, branches: 70, functions: 80 };
    expect(floorProblems({ 'a.ts': row }, { 'a.ts': rest })).toEqual([
      expect.stringMatching(/^a\.ts lowers lines to nothing, below its floor of 80/),
    ]);
    expect(floorProblems({ 'a.ts': row }, { 'a.ts': null })).toHaveLength(4);
  });

  it('fails a raised floor until its row is raised, so it cannot fall back', () => {
    expect(floorProblems({ 'a.ts': row }, { 'a.ts': { ...row, branches: 75 } })).toEqual([
      expect.stringMatching(/^a\.ts raises branches to 75, above its row's 70: raise the row/),
    ]);
    expect(floorProblems({ 'b.ts': null }, { 'b.ts': { lines: 50 } })).toEqual([
      expect.stringMatching(/^b\.ts raises lines to 50, above its row's nothing/),
    ]);
  });

  it('fails a config with no row, a row with no config, and a config it cannot read', () => {
    expect(floorProblems({}, { 'new.ts': row })).toEqual([
      expect.stringMatching(/^new\.ts has no row in config\/coverage-floors\.json: add "new\.ts"/),
    ]);
    expect(floorProblems({ 'gone.ts': row }, {})).toEqual([
      expect.stringMatching(/has a row for gone\.ts, which is not a tracked vitest config/),
    ]);
    expect(floorProblems({ 'a.ts': row }, { 'a.ts': undefined })).toEqual([
      expect.stringMatching(/^a\.ts: its `thresholds` is not one literal object of numbers/),
    ]);
  });
});
