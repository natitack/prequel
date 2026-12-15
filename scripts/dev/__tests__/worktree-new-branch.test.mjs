import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins which branch `scripts/dev/worktree-new.sh --branch <name>` checks out. A name that exists
 * only on `origin`, as every PR branch does, must become a local branch tracking `origin/<name>`
 * at its head, never a same-named branch cut from `--base`; provisioning runs against that head.
 * Real git over a seeded fixture: a bare `origin`, a `seed` clone that pushes, and the `checkout`
 * the script runs in, all under one mkdtemp root, so the real worktree census is never read.
 */

const REPO = join(process.cwd(), '..');
const SCRIPT = join(REPO, 'scripts', 'dev', 'worktree-new.sh');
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
let record;
let prHead;
let mainHead;

function git(cwd, ...args) {
  const r = spawnSync('git', [...GIT_CFG, ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function runNew(...args) {
  const r = spawnSync('bash', [SCRIPT, ...args], {
    cwd: checkout,
    encoding: 'utf8',
    env: {
      ...process.env,
      PREQUEL_WORKTREE_ROOT: join(root, 'worktrees'),
      // The sweep reads the real process table and the real cache; not from a test.
      PREQUEL_WORKTREE_SWEEP: '0',
      // The stage timings land here, never in the real cache.
      XDG_CACHE_HOME: join(root, 'cache'),
      WTNEW_RECORD: record,
    },
  });
  return { stdout: r.stdout ?? '', stderr: r.stderr ?? '', code: r.status ?? 1 };
}

function recorded(slug) {
  const [head, upstream] = readFileSync(join(record, slug.replace(/\//g, '_')), 'utf8')
    .trim()
    .split('\n');
  return { head, upstream };
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'wtnewbranch-'));
  record = join(root, 'record');
  mkdirSync(record);
  const origin = join(root, 'origin.git');
  const seed = join(root, 'seed');
  checkout = join(root, 'checkout');

  git(root, 'init', '--bare', '-b', 'main', origin);
  git(root, 'init', '-b', 'main', seed);
  mkdirSync(join(seed, 'scripts', 'dev'), { recursive: true });
  writeFileSync(
    join(seed, 'scripts', 'dev', 'worktree-init.sh'),
    '#!/bin/sh\n' +
      'out="$WTNEW_RECORD/$(basename "$(dirname "$PWD")")"\n' +
      'git rev-parse HEAD > "$out"\n' +
      'git rev-parse --abbrev-ref --symbolic-full-name "@{u}" >> "$out" 2>/dev/null || echo none >> "$out"\n'
  );
  git(seed, 'add', '.');
  git(seed, 'commit', '-m', 'main');
  git(seed, 'remote', 'add', 'origin', origin);
  git(seed, 'push', '-q', 'origin', 'main');
  mainHead = git(seed, 'rev-parse', 'HEAD');

  // Cloned before the PR branch is pushed, so the checkout lacks `refs/remotes/origin/<pr>`
  // and the script has to fetch it.
  git(root, 'clone', '-q', origin, checkout);

  git(seed, 'switch', '-q', '-c', 'feat/pr-branch');
  writeFileSync(join(seed, 'pr.txt'), 'pr\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-m', 'pr');
  git(seed, 'push', '-q', 'origin', 'feat/pr-branch');
  prHead = git(seed, 'rev-parse', 'HEAD');

  git(checkout, 'branch', 'local-only', 'origin/main');
}, 60_000);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
}, 60_000);

describe('worktree-new --branch resolution', () => {
  it('tracks a branch that exists only on origin, at its head', () => {
    const r = runNew('pr', '--branch', 'feat/pr-branch');
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe(join(root, 'worktrees', 'checkout', 'pr', 'checkout'));
    expect(r.stderr).toContain('existing remote branch feat/pr-branch');
    expect(git(checkout, 'rev-parse', 'refs/heads/feat/pr-branch')).toBe(prHead);
    expect(recorded('pr')).toEqual({ head: prHead, upstream: 'origin/feat/pr-branch' });
  });

  it('checks out an existing local branch rather than the remote', () => {
    const r = runNew('local', '--branch', 'local-only');
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr).toContain('existing branch local-only');
    expect(recorded('local').head).toBe(mainHead);
  });

  it('cuts a new branch from --base when the name exists nowhere', () => {
    const r = runNew('fresh', '--branch', 'fix/brand-new');
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr).toContain('new branch fix/brand-new from origin/main');
    expect(recorded('fresh').head).toBe(mainHead);
    expect(git(checkout, 'rev-parse', 'refs/heads/fix/brand-new')).toBe(mainHead);
  });

  it('provisions a tree that already exists, as an editor-made one does, instead of calling it ready', () => {
    const tree = join(root, 'worktrees', 'checkout', 'picked', 'checkout');
    git(checkout, 'worktree', 'add', '-q', '--detach', tree, 'origin/main');
    expect(existsSync(join(record, 'picked'))).toBe(false);

    const r = runNew('picked');
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe(tree);
    expect(r.stderr).toContain('reusing');
    expect(recorded('picked').head).toBe(mainHead);
  });
});
