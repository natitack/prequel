import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyScriptsTree } from '../seed-repo.mjs';

/**
 * Pins the OOM diagnostics of `scripts/dev/worktree-init.sh`: an install killed by the cgroup OOM
 * killer (exit 137) is reported as an OOM with the cgroup ceiling and usage. It also warns that
 * `free` shows the host's memory, not the container's.
 * Hermetic like `worktree-init-exit.test.mjs`: a stub `pnpm` exits 137 first on PATH, and
 * `WORKTREE_INIT_CGROUP_ROOT` names a fixture cgroup, so the assertions use chosen values.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, 'scripts', 'dev', 'worktree-init.sh');
const fixtureRoot = mkdtempSync(join(tmpdir(), 'wtinitoom-'));
const xdgHome = join(fixtureRoot, 'xdg');
const seedRepo = join(fixtureRoot, 'seed-repo');
const created = [];

const MEMORY_MAX = '12897484800'; // 12 GiB ceiling
const MEMORY_CURRENT = '9663676416';

// Fake cgroup v2 root: the script reads `memory.max` and `memory.current` from it.
const cgroupRoot = join(fixtureRoot, 'cgroup');
mkdirSync(cgroupRoot, { recursive: true });
writeFileSync(join(cgroupRoot, 'memory.max'), `${MEMORY_MAX}\n`);
writeFileSync(join(cgroupRoot, 'memory.current'), `${MEMORY_CURRENT}\n`);

// Fake toolchain: the install is killed with 137 (128 + SIGKILL); `npx` succeeds.
const fakeBin = join(fixtureRoot, 'fakebin');
mkdirSync(fakeBin, { recursive: true });
writeFileSync(
  join(fakeBin, 'pnpm'),
  '#!/bin/sh\nif [ "$1" = "install" ]; then\n  echo "Progress: resolved 905, reused 904, downloaded 0, added 0, done"\n  exit 137\nfi\nexit 0\n',
  { mode: 0o755 }
);
writeFileSync(join(fakeBin, 'npx'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });

const spawnEnv = {
  ...process.env,
  PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
  XDG_DATA_HOME: xdgHome,
  XDG_CACHE_HOME: join(fixtureRoot, 'cache'),
  WORKTREE_INIT_CGROUP_ROOT: cgroupRoot,
};

const git = (args, cwd = seedRepo) => spawnSync('git', args, { cwd, encoding: 'utf8' });

function makeSeedRepo() {
  mkdirSync(seedRepo, { recursive: true });
  copyScriptsTree(join(REPO, 'scripts'), join(seedRepo, 'scripts'));
  cpSync(
    join(REPO, 'config', 'product-topology.json'),
    join(seedRepo, 'config', 'product-topology.json')
  );
  cpSync(join(REPO, 'pnpm-workspace.yaml'), join(seedRepo, 'pnpm-workspace.yaml'));
  cpSync(join(REPO, 'pnpm-lock.yaml'), join(seedRepo, 'pnpm-lock.yaml'));
  git(['init', '-q']);
  git(['-c', 'user.name=wtinitoom', '-c', 'user.email=wtinitoom@example.invalid', 'add', '-A']);
  git([
    '-c',
    'user.name=wtinitoom',
    '-c',
    'user.email=wtinitoom@example.invalid',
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

/** Make the root store marker older than `pnpm-lock.yaml`, so the install branch runs. */
function addStaleNodeModules(path) {
  mkdirSync(join(path, 'node_modules'), { recursive: true });
  const modules = join(path, 'node_modules', '.modules.yaml');
  writeFileSync(modules, 'fake\n');
  utimesSync(modules, new Date(0), new Date(0));
}

function addHooks(path) {
  mkdirSync(join(path, '.husky', '_'), { recursive: true });
  writeFileSync(join(path, '.husky', '_', 'pre-commit'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(path, '.husky', '_', 'pre-commit'), 0o755);
}

function runInit(cwd) {
  const r = spawnSync('bash', [SCRIPT], { cwd, encoding: 'utf8', env: spawnEnv });
  return { stdout: r.stdout ?? '', stderr: r.stderr ?? '', code: r.status ?? 1 };
}

beforeAll(() => {
  makeSeedRepo();
  addWorktree('oom-killed');
  addStaleNodeModules(created[0]);
  addHooks(created[0]);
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

describe('worktree-init OOM diagnostics', () => {
  it('reports an OOM-killed install with cgroup diagnostics on stdout', () => {
    const r = runInit(created[0]);
    // The script's own exit is 1 (the install-failure contract), not 137.
    expect(r.code).toBe(1);
    expect(r.stdout).toMatch(/OOM/i);
    expect(r.stdout).toContain(MEMORY_MAX);
    expect(r.stdout).toMatch(/free.*host/i);
  });
});
