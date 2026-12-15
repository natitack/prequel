import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins which worktrees `.husky/post-checkout` provisions: every new tree under the worktree root
 * that plain `git worktree add` made, such as an editor's picker. `worktree:new` provisions its
 * own, so the hook leaves that tree, a tree outside the root and every ordinary checkout alone.
 * Real git over a seeded fixture: one repository in a mkdtemp root, the real hook and
 * `scripts/lib/worktree.sh`, and a stub `worktree-init.sh` that records where it ran.
 */

const REPO = join(process.cwd(), '..');
const GIT_CFG = ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid'];

let root;
let checkout;
let wtRoot;
let record;

function git(cwd, ...args) {
  return gitWith({}, cwd, ...args);
}

function gitWith(extra, cwd, ...args) {
  return spawnSync('git', [...GIT_CFG, ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      PREQUEL_WORKTREE_ROOT: wtRoot,
      XDG_CACHE_HOME: join(root, 'cache'),
      INIT_RECORD: record,
      ...extra,
    },
  });
}

/** The stub runs detached, so its record arrives a moment after git returns. */
async function recorded() {
  for (let i = 0; i < 40 && !existsSync(record); i++) await new Promise((r) => setTimeout(r, 50));
  return existsSync(record) ? readFileSync(record, 'utf8') : '';
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'post-checkout-'));
  checkout = join(root, 'checkout');
  wtRoot = join(root, 'worktrees');
  record = join(root, 'init.record');
  mkdirSync(join(checkout, 'scripts', 'dev'), { recursive: true });
  mkdirSync(join(checkout, 'scripts', 'lib'), { recursive: true });
  mkdirSync(wtRoot);
  cpSync(
    join(REPO, 'scripts', 'lib', 'worktree.sh'),
    join(checkout, 'scripts', 'lib', 'worktree.sh')
  );
  writeFileSync(
    join(checkout, 'scripts', 'dev', 'worktree-init.sh'),
    'printf "%s GIT_DIR=%s\\n" "$PWD" "${GIT_DIR:-unset}" >> "$INIT_RECORD"\n' +
      // Its session id beside its own pid: equal when it leads a session of its own.
      '[ -z "$INIT_SESSION_RECORD" ] || echo "$(ps -o sid= -p $$ | tr -d " ") $$" > "$INIT_SESSION_RECORD"\n'
  );
  git(checkout, 'init', '-q', '-b', 'main');
  mkdirSync(join(checkout, '.git', 'hooks'), { recursive: true });
  cpSync(join(REPO, '.husky', 'post-checkout'), join(checkout, '.git', 'hooks', 'post-checkout'));
  chmodSync(join(checkout, '.git', 'hooks', 'post-checkout'), 0o755);
  git(checkout, 'add', '-A');
  git(checkout, 'commit', '-q', '-m', 'seed');
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

describe('.husky/post-checkout', () => {
  beforeEach(() => rmSync(record, { force: true }));

  it('leaves the tree worktree:new is provisioning to worktree:new', async () => {
    const tree = join(wtRoot, 'checkout', 'by-script', 'checkout');
    const r = gitWith(
      { PREQUEL_WORKTREE_NEW: '1' },
      checkout,
      'worktree',
      'add',
      '-q',
      '-b',
      'by-script',
      tree
    );

    expect(r.status).toBe(0);
    await settle();
    expect(existsSync(record)).toBe(false);
  });

  it('leaves a worktree outside the root alone', async () => {
    const r = git(checkout, 'worktree', 'add', '-q', '-b', 'pr', join(root, 'elsewhere', 'a', 'b'));

    expect(r.status).toBe(0);
    await settle();
    expect(existsSync(record)).toBe(false);
  });

  it('does nothing on a branch switch inside a tree', async () => {
    const tree = join(wtRoot, 'checkout', 'calm-reef', 'checkout');
    git(checkout, 'worktree', 'add', '-q', '-b', 'calm-reef', tree);
    await recorded();
    rmSync(record, { force: true });

    expect(git(tree, 'switch', '-q', '-c', 'other').status).toBe(0);
    await settle();
    expect(existsSync(record)).toBe(false);
  });

  it('provisions a picker’s tree, in that tree, without git’s hook environment', async () => {
    const tree = join(wtRoot, 'checkout', 'olive-anvil', 'checkout');
    const r = git(checkout, 'worktree', 'add', '-q', '-b', 'olive-anvil', tree);

    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/provisioning this worktree in the background/);
    expect(await recorded()).toBe(`${tree} GIT_DIR=unset\n`);
    expect(existsSync(join(root, 'cache', 'prequel', 'worktree-init', 'olive-anvil.log'))).toBe(
      true
    );
  });

  it('provisions a tree anywhere under the root, named for its own directory', async () => {
    const tree = join(wtRoot, 'by-hand');
    const r = git(checkout, 'worktree', 'add', '-q', '-b', 'by-hand', tree);

    expect(r.status).toBe(0);
    expect(await recorded()).toBe(`${tree} GIT_DIR=unset\n`);
    expect(existsSync(join(root, 'cache', 'prequel', 'worktree-init', 'by-hand.log'))).toBe(true);
  });

  it('provisions a tree made through a symlink to the root', async () => {
    const link = join(root, 'worktrees-link');
    symlinkSync(wtRoot, link);
    const r = gitWith(
      { PREQUEL_WORKTREE_ROOT: link },
      checkout,
      'worktree',
      'add',
      '-q',
      '-b',
      'via-link',
      join(link, 'checkout', 'via-link', 'checkout')
    );

    expect(r.status).toBe(0);
    expect(await recorded()).toBe(
      `${join(wtRoot, 'checkout', 'via-link', 'checkout')} GIT_DIR=unset\n`
    );
  });

  it('provisions in a session of its own, so killing git’s process group leaves it running', async () => {
    const session = join(root, 'session.record');
    const tree = join(wtRoot, 'checkout', 'own-session', 'checkout');
    const r = gitWith(
      { INIT_SESSION_RECORD: session },
      checkout,
      'worktree',
      'add',
      '-q',
      '-b',
      'own-session',
      tree
    );

    expect(r.status).toBe(0);
    await recorded();
    for (let i = 0; i < 40 && !existsSync(session); i++) await settle();
    const [sid, pid] = readFileSync(session, 'utf8').trim().split(' ');
    expect(sid).toBe(pid);
  });
});
