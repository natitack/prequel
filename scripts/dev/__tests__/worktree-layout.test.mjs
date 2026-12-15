import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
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
 * Pins the one worktree layout, <root>/<repo>/<name>/<repo>: what a tree is
 * called in it, what `worktree:list` shows for one, and that `worktree:remove`
 * takes the name of a tree an editor's picker made as readily as one
 * `worktree:new` made, and still finds a tree from the layout before it.
 *
 * Real git over a seeded fixture: a bare `origin` and the `checkout` the scripts run
 * in, under one mkdtemp root, so the real checkout's worktrees are never read.
 */

const REPO = join(process.cwd(), '..');
const LIB = join(REPO, 'scripts', 'lib', 'worktree.sh');
const LIST = join(REPO, 'scripts', 'dev', 'worktree-list.sh');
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

const bash = (script, ...args) =>
  spawnSync('bash', ['-c', script, '_', ...args], {
    cwd: checkout,
    encoding: 'utf8',
    env: { ...process.env, PREQUEL_WORKTREE_ROOT: worktrees },
  });

/** `worktree:remove`, run from the checkout or from inside <cwd>, with `gh` stubbed. */
const removeFrom = (cwd, ...args) =>
  spawnSync('bash', [REMOVE, ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${join(root, 'bin')}:${process.env.PATH}`,
      PREQUEL_WORKTREE_ROOT: worktrees,
      XDG_CACHE_HOME: join(root, 'cache'),
    },
  });

const remove = (...args) => removeFrom(checkout, ...args);

/** Commit a file in <tree>: a commit on no remote. */
const commitIn = (tree, name) => {
  writeFileSync(join(tree, name), 'work\n');
  git(tree, 'add', name);
  git(tree, 'commit', '-q', '-m', name);
};

/** A tree as an editor's picker makes one: plain `git worktree add`, in the layout. */
const picked = (name) => {
  const tree = join(worktrees, 'checkout', name, 'checkout');
  git(checkout, 'worktree', 'add', '-q', '--detach', tree, 'origin/main');
  return tree;
};

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'wtlayout-'));
  const origin = join(root, 'origin.git');
  const seed = join(root, 'seed');
  checkout = join(root, 'checkout');
  worktrees = join(root, 'worktrees');
  mkdirSync(worktrees);
  // `gh` answers with the merged pull requests a test recorded, and no others.
  mkdirSync(join(root, 'bin'));
  writeFileSync(join(root, 'merged-prs'), '');
  writeFileSync(join(root, 'bin', 'gh'), `#!/bin/sh\ncat "${join(root, 'merged-prs')}"\n`);
  chmodSync(join(root, 'bin', 'gh'), 0o755);

  git(root, 'init', '--bare', '-b', 'main', origin);
  git(root, 'init', '-b', 'main', seed);
  writeFileSync(join(seed, 'file'), 'x\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-m', 'main');
  git(seed, 'remote', 'add', 'origin', origin);
  git(seed, 'push', '-q', 'origin', 'main');
  git(root, 'clone', '-q', origin, checkout);
}, 60_000);

afterAll(() => rmSync(root, { recursive: true, force: true }), 60_000);

describe('the one worktree layout', () => {
  it('puts the worktree named <slug> at <root>/<repo>/<slug>/<repo>', () => {
    const r = bash(`. "${LIB}"; wt_init; wt_dest "$1"`, 'calm-reef');

    expect(r.stdout).toBe(join(worktrees, 'checkout', 'calm-reef', 'checkout'));
  });

  it.each([
    [
      'a tree in the layout, by the directory it sits in',
      '/r/prequel/olive-anvil/prequel',
      'olive-anvil',
    ],
    [
      'a tree directly under a root, by its own directory',
      '/r/worktrees/zed-readiness',
      'zed-readiness',
    ],
    ['the main checkout, by its own directory', '/workspaces/prequel', 'prequel'],
  ])('names %s', (_, path, name) => {
    expect(bash(`. "${LIB}"; wt_name "$1"`, path).stdout).toBe(name);
  });

  it('lists a tree in the layout by its name, and one from before it by its directory', () => {
    const slug = (path) =>
      bash(`. "${LIST}" 2>/dev/null; _wl_slug "$1" "$2"`, path, worktrees).stdout;

    expect(slug(join(worktrees, 'checkout', 'olive-anvil', 'checkout'))).toBe('olive-anvil');
    expect(slug(join(worktrees, 'zed-readiness'))).toBe('zed-readiness');
    expect(slug('/somewhere/else')).toBe('/somewhere/else');
  });
});

describe('worktree:remove <name>', () => {
  it('removes a tree a picker made, and the directory that was named for it', () => {
    const tree = picked('olive-anvil');

    const r = remove('olive-anvil');
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(tree)).toBe(false);
    expect(existsSync(join(worktrees, 'checkout', 'olive-anvil'))).toBe(false);
    expect(git(checkout, 'worktree', 'list')).not.toContain('olive-anvil');
  });

  it('still finds a tree from the layout before this one, directly under the root', () => {
    const tree = join(worktrees, 'old-slug');
    git(checkout, 'worktree', 'add', '-q', '--detach', tree, 'origin/main');

    const r = remove('old-slug');
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(tree)).toBe(false);
    expect(existsSync(worktrees)).toBe(true);
  });

  it('marks the worktree it runs in as finished, and leaves it standing', () => {
    const tree = picked('lived-in');

    const r = removeFrom(tree, 'lived-in');
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).toContain('marked');
    expect(existsSync(tree)).toBe(true);
    const marker = join(git(tree, 'rev-parse', '--absolute-git-dir'), 'prequel-done');
    expect(readFileSync(marker, 'utf8').trim()).toBe(git(tree, 'rev-parse', 'HEAD'));

    expect(remove('lived-in').status).toBe(0);
    expect(existsSync(tree)).toBe(false);
  });

  it('will not mark a worktree whose work would be lost, detached or not', () => {
    const tree = picked('unsaved');
    commitIn(tree, 'detached-work');

    const r = removeFrom(tree, 'unsaved');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('on no remote');
    expect(removeFrom(tree, 'unsaved', '--force').status).toBe(0);
    expect(remove('unsaved', '--force').status).toBe(0);
  });

  it('takes a squash-merged branch, whose commits are on no remote', () => {
    const tree = join(worktrees, 'checkout', 'squashed', 'checkout');
    git(checkout, 'worktree', 'add', '-q', '-b', 'fix/squashed', tree, 'origin/main');
    commitIn(tree, 'landed');
    expect(remove('squashed').status).toBe(1);

    writeFileSync(join(root, 'merged-prs'), `${git(tree, 'rev-parse', 'HEAD')} fix/squashed\n`);
    const r = remove('squashed');
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(tree)).toBe(false);
  });

  it('refuses a worktree a process lives in, until forced', async () => {
    const tree = picked('occupied');
    const occupant = spawn('sleep', ['30'], { cwd: tree, stdio: 'ignore' });
    try {
      const r = remove('occupied');
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('living in it');
      expect(existsSync(tree)).toBe(true);
      expect(remove('occupied', '--force').status).toBe(0);
      expect(existsSync(tree)).toBe(false);
    } finally {
      occupant.kill();
      await new Promise((resolve) => occupant.once('exit', resolve));
    }
  });

  it('clears the wrangler registry and provisioning log the tree left in the cache', () => {
    const tree = picked('left-behind');
    const cache = join(root, 'cache', 'prequel');
    const hash = spawnSync('bash', ['-c', 'printf %s "$1" | sha256sum | cut -c1-8', '_', tree], {
      encoding: 'utf8',
    }).stdout.trim();
    const registry = join(cache, 'wrangler-registry', `checkout-${hash}`);
    const log = join(cache, 'worktree-init', 'left-behind.log');
    mkdirSync(registry, { recursive: true });
    mkdirSync(join(cache, 'worktree-init'), { recursive: true });
    writeFileSync(log, 'ready\n');

    expect(remove('left-behind').status).toBe(0);
    expect(existsSync(registry)).toBe(false);
    expect(existsSync(log)).toBe(false);
  });
});
