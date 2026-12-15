import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins what `worktree:new` and `worktree:remove` clear from git's worktree registry. The Windows
 * host and the dev container share one `.git` and each reads the other's worktrees as prunable,
 * so a bare `git worktree prune` in one runtime deregisters every live worktree the other made.
 * Both scripts clear only an entry this runtime made whose directory is gone.
 * Real git over a seeded fixture, under one mkdtemp root, as `worktree-new-branch.test.mjs` does.
 */

const REPO = join(process.cwd(), '..');
const NEW = join(REPO, 'scripts', 'dev', 'worktree-new.sh');
const REMOVE = join(REPO, 'scripts', 'dev', 'worktree-remove.sh');
const GIT_CFG = [
  '-c',
  'user.name=t',
  '-c',
  'user.email=t@example.invalid',
  '-c',
  'commit.gpgsign=false',
  '-c',
  'core.hooksPath=/dev/null',
];

let root;
let checkout;
let worktrees;

function git(cwd, ...args) {
  const r = spawnSync('git', [...GIT_CFG, ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function run(script, ...args) {
  const r = spawnSync('bash', [script, ...args], {
    cwd: checkout,
    encoding: 'utf8',
    env: {
      ...process.env,
      PREQUEL_WORKTREE_ROOT: worktrees,
      // The sweep reads the real process table, and the timings belong to no real run.
      PREQUEL_WORKTREE_SWEEP: '0',
      XDG_CACHE_HOME: join(worktrees, '..', 'cache'),
    },
  });
  return { stdout: r.stdout ?? '', stderr: r.stderr ?? '', code: r.status ?? 1 };
}

const admin = (name) => join(checkout, '.git', 'worktrees', name);

/** A registered worktree whose directory a sibling removed: this runtime's orphan. */
function orphan(name) {
  git(checkout, 'worktree', 'add', '-q', '--detach', join(worktrees, name), 'origin/main');
  rmSync(join(worktrees, name), { recursive: true, force: true });
}

/** A registered worktree whose recorded path only the other runtime can resolve. */
function foreign(name, path) {
  orphan(name);
  writeFileSync(join(admin(name), 'gitdir'), `${path}/.git\n`);
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'wtprune-'));
  worktrees = join(root, 'worktrees');
  const origin = join(root, 'origin.git');
  const seed = join(root, 'seed');
  checkout = join(root, 'checkout');

  git(root, 'init', '--bare', '-b', 'main', origin);
  git(root, 'init', '-b', 'main', seed);
  mkdirSync(join(seed, 'scripts', 'dev'), { recursive: true });
  writeFileSync(join(seed, 'scripts', 'dev', 'worktree-init.sh'), '#!/bin/sh\nexit 0\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-m', 'main');
  git(seed, 'remote', 'add', 'origin', origin);
  git(seed, 'push', '-q', 'origin', 'main');
  git(root, 'clone', '-q', origin, checkout);
  mkdirSync(worktrees);

  // A Windows path seen from the container, and a container path seen from a
  // host that has no such directory.
  foreign('host-made', 'C:/Users/dev/prequel/worktrees/host-made');
  foreign('container-made', join(root, 'no-such-runtime', 'worktrees', 'container-made'));
}, 60_000);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
}, 60_000);

function expectForeignKept() {
  expect(existsSync(admin('host-made')), 'the Windows-path entry').toBe(true);
  expect(existsSync(admin('container-made')), 'the entry under a missing root').toBe(true);
}

describe("the other runtime's worktrees survive worktree:new and worktree:remove", () => {
  it('worktree:new clears its own orphan, reuses the slug, and keeps the foreign entries', () => {
    orphan('reused');
    orphan('stale');

    const r = run(NEW, 'reused', '--detach');
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe(join(worktrees, 'checkout', 'reused', 'checkout'));

    expect(existsSync(admin('stale')), 'an orphan of this runtime').toBe(false);
    expectForeignKept();
  });

  it('worktree:remove of a slug that is already gone does the same', () => {
    orphan('stale');

    const r = run(REMOVE, 'never-existed');
    expect(r.code, r.stderr).toBe(0);

    expect(existsSync(admin('stale'))).toBe(false);
    expectForeignKept();
  });

  it('worktree:remove of a live worktree does the same', () => {
    orphan('stale');
    expect(run(NEW, 'live', '--detach').code).toBe(0);

    const r = run(REMOVE, 'live');
    expect(r.code, r.stderr).toBe(0);

    expect(existsSync(join(worktrees, 'checkout', 'live'))).toBe(false);
    expect(existsSync(admin('stale'))).toBe(false);
    expectForeignKept();
  });

  it('leaves a locked entry alone, as `git worktree prune` does', () => {
    orphan('held');
    writeFileSync(join(admin('held'), 'locked'), 'on a removable drive\n');

    expect(run(REMOVE, 'never-existed').code).toBe(0);
    expect(existsSync(admin('held'))).toBe(true);
  });
});
