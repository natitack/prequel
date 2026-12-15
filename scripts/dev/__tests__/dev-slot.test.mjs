/**
 * dev-slot.mjs: which slot a stack takes, what its lease records, and how a dead lease is
 * reclaimed. Every case runs against its own XDG_CACHE_HOME and from a throwaway git repository,
 * so the suite never touches a real lease or names a real worktree.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';

const SUT = join(REPO_ROOT, 'scripts', 'dev', 'dev-slot.mjs');
const ROOT = mkdtempSync(join(tmpdir(), 'dev-slot-test-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/** A git repository to stand in for a worktree; its path is what a lease records. */
function repo(name) {
  const dir = join(ROOT, name);
  mkdirSync(dir, { recursive: true });
  spawnSync('git', ['init', '-q', '-b', `branch-${name}`, dir]);
  // A branch name exists only once it has a commit.
  const who = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  spawnSync('git', ['-C', dir, ...who, 'commit', '-q', '--allow-empty', '-m', 'seed']);
  return dir;
}

/** A clean environment: the ambient slot of a running stack must not leak into a case. */
function env(cache, extra = {}) {
  const base = { ...process.env, XDG_CACHE_HOME: cache };
  delete base.DEV_SLOT;
  delete base.DEV_PORT_OFFSET;
  return { ...base, ...extra };
}

/** One run of the CLI from `cwd`, against the slot directory under `cache`. */
function slot(cache, cwd, args, extra = {}) {
  const r = spawnSync('node', [SUT, ...args], { cwd, env: env(cache, extra), encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout };
}

const exported = (out, name) => out.match(new RegExp(`^export ${name}=(\\S*)`, 'm'))?.[1];
const ownerFile = (cache, n) => join(cache, 'prequel', 'dev-slots', String(n), 'owner.json');
const LIVE = ['--pid', String(process.pid)];

describe('dev-slot acquire', () => {
  it('takes the first free slot and binds the base ports', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const r = slot(cache, repo('a1'), ['acquire', ...LIVE, '--shell']);
    expect(r.status, r.out).toBe(0);
    expect(exported(r.out, 'DEV_SLOT')).toBe('0');
    expect(exported(r.out, 'DEV_PORT_OFFSET')).toBe('0');
    expect(exported(r.out, 'WRANGLER_REGISTRY_PATH')).toMatch(/prequel\/wrangler-registry\//);
  });

  it('takes the slot DEV_SLOT names, offset by 1000 per slot', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const r = slot(cache, repo('a2'), ['acquire', ...LIVE, '--shell'], { DEV_SLOT: '2' });
    expect(exported(r.out, 'DEV_SLOT')).toBe('2');
    expect(exported(r.out, 'DEV_PORT_OFFSET')).toBe('2000');
  });

  it('records the worktree, its branch and the caller pid in the lease', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const dir = repo('a3');
    slot(cache, dir, ['acquire', ...LIVE], { DEV_SLOT_NOW: '1000' });
    const owner = JSON.parse(readFileSync(ownerFile(cache, 0), 'utf8'));
    expect(owner).toMatchObject({ branch: 'branch-a3', pid: process.pid, slot: 0, offset: 0 });
    expect(owner.startedAt).toBe(1000);
  });

  it('is sticky: a second acquire from the same worktree keeps its slot', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const dir = repo('a4');
    slot(cache, dir, ['acquire', ...LIVE], { DEV_SLOT: '1' });
    const again = slot(cache, dir, ['acquire', ...LIVE, '--json']);
    expect(JSON.parse(again.stdout).slot).toBe(1);
  });

  it('gives another worktree the next slot, and refuses it one that is held', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    slot(cache, repo('a5'), ['acquire', ...LIVE]);
    const next = slot(cache, repo('a6'), ['acquire', ...LIVE]);
    expect(next.out).toMatch(/^slot 1 \(offset \+1000/);
    const held = slot(cache, repo('a7'), ['acquire', ...LIVE], { DEV_SLOT: '0' });
    expect(held.status).toBe(1);
    expect(held.out).toMatch(/slot 0 is held by a5 \(branch-a5\)/);
  });

  it('refuses a DEV_SLOT out of range with usage status 2', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const r = slot(cache, repo('a8'), ['acquire', ...LIVE], { DEV_SLOT: '9' });
    expect(r.status).toBe(2);
    expect(r.out).toMatch(/DEV_SLOT must be 0\.\.2 \(got 9\)/);
  });

  it('names every holder and the way out when no slot is free', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    for (const n of ['f1', 'f2', 'f3']) slot(cache, repo(n), ['acquire', ...LIVE]);
    const r = slot(cache, repo('f4'), ['acquire', ...LIVE]);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/No dev slot free \(3\/3 in use\)/);
    expect(r.out).toMatch(/f3 \(branch-f3\)/);
    expect(r.out).toMatch(/dev-slot\.mjs reap/);
  });
});

describe('dev-slot leases that died', () => {
  /** A lease whose pid is gone, recorded for `worktree`. */
  function deadLease(cache, n, worktree) {
    mkdirSync(join(cache, 'prequel', 'dev-slots', String(n)), { recursive: true });
    const owner = { worktree, branch: 'gone', pid: 2 ** 22 + 7, slot: n, offset: n * 1000 };
    writeFileSync(ownerFile(cache, n), JSON.stringify(owner));
  }

  it('acquire reclaims a lease whose worktree is gone', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    deadLease(cache, 0, join(ROOT, 'no-such-tree'));
    const r = slot(cache, repo('d1'), ['acquire', ...LIVE, '--json']);
    expect(JSON.parse(r.stdout).slot).toBe(0);
  });

  it('list marks a lease with a dead pid stale, and reap releases it', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const dir = repo('d2');
    deadLease(cache, 1, dir);
    const rows = JSON.parse(slot(cache, dir, ['list', '--json']).stdout);
    expect(rows.map((r) => r.free)).toEqual([true, true, true]);
    expect(rows[1].stale).toMatch(/is gone and no port in slot 1 is listening/);
    expect(slot(cache, dir, ['list']).out).toMatch(/slot 1 .*STALE: pid/);
    expect(slot(cache, dir, ['reap']).out).toMatch(/reclaimed slot 1 .*reaped 1 slot\(s\)/s);
    expect(slot(cache, dir, ['reap']).out).toMatch(/nothing to reap/);
  });
});

describe('dev-slot current, release and registry-path', () => {
  it('current names the slot this worktree holds, and exits 1 when it holds none', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const dir = repo('c1');
    const none = slot(cache, dir, ['current']);
    expect(none.status).toBe(1);
    expect(none.out).toMatch(/no slot held by this worktree/);
    slot(cache, dir, ['acquire', ...LIVE]);
    const mine = slot(cache, dir, ['current']);
    expect(mine.status).toBe(0);
    expect(mine.out).toMatch(/^slot 0 \(offset \+0\) — c1 \(branch-c1\)/);
    expect(JSON.parse(slot(cache, dir, ['current', '--json']).stdout).slot).toBe(0);
    expect(slot(cache, dir, ['list']).out).toMatch(/slot 0 .*c1 \(branch-c1\)\s+\d+[smh]/);
  });

  it('release frees this worktree slot and leaves another one alone', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const mine = repo('r1');
    slot(cache, repo('r2'), ['acquire', ...LIVE]);
    slot(cache, mine, ['acquire', ...LIVE]);
    expect(slot(cache, mine, ['release']).out).toMatch(/released slot 1/);
    const rows = JSON.parse(slot(cache, mine, ['list', '--json']).stdout);
    expect(rows.map((r) => r.free)).toEqual([false, true, true]);
    expect(slot(cache, mine, ['release', '--quiet']).out).toBe('');
  });

  it('prints the per-worktree wrangler registry path', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const r = slot(cache, repo('p1'), ['registry-path']);
    expect(r.out.trim()).toMatch(/prequel\/wrangler-registry\/p1-[0-9a-f]{8}$/);
  });

  it('refuses an unknown command with usage status 2', () => {
    const cache = mkdtempSync(join(ROOT, 'cache.'));
    const r = slot(cache, repo('u1'), ['frobnicate']);
    expect(r.status).toBe(2);
    expect(r.out).toMatch(/unknown command 'frobnicate'/);
  });
});
