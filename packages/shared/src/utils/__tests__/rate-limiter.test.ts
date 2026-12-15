import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixedWorkersKVStore } from '../rate-limiter.js';

/** A KV namespace in a Map, recording each put's TTL. */
function fakeKV() {
  const data = new Map<string, string>();
  const ttls: number[] = [];
  const kv = {
    get: vi.fn((key: string) => {
      const raw = data.get(key);
      return Promise.resolve(raw === undefined ? null : JSON.parse(raw));
    }),
    put: vi.fn((key: string, value: string, options: { expirationTtl: number }) => {
      data.set(key, value);
      ttls.push(options.expirationTtl);
      return Promise.resolve();
    }),
    delete: vi.fn((key: string) => {
      data.delete(key);
      return Promise.resolve();
    }),
  };
  return { kv: kv as unknown as KVNamespace, data, ttls, raw: kv };
}

describe('FixedWorkersKVStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-23T12:00:10.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('counts within one epoch-aligned window, under its prefix', async () => {
    const { kv, data } = fakeKV();
    const store = new FixedWorkersKVStore({ namespace: kv, prefix: 'p:' });
    store.init({ windowMs: 60_000 });
    expect(await store.get('ip')).toBeUndefined();
    await store.increment('ip');
    const second = await store.increment('ip');
    expect(second.totalHits).toBe(2);
    expect(second.resetTime).toEqual(new Date('2026-10-23T12:01:00.000Z'));
    expect([...data.keys()]).toEqual(['p:ip']);
    expect((await store.get('ip'))?.totalHits).toBe(2);
  });

  it('starts over in the next window, whatever the stored record says', async () => {
    const { kv } = fakeKV();
    const store = new FixedWorkersKVStore({ namespace: kv });
    store.init({ windowMs: 60_000 });
    await store.increment('ip');
    await store.increment('ip');
    vi.setSystemTime(new Date('2026-10-23T12:01:00.000Z'));
    expect(await store.get('ip')).toBeUndefined();
    expect((await store.increment('ip')).totalHits).toBe(1);
  });

  it('never writes a TTL under KV’s 60-second floor, even for a short window', async () => {
    const { kv, ttls } = fakeKV();
    const store = new FixedWorkersKVStore({ namespace: kv });
    store.init({ windowMs: 5_000 });
    await store.increment('ip');
    expect(ttls).toEqual([60]);
  });

  it('falls back to a minute when init is never called or names no window', async () => {
    const { kv } = fakeKV();
    const store = new FixedWorkersKVStore({ namespace: kv });
    expect((await store.increment('ip')).resetTime).toEqual(new Date('2026-10-23T12:01:00.000Z'));
    store.init({ windowMs: 0 });
    expect((await store.increment('ip')).totalHits).toBe(2);
  });

  it('decrements no lower than zero, does nothing for an absent key, and resets a key', async () => {
    const { kv, data } = fakeKV();
    const store = new FixedWorkersKVStore({ namespace: kv });
    store.init({ windowMs: 60_000 });
    await store.decrement('none');
    expect(data.size).toBe(0);
    await store.increment('ip');
    await store.decrement('ip');
    await store.decrement('ip');
    expect((await store.get('ip'))?.totalHits).toBe(0);
    await store.resetKey('ip');
    expect(await store.get('ip')).toBeUndefined();
  });

  it('ignores a record it did not write', async () => {
    const { kv, data } = fakeKV();
    const store = new FixedWorkersKVStore({ namespace: kv });
    data.set('hrl:ip', JSON.stringify({ totalHits: 9 }));
    expect(await store.get('ip')).toBeUndefined();
  });

  it('fails open on a KV read or write that throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { kv, raw } = fakeKV();
    raw.get.mockRejectedValueOnce(new Error('kv down'));
    raw.put.mockRejectedValueOnce('kv down');
    const store = new FixedWorkersKVStore({ namespace: kv });
    expect((await store.increment('ip')).totalHits).toBe(1);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
