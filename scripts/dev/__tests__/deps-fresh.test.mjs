import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { staleDependencies } from '../deps-fresh.mjs';

const REPO = join(process.cwd(), '..');
const files = (map) => (p) => {
  const hit = Object.entries(map).find(([suffix]) => p.endsWith(suffix));
  if (!hit) throw new Error('ENOENT');
  return hit[1];
};

describe('staleDependencies', () => {
  it('is null when the install matches the lockfile', () => {
    const read = files({ 'pnpm-lock.yaml': 'v1', '.pnpm/lock.yaml': 'v1' });
    expect(staleDependencies('/r', read)).toBeNull();
  });

  it('compares the last document: the one before it locks pnpm itself and is not installed', () => {
    const read = files({
      'pnpm-lock.yaml': '---\npnpm: 12\n\n---\nv1',
      '.pnpm/lock.yaml': 'v1',
    });
    expect(staleDependencies('/r', read)).toBeNull();
  });

  it('names `pnpm install` when a pull changed the lockfile', () => {
    const read = files({ '/r/pnpm-lock.yaml': 'v2', '.pnpm/lock.yaml': 'v1' });
    expect(staleDependencies('/r', read)).toMatch(/changed since the last install.*pnpm install/);
  });

  it('names `pnpm install` when nothing is installed, and says nothing outside a pnpm checkout', () => {
    expect(staleDependencies('/r', files({ 'pnpm-lock.yaml': 'v1' }))).toMatch(/pnpm install/);
    expect(staleDependencies('/r', files({}))).toBeNull();
  });
});

describe('wt_is_dev_comm', () => {
  it('accepts a real node process, whatever name this Node gives its main thread', async () => {
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)']);
    try {
      await new Promise((r) => setTimeout(r, 200));
      const r = spawnSync('bash', ['-c', '. "$LIB" && wt_is_dev_comm "$PID" && echo dev'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          LIB: `${REPO}/scripts/lib/worktree.sh`,
          PID: String(child.pid),
        },
      });
      expect(r.stdout.trim()).toBe('dev');
    } finally {
      child.kill();
    }
  });
});
