import { describe, expect, it } from 'vitest';

import { env } from 'cloudflare:test';

import { scaledHookBudget, warmUpBudget } from '../fs-scaled-budget';

describe('scaledHookBudget', () => {
  it('returns 720_000 (6×) for a 9p mount', () => {
    expect(scaledHookBudget('9p')).toBe(720_000);
  });

  it('returns 120_000 (1×) for ext4', () => {
    expect(scaledHookBudget('ext4')).toBe(120_000);
  });

  it('returns 720_000 (6×) for every slow-fs type dev-start.sh scales', () => {
    for (const t of [
      '0x01021997',
      '0x01021997-extended',
      'virtiofs',
      'cifs',
      'smb3',
      'nfs',
      'nfs4',
      'fuse.drvfs',
      'fuse.sshfs',
    ]) {
      expect(scaledHookBudget(t)).toBe(720_000);
    }
  });

  it('returns 120_000 (1×) for recognised fast local filesystems', () => {
    for (const t of ['xfs', 'btrfs', 'tmpfs', 'overlay']) {
      expect(scaledHookBudget(t)).toBe(120_000);
    }
  });

  it('returns 120_000 (1×) for an unrecognised fs type', () => {
    expect(scaledHookBudget('bogus-fs')).toBe(120_000);
  });
});

describe('warmUpBudget', () => {
  it('parses the WARM_UP_BUDGET binding when present', () => {
    expect(warmUpBudget({ WARM_UP_BUDGET: '720000' })).toBe(720_000);
  });

  it('returns 120_000 when the binding is absent', () => {
    expect(warmUpBudget({})).toBe(120_000);
    expect(warmUpBudget(undefined)).toBe(120_000);
  });
});

describe('WARM_UP_BUDGET pool binding', () => {
  it('carries the derived budget', () => {
    const binding: unknown = env.WARM_UP_BUDGET;
    expect(typeof binding).toBe('string');
    expect(Number(JSON.parse(env.WARM_UP_BUDGET))).toBeGreaterThanOrEqual(120_000);
  });
});
