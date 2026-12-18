import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins for the local gate's telemetry: `scripts/lib/hook-stats.sh`, the writer both
 * hooks share, and the rows `.husky/pre-commit` writes through it.
 *
 * Every case points XDG_CACHE_HOME at a mkdtemp directory, so nothing here
 * touches the machine's real hook-stats.jsonl. The pre-commit cases run the
 * real hook in a throwaway `git init` repo holding only what it reaches, with
 * a stub `pnpm` (lint-staged).
 */

const REPO = join(process.cwd(), '..');
const LIB = join(REPO, 'scripts', 'lib', 'hook-stats.sh');
const root = mkdtempSync(join(tmpdir(), 'hookstats-'));
let seq = 0;

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const freshCache = () => {
  const dir = join(root, `cache-${seq++}`);
  mkdirSync(dir, { recursive: true });
  return dir;
};
const statsPath = (cache) => join(cache, 'prequel', 'hook-stats.jsonl');
const readRows = (cache) =>
  readFileSync(statsPath(cache), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));

/** Source the lib and run `script` in bash with XDG_CACHE_HOME=cache. */
const lib = (script, cache, input) =>
  spawnSync('bash', ['-c', `. "$LIB"\n${script}`], {
    encoding: 'utf8',
    input,
    env: { ...process.env, XDG_CACHE_HOME: cache, LIB },
  });

describe('scripts/lib/hook-stats.sh', () => {
  it('names the one file every hook shares, under XDG_CACHE_HOME', () => {
    const cache = freshCache();
    const r = lib('hook_stats_file', cache);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(statsPath(cache));
  });

  it('renders a row as one JSON object, with extra members after outcome', () => {
    const r = lib(
      'hook_stats_row pre-commit 1 abcd1234 _total 17 pass \'"load1":3,"worktree":"wt"\'',
      freshCache()
    );
    expect(r.status).toBe(0);
    const lines = r.stdout.split('\n').filter(Boolean);
    expect(lines).toHaveLength(1);
    const row = JSON.parse(lines[0]);
    expect(row).toMatchObject({
      hook: 'pre-commit',
      hook_version: 1,
      run_id: 'abcd1234',
      stage: '_total',
      duration_s: 17,
      outcome: 'pass',
      load1: 3,
      worktree: 'wt',
    });
    expect(row.ts).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(Object.keys(row).slice(0, 7)).toEqual([
      'ts',
      'hook',
      'hook_version',
      'run_id',
      'stage',
      'duration_s',
      'outcome',
    ]);
  });

  it('renders a row with no extra members as valid JSON', () => {
    const r = lib('hook_stats_row pre-push 4 id lint 0 skip_covered', freshCache());
    expect(JSON.parse(r.stdout)).toMatchObject({ stage: 'lint', outcome: 'skip_covered' });
  });

  it('appends stdin to the file, creating its directory', () => {
    const cache = freshCache();
    expect(lib('hook_stats_append', cache, '{"a":1}\n').status).toBe(0);
    expect(lib('hook_stats_append', cache, '{"a":2}\n').status).toBe(0);
    expect(readRows(cache)).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it('keeps the newest 4000 rows once the file passes 5000', () => {
    const cache = freshCache();
    mkdirSync(join(cache, 'prequel'), { recursive: true });
    const old = Array.from({ length: 5000 }, (_, i) => `{"n":${i}}`).join('\n') + '\n';
    writeFileSync(statsPath(cache), old);
    expect(lib('hook_stats_append', cache, '{"n":5000}\n').status).toBe(0);
    const rows = readRows(cache);
    expect(rows).toHaveLength(4000);
    expect(rows[0]).toEqual({ n: 1001 });
    expect(rows.at(-1)).toEqual({ n: 5000 });
  });

  it('never fails the hook when the file cannot be written', () => {
    const cache = freshCache();
    // A file where the prequel directory must go: mkdir -p fails.
    writeFileSync(join(cache, 'prequel'), 'not a directory');
    const r = lib('hook_stats_append; echo "rc=$?"', cache, '{"a":1}\n');
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('rc=0');
  });
});

describe('.husky/pre-commit records its own cost', () => {
  /** A throwaway repo with the hook, the libs it sources, and stubs for the rest. */
  function makeRepo({ lintStagedExit = 0, libTail = '', gitleaksExit = 0 } = {}) {
    const dir = join(root, `repo-${seq++}`);
    mkdirSync(join(dir, '.husky'), { recursive: true });
    mkdirSync(join(dir, 'scripts', 'lib'), { recursive: true });
    cpSync(join(REPO, '.husky', 'pre-commit'), join(dir, '.husky', 'pre-commit'));
    for (const f of ['changed.sh', 'hook-stats.sh']) {
      cpSync(join(REPO, 'scripts', 'lib', f), join(dir, 'scripts', 'lib', f));
    }
    if (libTail) appendFileSync(join(dir, 'scripts', 'lib', 'hook-stats.sh'), `\n${libTail}\n`);
    const bin = join(dir, 'fakebin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'pnpm'), `#!/bin/sh\nexit ${lintStagedExit}\n`, { mode: 0o755 });
    // The secret scan's stand-in: `null` leaves it off PATH, as in a container
    // that predates the pin.
    if (gitleaksExit !== null) {
      writeFileSync(join(bin, 'gitleaks'), `#!/bin/sh\nexit ${gitleaksExit}\n`, { mode: 0o755 });
    }
    const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    writeFileSync(join(dir, 'code.ts'), 'export const x = 1;\n');
    writeFileSync(join(dir, 'README.md'), '# fixture\n');
    return { dir, bin, git };
  }

  /** Stage `files` and run the hook the way husky does, via `sh`. */
  function runHook(repo, files, env = {}) {
    repo.git('add', ...files);
    const cache = freshCache();
    const r = spawnSync('sh', [join(repo.dir, '.husky', 'pre-commit')], {
      cwd: repo.dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${repo.bin}:${process.env.PATH ?? ''}`,
        XDG_CACHE_HOME: cache,
        ...env,
      },
    });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    for (const m of out.matchAll(/Full log: (\S+\/pre-commit-\S+\.log)/g)) {
      rmSync(m[1], { force: true });
    }
    const rows = existsSync(statsPath(cache)) ? readRows(cache) : [];
    return { code: r.status, out, rows, stage: (n) => rows.find((x) => x.stage === n) };
  }

  it('writes a lint-staged row, a secret-scan row and a _total, and nothing else, on a passing commit', () => {
    const repo = makeRepo();
    const run = runHook(repo, ['code.ts']);
    expect(run.code, run.out).toBe(0);
    expect(run.rows.map((r) => r.stage)).toEqual(['lint-staged', 'secret scan', '_total']);
    expect(run.stage('secret scan').outcome).toBe('pass');
    for (const row of run.rows) {
      expect(row.hook).toBe('pre-commit');
      expect(row.hook_version).toBe(2);
      expect(row.run_id).toBe(run.rows[0].run_id);
    }
    expect(run.stage('lint-staged').outcome).toBe('pass');
    expect(run.stage('_total')).toMatchObject({
      outcome: 'pass',
      changed_files: 1,
      lint_retries: 0,
      reexec: '',
    });
    expect(run.stage('_total').worktree).toBe(repo.dir.split('/').at(-1));
    expect(typeof run.stage('_total').load1).toBe('number');
    expect(typeof run.stage('_total').nproc).toBe('number');
  });

  it('writes its logs under $TMPDIR, not a literal /tmp', () => {
    // A sandbox that can write only $TMPDIR left mktemp with nothing, and the
    // empty LOG_FILE surfaced as `tee: ''` with no diagnosable output.
    const tmp = join(root, `tmpdir-${seq++}`);
    mkdirSync(tmp);
    const run = runHook(makeRepo(), ['code.ts'], { TMPDIR: tmp });
    expect(run.code, run.out).toBe(0);
    expect(run.out).toContain(`Full log: ${tmp}/pre-commit-`);
  });

  it('counts every staged file, a docs-only commit included, and runs no test', () => {
    const run = runHook(makeRepo(), ['code.ts', 'README.md']);
    expect(run.code, run.out).toBe(0);
    expect(run.stage('_total').changed_files).toBe(2);
    expect(run.rows.map((r) => r.stage)).toEqual(['lint-staged', 'secret scan', '_total']);
    expect(run.out).toContain('[1/2] lint-staged');
  });

  // The scan blocks a commit it finds a secret in; a container without the tool
  // warns and commits, since CI scans the same commits.
  it('blocks a commit the secret scan finds something in, and records it', () => {
    const run = runHook(makeRepo({ gitleaksExit: 1 }), ['code.ts']);
    expect(run.code).toBe(1);
    expect(run.out).toContain('gitleaks found what looks like a secret');
    expect(run.stage('secret scan').outcome).toBe('fail');
  });

  it('warns and commits where gitleaks is not installed', () => {
    const repo = makeRepo({ gitleaksExit: null });
    const run = runHook(repo, ['code.ts'], { PATH: `${repo.bin}:/usr/bin:/bin` });
    expect(run.code, run.out).toBe(0);
    expect(run.out).toContain('gitleaks is not installed: this commit is not scanned');
    expect(run.stage('secret scan').outcome).toBe('skip_missing');
  });

  it('keeps a passing commit passing when the telemetry write fails', () => {
    // The hook runs under `set -e`, `EXIT` trap included: an unguarded non-zero
    // there would become the hook's exit status.
    const libTail = 'hook_stats_append() { cat > /dev/null; return 3; }';
    const run = runHook(makeRepo({ libTail }), ['code.ts']);
    expect(run.code, run.out).toBe(0);
    expect(run.out).toContain('PRE-COMMIT PASSED');
  });

  it('still writes a row when lint-staged blocks the commit', () => {
    const run = runHook(makeRepo({ lintStagedExit: 1 }), ['code.ts']);
    expect(run.code).not.toBe(0);
    expect(run.rows.map((r) => r.stage)).toEqual(['lint-staged', '_total']);
    expect(run.stage('lint-staged').outcome).toBe('fail');
    expect(run.stage('_total').outcome).toBe('fail');
  });
});
