import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../main-sync.sh', import.meta.url));
const ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
  HUSKY: '0',
};

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'init.defaultBranch=main', ...args], {
    cwd,
    env: ENV,
    encoding: 'utf8',
  }).trim();

/** An origin, a main checkout cloned from it, a worktree of that, and a clone that pushes. */
function repos() {
  const root = mkdtempSync(join(tmpdir(), 'main-sync-'));
  dirs.push(root);
  const origin = join(root, 'origin.git');
  git(root, 'init', '--bare', '--quiet', origin);
  const main = join(root, 'main');
  git(root, 'clone', '--quiet', origin, main);
  writeFileSync(join(main, 'a.txt'), 'one\n');
  git(main, 'add', '.');
  git(main, 'commit', '--quiet', '-m', 'one');
  git(main, 'push', '--quiet', 'origin', 'main');
  const tree = join(root, 'tree');
  git(main, 'worktree', 'add', '--quiet', '-b', 'feat/x', tree);
  const other = join(root, 'other');
  git(root, 'clone', '--quiet', origin, other);
  const land = (file, text) => {
    writeFileSync(join(other, file), text);
    git(other, 'add', '.');
    git(other, 'commit', '--quiet', '-m', file);
    git(other, 'push', '--quiet', 'origin', 'main');
    return git(other, 'rev-parse', 'HEAD');
  };
  return { main, tree, land };
}

const sync = (cwd) => {
  const r = spawnSync('sh', [SCRIPT], { cwd, env: ENV, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

describe('main:sync', () => {
  it('fast-forwards the main checkout from a worktree of it, and says what moved', () => {
    const { main, tree, land } = repos();
    const head = land('b.txt', 'two\n');
    const r = sync(tree);
    expect(r.status).toBe(0);
    expect(r.out).toMatch(/moved [0-9a-f]+\.\.[0-9a-f]+, 1 commit\(s\)/);
    expect(git(main, 'rev-parse', 'HEAD')).toBe(head);
    // The worktree's own branch is not touched.
    expect(git(tree, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feat/x');
  });

  it('says so when it is current, and asks for an install when the lockfile moved', () => {
    const { main, land } = repos();
    expect(sync(main)).toMatchObject({ status: 0, out: expect.stringMatching(/already/) });
    land('pnpm-lock.yaml', 'lock\n');
    expect(sync(main).out).toMatch(/pnpm-lock\.yaml changed: run `pnpm install`/);
  });

  it('refuses a main checkout on another branch or a detached HEAD', () => {
    const { main, land } = repos();
    land('b.txt', 'two\n');
    git(main, 'switch', '--quiet', '-c', 'side');
    expect(sync(main)).toMatchObject({
      status: 1,
      out: expect.stringMatching(/is on side, not main/),
    });
    git(main, 'switch', '--quiet', '--detach', 'main');
    expect(sync(main).out).toMatch(/is on a detached HEAD/);
  });

  it('refuses a main checkout with a change to a tracked file, and ignores untracked ones', () => {
    const { main, land } = repos();
    land('b.txt', 'two\n');
    writeFileSync(join(main, 'scratch.txt'), 'mine\n');
    writeFileSync(join(main, 'a.txt'), 'edited\n');
    const r = sync(main);
    expect(r).toMatchObject({ status: 1, out: expect.stringMatching(/changes to tracked files/) });
    expect(r.out).toMatch(/a\.txt/);
    git(main, 'checkout', '--quiet', '--', 'a.txt');
    expect(sync(main).status).toBe(0);
  });

  it('refuses when main has commits origin/main does not', () => {
    const { main, land } = repos();
    land('b.txt', 'two\n');
    writeFileSync(join(main, 'c.txt'), 'local\n');
    git(main, 'add', '.');
    git(main, 'commit', '--quiet', '-m', 'local');
    expect(sync(main)).toMatchObject({ status: 1, out: expect.stringMatching(/not an ancestor/) });
  });

  it('refuses outside a git checkout', () => {
    const outside = mkdtempSync(join(tmpdir(), 'main-sync-none-'));
    dirs.push(outside);
    expect(sync(outside)).toMatchObject({
      status: 1,
      out: expect.stringMatching(/not in a git checkout/),
    });
  });
});
