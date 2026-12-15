import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import {
  ROOT_UNIT,
  claims,
  eslintArgv,
  exitCodeFor,
  hwmKb,
  lintUnits,
  outcomeOf,
  parseArgs,
  recordLine,
  runUnits,
  selectUnits,
  summaryLines,
  unitsFor,
} from '../lint-units.mjs';
import { workspaceRoots } from '../workspace-roots.mjs';
import { ROOT } from '../wrangler-scan.mjs';

/** Pins for `pnpm run lint`: one ESLint process per workspace, and nothing left out. */

const LINTABLE = /\.(?:[cm]?js|jsx|tsx?)$/;

describe('unitsFor', () => {
  it('makes one unit per workspace and one for everything outside them', () => {
    expect(unitsFor(['workers/b', 'packages/a'])).toEqual([
      { dir: ROOT_UNIT, ignore: ['packages/a/**', 'workers/b/**'] },
      { dir: 'packages/a', ignore: [] },
      { dir: 'workers/b', ignore: [] },
    ]);
  });

  it('keeps a workspace nested in another out of the outer one', () => {
    const units = unitsFor(['tools', 'tools/inner', 'toolshed']);
    expect(units.find((u) => u.dir === 'tools').ignore).toEqual(['tools/inner/**']);
    expect(units.find((u) => u.dir === 'tools/inner').ignore).toEqual([]);
  });
});

describe('lintUnits, against this repository', () => {
  const units = lintUnits(ROOT);

  it('is the root unit plus every workspace pnpm-workspace.yaml declares', () => {
    expect(units.map((u) => u.dir)).toEqual([ROOT_UNIT, ...workspaceRoots(ROOT)]);
  });

  it('puts every tracked lintable file in exactly one unit', () => {
    const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
      .split('\n')
      .filter((file) => LINTABLE.test(file));
    expect(files.length).toBeGreaterThan(500);
    const misplaced = files.filter((file) => units.filter((u) => claims(u, file)).length !== 1);
    expect(misplaced).toEqual([]);
  });

  it('leaves the root unit the files no workspace owns', () => {
    const root = units[0];
    expect(claims(root, 'eslint.config.js')).toBe(true);
    expect(claims(root, '.opencode/plugins/agent-guard.js')).toBe(true);
    expect(claims(root, 'packages/shared/src/index.ts')).toBe(false);
  });
});

describe('eslintArgv', () => {
  const unit = { dir: 'tools', ignore: ['tools/inner/**'] };

  it('lints the directory, minus what another unit owns, through the shared cache', () => {
    expect(eslintArgv(unit)).toEqual([
      'tools',
      '--ignore-pattern',
      'tools/inner/**',
      '--no-error-on-unmatched-pattern',
      '--cache',
      '--cache-location',
      'node_modules/.cache/eslint/',
      '--cache-strategy',
      'content',
    ]);
  });

  it('passes --fix through and drops the cache when asked', () => {
    expect(eslintArgv(unit, { fix: true, cache: false })).toEqual([
      'tools',
      '--ignore-pattern',
      'tools/inner/**',
      '--no-error-on-unmatched-pattern',
      '--fix',
    ]);
  });
});

describe('parseArgs', () => {
  it('lints everything, cached and unfixed, by default', () => {
    expect(parseArgs([])).toEqual({ fix: false, cache: true, workspaces: [] });
  });

  it('reads --fix, --no-cache and each --workspace, in either spelling', () => {
    expect(
      parseArgs(['--', '--fix', '--no-cache', '--workspace', 'workers/a', '--workspace=lab/ui'])
    ).toEqual({ fix: true, cache: false, workspaces: ['workers/a', 'lab/ui'] });
  });

  it('refuses a file argument, which every unit would otherwise lint', () => {
    expect(() => parseArgs(['src/index.ts'])).toThrow(/pnpm exec eslint/);
    expect(() => parseArgs(['--quiet'])).toThrow(/unknown argument `--quiet`/);
  });

  it('refuses --workspace with nothing after it', () => {
    expect(() => parseArgs(['--workspace'])).toThrow(/needs a directory/);
    expect(() => parseArgs(['--workspace', '--fix'])).toThrow(/needs a directory/);
  });
});

describe('selectUnits', () => {
  const units = unitsFor(['packages/a', 'workers/b']);

  it('returns every unit when none is named', () => {
    expect(selectUnits(units, [])).toBe(units);
  });

  it('returns the named units in unit order, whatever order and spelling they came in', () => {
    expect(selectUnits(units, ['./workers/b/', '.']).map((u) => u.dir)).toEqual([
      ROOT_UNIT,
      'workers/b',
    ]);
  });

  it('refuses a directory that is not a workspace, naming the ones that are', () => {
    expect(() => selectUnits(units, ['workers/c'])).toThrow(
      /`workers\/c` is not a workspace.*packages\/a, workers\/b/s
    );
  });
});

describe('outcomeOf and exitCodeFor', () => {
  it('tells findings from a process that died', () => {
    expect(outcomeOf({ code: 0, signal: null })).toBe('clean');
    expect(outcomeOf({ code: 1, signal: null })).toBe('findings');
    expect(outcomeOf({ code: 2, signal: null })).toBe('error');
    expect(outcomeOf({ code: null, signal: 'SIGABRT' })).toBe('died');
    expect(outcomeOf({ code: 134, signal: null })).toBe('died');
    expect(outcomeOf({ code: 137, signal: null })).toBe('died');
  });

  it('exits with the worst outcome of any unit', () => {
    const clean = { code: 0, signal: null };
    const findings = { code: 1, signal: null };
    expect(exitCodeFor([clean, clean])).toBe(0);
    expect(exitCodeFor([clean, findings])).toBe(1);
    expect(exitCodeFor([findings, { code: 2, signal: null }])).toBe(2);
    expect(exitCodeFor([findings, { code: null, signal: 'SIGKILL' }])).toBe(2);
    expect(exitCodeFor([])).toBe(0);
  });
});

describe('runUnits', () => {
  const units = unitsFor(['a', 'b']);

  it('runs one unit at a time, and carries on past a failure', async () => {
    const events = [];
    const run = async (unit) => {
      events.push(`start ${unit.dir}`);
      await Promise.resolve();
      events.push(`end ${unit.dir}`);
      return { code: unit.dir === 'a' ? 1 : 0, signal: null, wallMs: 5, maxRssKb: 10 };
    };
    const reported = [];
    const results = await runUnits(units, run, { report: (r) => reported.push(r.unit) });
    expect(events).toEqual(['start .', 'end .', 'start a', 'end a', 'start b', 'end b']);
    expect(results.map((r) => [r.unit, r.code])).toEqual([
      ['.', 0],
      ['a', 1],
      ['b', 0],
    ]);
    expect(reported).toEqual(['.', 'a', 'b']);
  });

  it('starts no further unit once it is told to stop', async () => {
    let stop = false;
    const run = async () => {
      stop = true;
      return { code: null, signal: 'SIGINT', wallMs: 1, maxRssKb: null };
    };
    const results = await runUnits(units, run, { stopped: () => stop });
    expect(results.map((r) => r.unit)).toEqual(['.']);
  });
});

describe('the record', () => {
  it('reads VmHWM out of /proc/<pid>/status', () => {
    expect(hwmKb('Name:\tnode\nVmPeak:\t 99 kB\nVmHWM:\t 1195008 kB\nVmRSS:\t 5 kB\n')).toBe(
      1195008
    );
    expect(hwmKb('Name:\tnode\n')).toBeNull();
  });

  it('prints one greppable line per unit', () => {
    expect(
      recordLine({
        unit: 'packages/shared',
        code: 0,
        signal: null,
        wallMs: 17657,
        maxRssKb: 1195008,
      })
    ).toBe('lint-unit packages/shared wall_s=17.7 maxrss_kb=1195008 exit=0');
    expect(
      recordLine({ unit: '.', code: null, signal: 'SIGABRT', wallMs: 900, maxRssKb: null })
    ).toBe('lint-unit . wall_s=0.9 maxrss_kb=na exit=SIGABRT');
  });

  it('sums up the run, naming the largest unit and any that died', () => {
    const lines = summaryLines([
      { unit: 'a', code: 0, signal: null, wallMs: 1000, maxRssKb: 1024 * 300 },
      { unit: 'b', code: 1, signal: null, wallMs: 2500, maxRssKb: 1024 * 1355 },
      { unit: 'c', code: null, signal: 'SIGABRT', wallMs: 500, maxRssKb: null },
    ]);
    expect(lines[0]).toBe(
      'lint: 3 units in 4.0 s, peak 1355 MiB (b); 1 with findings, 1 died or failed to run'
    );
    expect(lines[1]).toMatch(/^lint: c died \(SIGABRT\).*out of memory/);
  });

  it('says nothing about a peak it could not read', () => {
    expect(
      summaryLines([{ unit: 'a', code: 0, signal: null, wallMs: 1000, maxRssKb: null }])
    ).toEqual(['lint: 1 unit in 1.0 s; 0 with findings, 0 died or failed to run']);
  });
});
