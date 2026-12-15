import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, spawn as spawnChild } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins `worktree:list` and `worktree:prune`, the survey and the sweep, against fixtures in a
 * private repository created per run under one mkdtemp root. Nothing is registered in the shared
 * repository, so a killed run leaves only an unregistered directory, and teardown is one `rmSync`.
 * Both scripts read `git worktree list` from the seed checkout, so the census sees only this run.
 * git's stderr is piped, so a green run prints no `error:` lines.
 */

const REPO = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  encoding: 'utf8',
}).trim();
const SCRIPT = join(REPO, 'scripts', 'dev', 'worktree-list.sh');
const PRUNE = join(REPO, 'scripts', 'dev', 'worktree-prune.sh');
const REMOVE = join(REPO, 'scripts', 'dev', 'worktree-remove.sh');

const fixtureRoot = mkdtempSync(join(tmpdir(), 'wlpin-'));
const ORIGIN = join(fixtureRoot, 'origin.git');
const SEED = join(fixtureRoot, 'seed');
const WT = join(fixtureRoot, 'wt');

const BIN = join(fixtureRoot, 'bin');
const MERGED_PRS = join(fixtureRoot, 'merged-prs');
// What GitHub answers when asked about one branch by name: pull requests the
// newest-300 table no longer holds.
const OLDER_PRS = join(fixtureRoot, 'older-prs');

const QUIET = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };

/**
 * The run's one clock reading, in epoch seconds: every script and fixture takes "now" from
 * `WORKTREE_NOW_EPOCH`, so ages are arithmetic on one number, not two clock reads.
 */
const NOW = Math.floor(Date.now() / 1000);

/** <days> before now, as a Date for utimesSync. */
const daysAgo = (days) => new Date((NOW - days * 86400) * 1000);

/**
 * What every script under test runs with: the fixture's worktree root and cache, a `gh` stub
 * answering with `MERGED_PRS`, and the orphan sweep off, since it reads the process table.
 */
const ENV = {
  ...process.env,
  PATH: `${BIN}:${process.env.PATH}`,
  PREQUEL_WORKTREE_ROOT: WT,
  XDG_CACHE_HOME: join(fixtureRoot, 'cache'),
  WORKTREE_NOW_EPOCH: String(NOW),
  WORKTREE_PRUNE_ORPHANS: '0',
  // The fixtures' sessions are never coming back; the two grace cases turn it on.
  WORKTREE_BOOT_GRACE_HOURS: '0',
};

/** git in <cwd> (default: the private seed checkout), stderr captured. */
const git = (args, cwd = SEED) => execFileSync('git', args, { ...QUIET, cwd });

beforeAll(() => {
  mkdirSync(SEED);
  mkdirSync(WT);
  mkdirSync(BIN);
  writeFileSync(MERGED_PRS, '');
  writeFileSync(OLDER_PRS, '');
  writeFileSync(
    join(BIN, 'gh'),
    `#!/bin/sh\ncase "$*" in *--head*) cat "${OLDER_PRS}" ;; *) cat "${MERGED_PRS}" ;; esac\n`
  );
  chmodSync(join(BIN, 'gh'), 0o755);
  git(['init', '--quiet', '--bare', '--initial-branch=main', ORIGIN], fixtureRoot);
  git(['init', '--quiet', '--initial-branch=main']);
  // Local config beats global: no hook of the real repo's may fire here, and
  // no signing prompt may stall a commit.
  git(['config', 'user.name', 'wl-pin']);
  git(['config', 'user.email', 'wl-pin@example.invalid']);
  git(['config', 'commit.gpgsign', 'false']);
  git(['config', 'core.hooksPath', '/dev/null']);
  writeFileSync(join(SEED, 'README'), 'seed\n');
  git(['add', 'README']);
  git(['commit', '--quiet', '-m', 'seed']);
  git(['remote', 'add', 'origin', ORIGIN]);
  git(['push', '--quiet', 'origin', 'main']);
});

afterAll(() => {
  // Admin entries live in SEED/.git, inside this root, so one `rmSync` takes every fixture.
  rmSync(fixtureRoot, { recursive: true, force: true });
});

/** `git worktree add` a fixture under WT on a new branch <name>, or detached. */
function addWorktree(name, { detach = false, base = 'HEAD' } = {}) {
  const path = join(WT, name);
  git(
    detach
      ? ['worktree', 'add', '--detach', path, base]
      : ['worktree', 'add', '-b', name, path, base]
  );
  return path;
}

/** Record a merged pull request from <branch> whose head is the tip of <path>. */
function mergePullRequest(branch, path) {
  const tip = git(['rev-parse', 'HEAD'], path).trim();
  writeFileSync(MERGED_PRS, `${tip} ${branch}\n`, { flag: 'a' });
}

/** A worktree as a squash merge leaves it: commits on no remote, pull request merged. */
function addSquashMergedWorktree(name) {
  const path = addWorktree(name, { base: 'origin/main' });
  commitIn(path, `${name}.txt`);
  mergePullRequest(name, path);
  return path;
}

/** Commit a file inside a worktree — an unpushed commit on no remote. */
function commitIn(path, filename) {
  writeFileSync(join(path, filename), 'unpushed work\n');
  git(['add', filename], path);
  git(['commit', '--quiet', '-m', filename], path);
}

const listed = () => git(['worktree', 'list', '--porcelain']);

const worktreeCount = () =>
  listed()
    .split('\n')
    .filter((l) => l.startsWith('worktree ')).length;

/** Remove <path> from the seed's worktree registry. */
const forgetWorktree = (path) => git(['worktree', 'remove', '--force', path]);

const spawn = (script, args = [], { cwd = SEED, env = {} } = {}) => {
  try {
    return {
      stdout: execFileSync('bash', [script, ...args], {
        ...QUIET,
        cwd,
        env: { ...ENV, ...env },
      }),
      stderr: '',
      code: 0,
    };
  } catch (e) {
    return { stdout: e.stdout ?? '', stderr: e.stderr ?? '', code: e.status ?? 1 };
  }
};

const runScript = () => spawn(SCRIPT);

/** Lines of the listing that describe a worktree. */
function listingLines() {
  return runScript()
    .stdout.split('\n')
    .filter((l) => l.trim() !== '');
}

/** One parsed row: [slug, branch, slot, dirty, merged, age]. */
function parseRow(line) {
  return line.trim().split(/\s+/);
}

/** The row whose first column is the fixture worktree <name>. */
function rowFor(name) {
  const rows = listingLines().map(parseRow);
  const hit = rows.filter((r) => r[0] === name);
  expect(hit).toHaveLength(1);
  return hit[0];
}

/** The sweep, scoped by ENV to this run's worktree root. */
const runPrune = (args = [], opts = {}) => spawn(PRUNE, args, opts);

/** The sweep with the stale window closed: a tree nothing moved is old at once. */
const STALE_NOW = { env: { WORKTREE_STALE_DAYS: '0' } };

/** Set every timestamp the sweep reads for <path> to <days> before now. */
function age(path, days, files = []) {
  const when = daysAgo(days);
  const gitDir = git(['rev-parse', '--absolute-git-dir'], path).trim();
  for (const f of ['HEAD', 'logs/HEAD', 'ORIG_HEAD']
    .map((n) => join(gitDir, n))
    .concat(path, files))
    if (existsSync(f)) utimesSync(f, when, when);
}

/** The sweep with the idle window closed: a tree with no commits is abandoned at once. */
const IDLE_NOW = { env: { WORKTREE_IDLE_HOURS: '0' } };

describe('worktree:prune', () => {
  it('--dry-run names what it would remove and what it keeps, and removes nothing', () => {
    const merged = addSquashMergedWorktree('dryrun');
    const fresh = addWorktree('dryrun-fresh', { base: 'origin/main' });
    const before = worktreeCount();
    const r = runPrune(['--dry-run']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('would remove dryrun (pull request merged)');
    expect(r.stdout).toContain('keeping dryrun-fresh');
    expect(r.stdout).not.toContain(SEED);
    expect(worktreeCount()).toBe(before);
    forgetWorktree(merged);
    forgetWorktree(fresh);
  });

  it('removes a worktree whose pull request was squash-merged, and its local branch', () => {
    const path = addSquashMergedWorktree('squashed');
    const r = runPrune();
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('removed squashed (pull request merged)');
    expect(listed()).not.toContain(path);
    expect(git(['branch', '--list', 'squashed']).trim()).toBe('');
  });

  it('keeps a branch nothing was committed to yet', () => {
    const path = addWorktree('fresh', { base: 'origin/main' });
    const r = runPrune();
    expect(r.stdout).toContain('keeping fresh (no commits yet');
    expect(listed()).toContain(path);
    forgetWorktree(path);
  });

  it('removes a tree with no commits of its own once it has sat idle', () => {
    const detached = addWorktree('idle-picker', { detach: true, base: 'origin/main' });
    const named = addWorktree('idle-named', { base: 'origin/main' });
    const r = runPrune([], IDLE_NOW);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('removed idle-picker (no commits of its own');
    expect(listed()).not.toContain(detached);
    expect(listed()).not.toContain(named);
  });

  it('reads a tree whose files are dated ahead of the clock as idle for no time, not for less', () => {
    // A lane whose filesystem stamps a second ahead of `date` gave a negative
    // idle time, which is under every threshold, 0 h included.
    const path = addWorktree('idle-ahead', { detach: true, base: 'origin/main' });
    execFileSync('touch', ['-d', '+30 minutes', path]);
    const r = runPrune([], IDLE_NOW);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('removed idle-ahead (no commits of its own, idle 0h)');
    expect(listed()).not.toContain(path);
  });

  it('keeps work no merged pull request contains, however idle', () => {
    const path = addWorktree('inflight', { base: 'origin/main' });
    commitIn(path, 'inflight.txt');
    const r = runPrune([], IDLE_NOW);
    expect(r.stdout).toContain('keeping inflight (unfinished');
    expect(listed()).toContain(path);
    forgetWorktree(path);
  });

  it('keeps a merged branch that gained a commit after the merge', () => {
    const path = addSquashMergedWorktree('reused');
    commitIn(path, 'after-merge.txt');
    const r = runPrune();
    expect(r.stdout).toContain('keeping reused (unfinished');
    expect(listed()).toContain(path);
    forgetWorktree(path);
  });

  it('keeps a dirty worktree, and --force takes it', () => {
    const path = addSquashMergedWorktree('dirty');
    writeFileSync(join(path, 'uncommitted.txt'), 'unstaged\n');
    const kept = runPrune();
    expect(kept.stdout).toContain('keeping dirty (pull request merged, but dirty');
    expect(listed()).toContain(path);
    const forced = runPrune(['--force']);
    expect(forced.code, forced.stderr).toBe(0);
    expect(listed()).not.toContain(path);
  });

  it('keeps a worktree a process lives in', async () => {
    const path = addSquashMergedWorktree('occupied');
    const occupant = spawnChild('sleep', ['30'], { cwd: path, stdio: 'ignore' });
    try {
      const r = runPrune();
      expect(r.stdout).toContain('keeping occupied (pull request merged, but occupied');
      expect(listed()).toContain(path);
    } finally {
      occupant.kill();
      await new Promise((resolve) => occupant.once('exit', resolve));
    }
    forgetWorktree(path);
  });

  it('skips the worktree it runs in, and still exits 0', () => {
    const path = addSquashMergedWorktree('self');
    const r = runPrune([], { cwd: path });
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('keeping self (the worktree this runs in)');
    expect(listed()).toContain(path);
    forgetWorktree(path);
  });

  it('keeps a locked worktree', () => {
    const path = addSquashMergedWorktree('locked');
    git(['worktree', 'lock', path]);
    const r = runPrune();
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('keeping locked (locked)');
    expect(listed()).toContain(path);
  });

  it('keeps a merged tree while the container is young, and says when it started', () => {
    const path = addSquashMergedWorktree('just-booted');
    const young = {
      WORKTREE_BOOT_GRACE_HOURS: '24',
      WORKTREE_BOOT_EPOCH: String(NOW - 600),
    };
    const r = runPrune([], { env: young });
    expect(r.stdout, r.stdout).toContain(
      'keeping just-booted (pull request merged, but the container started 10m ago'
    );
    expect(listed()).toContain(path);
    const forced = runPrune(['--force'], { env: young });
    expect(forced.code, forced.stderr).toBe(0);
    expect(listed()).not.toContain(path);
  });

  it('removes a marked tree however young the container is', () => {
    const path = addWorktree('marked-young', { base: 'origin/main' });
    commitIn(path, 'marked-young.txt');
    git(['push', '--quiet', 'origin', 'marked-young'], path);
    expect(spawn(REMOVE, ['marked-young'], { cwd: path }).code).toBe(0);
    const r = runPrune([], {
      env: {
        WORKTREE_BOOT_GRACE_HOURS: '24',
        WORKTREE_BOOT_EPOCH: String(NOW),
      },
    });
    expect(r.stdout).toContain('removed marked-young (marked finished)');
    expect(listed()).not.toContain(path);
  });

  it('removes a tree nothing has moved for a week, whatever it holds, and keeps its branch', () => {
    const path = addWorktree('stale', { base: 'origin/main' });
    commitIn(path, 'unpushed.txt');
    const left = join(path, 'uncommitted.txt');
    writeFileSync(left, 'never committed\n');
    age(path, 9, [left]);

    const dry = runPrune(['--dry-run']);
    expect(dry.stdout, dry.stdout).toContain(
      'would remove stale (untouched 9d — 1 uncommitted change(s) discarded; 1 commit(s) on no remote, kept on branch stale)'
    );
    const r = runPrune();
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout, r.stdout).toContain('removed stale (untouched 9d');
    expect(listed()).not.toContain(path);
    expect(git(['branch', '--list', 'stale']).trim()).toBe('stale');
    git(['branch', '-D', 'stale']);
  });

  it('counts an uncommitted edit as someone working', () => {
    const path = addWorktree('edited', { base: 'origin/main' });
    commitIn(path, 'edited.txt');
    age(path, 9);
    writeFileSync(join(path, 'edited.txt'), 'changed a minute ago\n');
    const r = runPrune();
    expect(r.stdout).toContain('keeping edited (unfinished');
    expect(listed()).toContain(path);
    forgetWorktree(path);
  });

  it('gives a detached tree’s unpushed commits a branch before it goes', () => {
    const path = addWorktree('stale-detached', { detach: true, base: 'origin/main' });
    commitIn(path, 'detached.txt');
    const tip = git(['rev-parse', 'HEAD'], path).trim();
    const r = runPrune([], STALE_NOW);
    expect(r.stdout).toContain('kept on branch kept/stale-detached');
    expect(listed()).not.toContain(path);
    expect(git(['rev-parse', 'kept/stale-detached']).trim()).toBe(tip);
    git(['branch', '-D', 'kept/stale-detached']);
  });

  it('finds a pull request that merged before the newest the table holds', () => {
    const path = addWorktree('merged-long-ago', { base: 'origin/main' });
    commitIn(path, 'long-ago.txt');
    const tip = git(['rev-parse', 'HEAD'], path).trim();
    writeFileSync(MERGED_PRS, 'a'.repeat(40) + ' some/other-branch\n', { flag: 'a' });
    writeFileSync(OLDER_PRS, `${tip} merged-long-ago\n`);
    const r = runPrune();
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('removed merged-long-ago (pull request merged)');
    expect(git(['branch', '--list', 'merged-long-ago']).trim()).toBe('');
    writeFileSync(OLDER_PRS, '');
  });

  it('removes a directory git holds no entry for once it is a week old, and no sooner', () => {
    const old = join(WT, 'orphan-old');
    const fresh = join(WT, 'orphan-fresh');
    const nested = join(WT, 'seed', 'orphan-nested', 'seed');
    for (const dir of [old, fresh, nested]) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'left-behind.txt'), 'x\n');
    }
    const when = daysAgo(9);
    utimesSync(old, when, when);
    utimesSync(nested, when, when);

    const scoped = runPrune(['--under', join(WT, 'seed')]);
    expect(scoped.stdout).not.toContain('orphan');
    expect(existsSync(nested)).toBe(true);

    const dry = runPrune(['--dry-run']);
    expect(dry.stdout, dry.stdout).toContain(
      'would remove orphan orphan-old (git holds no entry for it, untouched 9d)'
    );
    expect(existsSync(old)).toBe(true);

    const r = runPrune();
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('removed orphan orphan-old');
    expect(r.stdout).toContain('removed orphan orphan-nested');
    expect(r.stdout).toContain('keeping orphan orphan-fresh');
    expect(existsSync(old)).toBe(false);
    expect(existsSync(nested)).toBe(false);
    expect(existsSync(join(WT, 'seed', 'orphan-nested'))).toBe(false);
    expect(existsSync(fresh)).toBe(true);
    rmSync(fresh, { recursive: true });
  });

  it('removes a worktree marked finished from inside it', () => {
    const path = addWorktree('marked', { base: 'origin/main' });
    commitIn(path, 'marked.txt');
    git(['push', '--quiet', 'origin', 'marked'], path);
    const mark = spawn(REMOVE, ['marked'], { cwd: path });
    expect(mark.code, mark.stderr).toBe(0);
    expect(listed()).toContain(path);

    const r = runPrune();
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('removed marked (marked finished)');
    expect(listed()).not.toContain(path);
    expect(git(['branch', '--list', 'marked']).trim()).toBe('marked');
  });

  it('takes a mark back when the worktree gains a commit', () => {
    const path = addWorktree('remarked', { base: 'origin/main' });
    commitIn(path, 'one.txt');
    git(['push', '--quiet', 'origin', 'remarked'], path);
    expect(spawn(REMOVE, ['remarked'], { cwd: path }).code).toBe(0);
    commitIn(path, 'two.txt');
    const r = runPrune();
    expect(r.stdout).toContain('keeping remarked (unfinished');
    expect(listed()).toContain(path);
    forgetWorktree(path);
  });

  it('deletes a merged local branch no worktree holds, and keeps an unmerged one', () => {
    const path = addSquashMergedWorktree('spent');
    commitIn(addWorktree('unspent', { base: 'origin/main' }), 'unspent.txt');
    forgetWorktree(path);
    forgetWorktree(join(WT, 'unspent'));
    const r = runPrune();
    expect(r.stdout).toContain('deleted branch spent');
    expect(git(['branch', '--list', 'spent']).trim()).toBe('');
    expect(git(['branch', '--list', 'unspent']).trim()).toBe('unspent');
  });

  it('removes the empty directory an editor leaves when it removes a tree itself', () => {
    const holder = join(WT, 'seed', 'archived');
    mkdirSync(holder, { recursive: true });
    expect(runPrune().code).toBe(0);
    expect(existsSync(holder)).toBe(false);
  });

  it('--auto sweeps once, quietly, then stands down for the hour', () => {
    const first = addSquashMergedWorktree('auto-one');
    const a = runPrune(['--auto']);
    expect(a.code).toBe(0);
    expect(a.stdout).toBe('');
    expect(listed()).not.toContain(first);

    const second = addSquashMergedWorktree('auto-two');
    expect(runPrune(['--auto']).code).toBe(0);
    expect(listed()).toContain(second);
    forgetWorktree(second);
  });
});

describe('worktree:list', () => {
  it('exits 0 and produces at least one output line', () => {
    const r = runScript();
    expect(r.code).toBe(0);
    expect(r.stdout.length).toBeGreaterThan(0);
  });

  it('prints each registered worktree with slug, branch, dev slot, dirty flag, merged flag, and age', () => {
    const lines = listingLines();
    expect(lines.length).toBe(worktreeCount());
    for (const line of lines) {
      const cols = parseRow(line);
      expect(cols.length).toBeGreaterThanOrEqual(6);
      expect(cols[0].length).toBeGreaterThan(0); // a non-empty path component
    }
  });

  it('reports a dirty worktree as dirty', () => {
    const path = addWorktree('dirty-fix');
    writeFileSync(join(path, 'uncommitted.txt'), 'unstaged change\n');
    const cols = rowFor('dirty-fix');
    expect(cols[3]).toBe('dirty');
  });

  it('reports detached HEAD worktrees with branch (detached) and merged —', () => {
    addWorktree('detached-fix', { detach: true });
    const cols = rowFor('detached-fix');
    expect(cols[1]).toBe('(detached)');
    expect(cols[4]).toBe('—');
  });

  it('tells a squash-merged branch from one nothing was committed to', () => {
    const merged = addSquashMergedWorktree('list-merged');
    addWorktree('list-fresh', { base: 'origin/main' });
    commitIn(addWorktree('list-open', { base: 'origin/main' }), 'open.txt');
    expect(rowFor('list-merged')[4]).toBe('merged');
    expect(rowFor('list-fresh')[4]).toBe('no-commits');
    expect(rowFor('list-open')[4]).toBe('unmerged');
    forgetWorktree(merged);
  });

  it('reports ages as non-empty durations ending in d, h, or m', () => {
    addWorktree('aged-fix');
    for (const line of listingLines()) {
      const age = parseRow(line)[5];
      expect(age).toMatch(/^\d+[dhm]$/);
    }
  });
});

describe('worktree:prune and the processes in a tree', () => {
  const exited = (child) => new Promise((resolve) => child.once('exit', resolve));

  it('keeps a finished tree something runs in, and --dry-run removes nothing', async () => {
    const path = addSquashMergedWorktree('busy-session');
    const shell = spawnChild('bash', ['-c', 'sleep 30 & wait'], { cwd: path, stdio: 'ignore' });
    try {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const r = runPrune(['--dry-run']);
      expect(r.stdout).toContain('keeping busy-session (pull request merged, but occupied');
      expect(listed()).toContain(path);
    } finally {
      shell.kill();
      await exited(shell);
    }
    forgetWorktree(path);
  });
});
