import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyScriptsTree } from '../seed-repo.mjs';

/**
 * Pins the provisioning-exit contract of `scripts/dev/worktree-init.sh`: a failing step exits
 * non-zero with a named `!` line, and never warns and exits 0. Exit codes: 3 git hooks,
 * 5 node_modules, 6 package build, 7 the tree's lock.
 * Hermetic: a throwaway `git init` repo with fixture worktrees under a mkdtemp root, never the
 * real checkout, since a leaked worktree shows in every agent's `git worktree list`.
 * A stub `pnpm` and `npx` sit first on PATH, so no case runs a real install.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, 'scripts', 'dev', 'worktree-init.sh');
const fixtureRoot = mkdtempSync(join(tmpdir(), 'wtinitpin-'));
const xdgHome = join(fixtureRoot, 'xdg');
const seedRepo = join(fixtureRoot, 'seed-repo');
const created = [];

// Fake toolchain: installs succeed and build nothing; `npx turbo` is the build step.
const fakeBin = join(fixtureRoot, 'fakebin');
mkdirSync(fakeBin, { recursive: true });
writeFileSync(join(fakeBin, 'pnpm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
writeFileSync(
  join(fakeBin, 'npx'),
  '#!/bin/sh\n[ -z "$FAKE_BUILD_FAILS" ] || { echo "error TS2307: cannot find module"; exit 1; }\nexit 0\n',
  { mode: 0o755 }
);
const cacheHome = join(fixtureRoot, 'cache');
const stateDir = join(cacheHome, 'prequel', 'worktree-init');

const spawnEnv = {
  ...process.env,
  PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
  XDG_DATA_HOME: xdgHome,
  // The status file and the stats rows land here, never in the real cache.
  XDG_CACHE_HOME: cacheHome,
};

const git = (args, cwd = seedRepo) => spawnSync('git', args, { cwd, encoding: 'utf8' });

function makeSeedRepo() {
  mkdirSync(seedRepo, { recursive: true });
  // Only what worktree-init.sh reaches: its scripts, lockfile and topology.
  copyScriptsTree(join(REPO, 'scripts'), join(seedRepo, 'scripts'));
  cpSync(
    join(REPO, 'config', 'product-topology.json'),
    join(seedRepo, 'config', 'product-topology.json')
  );
  cpSync(join(REPO, 'pnpm-workspace.yaml'), join(seedRepo, 'pnpm-workspace.yaml'));
  cpSync(join(REPO, 'pnpm-lock.yaml'), join(seedRepo, 'pnpm-lock.yaml'));
  git(['init', '-q']);
  git(['-c', 'user.name=wtinitpin', '-c', 'user.email=wtinitpin@example.invalid', 'add', '-A']);
  git([
    '-c',
    'user.name=wtinitpin',
    '-c',
    'user.email=wtinitpin@example.invalid',
    'commit',
    '-qm',
    'seed',
  ]);
}

function addWorktree(name) {
  const path = join(fixtureRoot, name);
  const r = git(['worktree', 'add', '--detach', path, 'HEAD']);
  if (r.status !== 0) throw new Error(`worktree add failed: ${r.stderr}`);
  created.push(path);
  return path;
}

/** Mark the fixture's root store as fresh so the install branch is skipped. */
function addFreshNodeModules(path) {
  mkdirSync(join(path, 'node_modules'), { recursive: true });
  const modules = join(path, 'node_modules', '.modules.yaml');
  writeFileSync(modules, 'fake\n');
  utimesSync(modules, new Date(), new Date());
}

function addHooks(path) {
  mkdirSync(join(path, '.husky', '_'), { recursive: true });
  writeFileSync(join(path, '.husky', '_', 'pre-commit'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(path, '.husky', '_', 'pre-commit'), 0o755);
}

/** Spawn the script inside the fixture; `say()` goes to stdout. */
function runInit(cwd, env = {}) {
  const r = spawnSync('bash', [SCRIPT], { cwd, encoding: 'utf8', env: { ...spawnEnv, ...env } });
  return { stdout: r.stdout ?? '', stderr: r.stderr ?? '', code: r.status ?? 1 };
}

beforeAll(() => {
  makeSeedRepo();
  addWorktree('hooks-missing');
  addWorktree('node-modules-missing');
  addWorktree('provisioned');
  addWorktree('build-broken');
  addWorktree('lock-held');
});

afterAll(() => {
  for (const path of created) {
    try {
      rmSync(path, { recursive: true, force: true });
    } catch {
      // nothing to clean
    }
  }
  rmSync(fixtureRoot, { recursive: true, force: true });
});

describe('worktree-init provisioning exit codes', () => {
  it('exits non-zero when git hooks are absent from the worktree', () => {
    const wt = created[0];
    addFreshNodeModules(wt); // node_modules is fine here; hooks are the subject
    const r = runInit(wt);
    expect(r.code).not.toBe(0);
    // The `!` line may come from either hooks gate; the contract is the named line.
    expect(r.stdout).toMatch(/! git hooks (missing|could not be installed)/);
  });

  it('exits non-zero when node_modules is missing after install', () => {
    const wt = created[1];
    const r = runInit(wt);
    expect(r.code).not.toBe(0);
    expect(r.stdout).toContain('node_modules missing after install');
  });

  it('exits zero when the worktree is fully provisioned', () => {
    const wt = created[2];
    addFreshNodeModules(wt);
    addHooks(wt);
    const r = runInit(wt);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/worktree (ready|already provisioned)/);
  });
});

/** The stats rows this suite's runs wrote, parsed. */
const statsRows = () =>
  readFileSync(join(cacheHome, 'prequel', 'hook-stats.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));

describe('worktree-init says how a run went', () => {
  it('records ok, and a timed row for each step, when the tree is usable', () => {
    const wt = created[2];
    expect(runInit(wt).code).toBe(0);
    expect(readFileSync(join(stateDir, 'provisioned.status'), 'utf8').trim()).toBe('ok');

    const rows = statsRows().filter((r) => r.hook === 'worktree-init');
    const total = rows.findLast((r) => r.stage === '_total');
    expect(total).toMatchObject({ worktree: 'provisioned', outcome: 'pass' });
    const stages = rows.filter((r) => r.run_id === total.run_id).map((r) => r.stage);
    expect(stages).toEqual(['lock', 'store', 'deps', 'hooks', 'build', 'ports', '_total']);
  });

  it('fails with exit 6, the build output and a failed status when the package build fails', () => {
    const wt = created[3];
    addFreshNodeModules(wt);
    addHooks(wt);
    const r = runInit(wt, { FAKE_BUILD_FAILS: '1' });
    expect(r.code).toBe(6);
    expect(r.stdout).toContain('package build failed');
    expect(r.stdout).toContain('error TS2307');
    expect(r.stdout).not.toMatch(/worktree (ready|already provisioned)/);
    expect(readFileSync(join(stateDir, 'build-broken.status'), 'utf8').trim()).toBe(
      'failed build (exit 6)'
    );
    expect(statsRows().findLast((row) => row.stage === 'build')).toMatchObject({ outcome: 'fail' });
  });

  it('names the step in the status file of a tree whose hooks are missing', () => {
    expect(readFileSync(join(stateDir, 'hooks-missing.status'), 'utf8').trim()).toBe(
      'failed hooks (exit 3)'
    );
  });

  it('gives up with exit 7 when another run holds the lock past the wait, and leaves its status', () => {
    const wt = created[4];
    addFreshNodeModules(wt);
    addHooks(wt);
    // The lock is named for the md5 of the tree's path, as the script names it.
    const lock = spawnSync('bash', ['-c', 'printf %s "$1" | md5sum | cut -c1-12', '_', wt], {
      encoding: 'utf8',
    }).stdout.trim();
    mkdirSync(stateDir, { recursive: true });
    const holder = spawnSync(
      'bash',
      [
        '-c',
        'exec 9>"$1"; flock 9; echo "running deps" >"$2"; WORKTREE_INIT_LOCK_WAIT_S=1 bash "$SCRIPT"; echo "code=$?"',
        '_',
        join(stateDir, `${lock}.lock`),
        join(stateDir, 'lock-held.status'),
      ],
      { cwd: wt, encoding: 'utf8', env: { ...spawnEnv, SCRIPT } }
    );
    expect(holder.stdout).toContain('code=7');
    expect(readFileSync(join(stateDir, 'lock-held.status'), 'utf8').trim()).toBe('running deps');
    expect(existsSync(join(stateDir, `${lock}.lock`))).toBe(true);
  });
});

describe('worktree-init refuses a worktree from the other runtime', () => {
  it('names the unresolvable gitdir and exits non-zero before touching git', () => {
    // A gitdir only the Windows host resolves makes git call this tree prunable.
    const dir = join(fixtureRoot, 'foreign-runtime');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, '.git'), 'gitdir: C:/Users/someone/prequel/.git/worktrees/x\n');
    const r = runInit(dir);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/C:\/Users\/someone\/prequel\/\.git\/worktrees\/x/);
    expect(r.stderr).toMatch(/does not exist in this runtime/);
    expect(r.stderr).toMatch(/do not run 'git worktree prune'/);
  });
});
