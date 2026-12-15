import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  ORACLES_FILE,
  ORACLES_SCRIPT,
  expandOracles,
  loadOraclesIfAny,
  parseOracles,
  runOracles,
  scriptRunner,
  selectOracles,
} from '../ci-oracles.mjs';
import { REPO_ROOT as ROOT } from '../repo-root.mjs';

const oracles = loadOraclesIfAny(ROOT);
const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const workflow = parse(readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
const runsList = (step) => step.run === `pnpm run ${ORACLES_SCRIPT}`;
const [wallJob, wallJobId] = Object.entries(workflow.jobs)
  .filter(([, job]) => (job.steps ?? []).some(runsList))
  .map(([id, job]) => [job, id])[0] ?? [{ steps: [] }, null];
const steps = wallJob.steps ?? [];

describe('the committed list', () => {
  it('names only root scripts that exist, and never the runner itself', () => {
    expect(oracles.length).toBeGreaterThan(20);
    expect(oracles.filter((name) => scripts[name] === undefined)).toEqual([]);
    expect(oracles).not.toContain(ORACLES_SCRIPT);
  });

  it('holds no suite: a `test:*` script is claimed by a step ci-test-split:check can see', () => {
    expect(oracles.filter((name) => name.startsWith('test'))).toEqual([]);
  });

  it('is what one unconditional step of one unconditional ci.yml job runs', () => {
    expect(wallJobId).not.toBeNull();
    const wall = steps.filter(runsList);
    expect(wall).toHaveLength(1);
    expect(wall[0].if).toBeUndefined();
    expect(wallJob.if).toBeUndefined();
    expect(scripts[ORACLES_SCRIPT]).toBe('node scripts/ci/run-oracles.mjs');
  });

  it('is not also run by a step of its own', () => {
    const bodies = steps.map((step) => String(step.run ?? ''));
    const twice = oracles.filter((name) =>
      bodies.some((body) => new RegExp(`\\bpnpm run ${name}(?![A-Za-z0-9:_-])`).test(body))
    );
    expect(twice).toEqual([]);
  });
});

describe('parseOracles', () => {
  it.each([
    ['no list', '{}', /non-empty array/],
    ['an empty list', '{"scripts":[]}', /non-empty array/],
    ['a command where a script name goes', '{"scripts":["pnpm run knip"]}', /not a root script/],
    ['a script listed twice', '{"scripts":["knip","knip"]}', /knip is listed twice/],
  ])('refuses %s', (_, text, message) => {
    expect(() => parseOracles(text)).toThrow(message);
    expect(() => parseOracles(text)).toThrow(ORACLES_FILE);
  });

  it('keeps the order written', () => {
    expect(parseOracles('{"scripts":["b:check","a:check"]}')).toEqual(['b:check', 'a:check']);
  });
});

describe('expandOracles', () => {
  const list = ['knip', 'docs:check'];

  it('appends each listed command to a body that runs the list', () => {
    expect(expandOracles('pnpm run oracles:run', list)).toBe(
      'pnpm run oracles:run\npnpm run knip\npnpm run docs:check'
    );
  });

  it.each([
    ['another script', 'pnpm run oracles:check'],
    ['a longer name', 'pnpm run oracles:run:fast'],
    ['no script', 'bash scripts/__tests__/x.test.sh'],
  ])('leaves a body that runs %s unchanged', (_, body) => {
    expect(expandOracles(body, list)).toBe(body);
  });

  it('leaves every body unchanged in a tree with no list', () => {
    expect(expandOracles('pnpm run oracles:run', [])).toBe('pnpm run oracles:run');
  });
});

describe('runOracles', () => {
  const run = (exits) => {
    const lines = [];
    let clock = 0;
    const outcome = runOracles(Object.keys(exits), {
      exec: (name) => exits[name],
      log: (line) => lines.push(line),
      now: () => (clock += 1500),
    });
    return { ...outcome, lines };
  };

  it('runs every script past a failure and names each one that failed', () => {
    const { failed, results, lines } = run({ 'a:check': 0, 'b:check': 2, 'c:check': 0, knip: 1 });
    expect(results.map((r) => r.name)).toEqual(['a:check', 'b:check', 'c:check', 'knip']);
    expect(failed).toEqual(['b:check', 'knip']);
    expect(lines).toContain('::error::pnpm run b:check failed');
    expect(lines).toContain('::error::pnpm run knip failed');
    expect(lines.at(-1)).toBe('oracles ran=4 failed=2');
  });

  it('prints one record per script, inside no group', () => {
    const { failed, lines } = run({ 'a:check': 0 });
    expect(failed).toEqual([]);
    expect(lines).toEqual([
      '::group::pnpm run a:check',
      '::endgroup::',
      'oracle name=a:check wall_s=1.5 exit=0',
      'oracles ran=1 failed=0',
    ]);
  });
});

describe('scriptRunner', () => {
  const TMP = mkdtempSync(join(tmpdir(), 'script-runner-'));
  afterAll(() => rmSync(TMP, { recursive: true, force: true }));
  writeFileSync(
    join(TMP, 'package.json'),
    JSON.stringify({ scripts: { 'a:check': 'tool && exit 3', 'b:check': 'pwd > where.txt' } })
  );
  mkdirSync(join(TMP, 'node_modules', '.bin'), { recursive: true });
  writeFileSync(join(TMP, 'node_modules', '.bin', 'tool'), '#!/bin/sh\necho ran > tool.txt\n');
  chmodSync(join(TMP, 'node_modules', '.bin', 'tool'), 0o755);

  it("runs a script's command in sh, from the root, with the root's bin on PATH", () => {
    const exec = scriptRunner(TMP);
    expect(exec('a:check')).toBe(3);
    expect(readFileSync(join(TMP, 'tool.txt'), 'utf8')).toBe('ran\n');
    expect(exec('b:check')).toBe(0);
    expect(readFileSync(join(TMP, 'where.txt'), 'utf8').trim()).toBe(TMP);
  });

  it('hands the command to a shell, with PATH extended rather than replaced', () => {
    const calls = [];
    const spawn = (command, options) => (calls.push({ command, options }), { status: 0 });
    scriptRunner(TMP, { spawn, env: { PATH: '/usr/bin', KEEP: '1' } })('b:check');
    const [{ command, options }] = calls;
    expect(command).toBe('pwd > where.txt');
    expect(options).toMatchObject({ cwd: TMP, shell: true, stdio: 'inherit' });
    expect(options.env).toEqual({
      PATH: `${join(TMP, 'node_modules', '.bin')}${delimiter}/usr/bin`,
      KEEP: '1',
    });
  });

  it('fails a script the root lacks, or one a signal ended, and says which', () => {
    const lines = [];
    expect(scriptRunner(TMP, { log: (l) => lines.push(l) })('nope:check')).toBe(1);
    expect(lines).toEqual(['::error::package.json has no `nope:check` script']);
    expect(scriptRunner(TMP, { spawn: () => ({ status: null }) })('a:check')).toBe(1);
  });

  it('knows every script the committed list names', () => {
    const lines = [];
    const exec = scriptRunner(ROOT, { spawn: () => ({ status: 0 }), log: (l) => lines.push(l) });
    expect(oracles.map(exec).every((code) => code === 0)).toBe(true);
    expect(lines).toEqual([]);
  });
});

describe('selectOracles', () => {
  it('is the whole list, or the one script `--only` names', () => {
    expect(selectOracles(['a', 'b'], undefined)).toEqual(['a', 'b']);
    expect(selectOracles(['a', 'b'], 'b')).toEqual(['b']);
    expect(() => selectOracles(['a', 'b'], 'c')).toThrow(/c is not in/);
  });
});
