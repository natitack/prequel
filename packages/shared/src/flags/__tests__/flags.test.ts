import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';
import { parseFlag } from '../parse-flag.js';
import { FLAGS, getFlagDefinition, type FlagDefinition } from '../registry.js';
import { createFlagReader, resolveFlagSource, type FlagEnv, type FlagReader } from '../reader.js';
import { flagsMiddleware, flagGate } from '../middleware.js';

interface TestEnv extends FlagEnv {
  DEBUG_AUTH_TOKEN?: string;
  FLAGS_KV?: KVNamespace;
}

function kvFrom(store: Record<string, string>, opts?: { throwOnGet?: boolean }): KVNamespace {
  return {
    get: (k: string) => {
      if (opts?.throwOnGet) return Promise.reject(new Error('kv down'));
      return Promise.resolve(store[k] ?? null);
    },
  } as unknown as KVNamespace;
}

describe('parseFlag', () => {
  it('treats true/1 (case/space-tolerant) as ON, everything else OFF', () => {
    for (const on of ['true', 'TRUE', ' 1 ', 'True\n']) expect(parseFlag(on)).toBe(true);
    for (const off of ['false', '0', '', 'yes', null, undefined])
      expect(parseFlag(off)).toBe(false);
  });
});

describe('registry', () => {
  it('exposes the initial flags and getFlagDefinition throws on unknown', () => {
    expect(FLAGS.map((f) => f.key)).toEqual(['platform.debugEndpoints']);
    expect(getFlagDefinition('platform.debugEndpoints').exposeToClient).toBe(false);
    // @ts-expect-error unknown key
    expect(() => getFlagDefinition('nope')).toThrow(/unknown flag key/);
  });
});

describe('createFlagReader — source resolution', () => {
  it('env-kind flags are ON when the var is non-empty, OFF when absent', async () => {
    const on = createFlagReader<TestEnv>({ env: { DEBUG_AUTH_TOKEN: 't' } });
    expect(await on.isEnabled('platform.debugEndpoints')).toBe(true);
    const off = createFlagReader<TestEnv>({ env: {} });
    expect(await off.isEnabled('platform.debugEndpoints')).toBe(false);
  });

  it('getClientFlags returns only exposeToClient flags', async () => {
    const registry: FlagDefinition[] = [
      { key: 'x.public', description: '', source: { kind: 'env', key: 'P' }, exposeToClient: true },
      {
        key: 'x.private',
        description: '',
        source: { kind: 'env', key: 'Q' },
        exposeToClient: false,
      },
    ];
    const reader = createFlagReader<TestEnv & { P?: string; Q?: string }>({
      env: { P: 'p', Q: 'q' },
      registry,
    });
    expect(await reader.getClientFlags()).toEqual({ 'x.public': true });
    // The real registry exposes nothing to the browser.
    expect(
      await createFlagReader<TestEnv>({ env: { DEBUG_AUTH_TOKEN: 'd' } }).getClientFlags()
    ).toEqual({});
  });

  it('getAll returns every flag', async () => {
    const reader = createFlagReader<TestEnv>({ env: { DEBUG_AUTH_TOKEN: 't' } });
    const all = await reader.getAll();
    expect(all['platform.debugEndpoints']).toBe(true);
    expect(Object.keys(all)).toHaveLength(1);
  });
});

describe('createFlagReader — live KV override', () => {
  it('a KV override wins over the source value (force-off and force-on)', async () => {
    const forceOff = createFlagReader<TestEnv>({
      env: { DEBUG_AUTH_TOKEN: 't', FLAGS_KV: kvFrom({ 'flag:platform.debugEndpoints': 'false' }) },
      getKv: (e) => e.FLAGS_KV,
    });
    expect(await forceOff.isEnabled('platform.debugEndpoints')).toBe(false); // source on, override off

    const forceOn = createFlagReader<TestEnv>({
      env: { FLAGS_KV: kvFrom({ 'flag:platform.debugEndpoints': 'true' }) },
      getKv: (e) => e.FLAGS_KV,
    });
    expect(await forceOn.isEnabled('platform.debugEndpoints')).toBe(true); // source off, override on
  });

  it('fails open to the source value when KV.get throws', async () => {
    const reader = createFlagReader<TestEnv>({
      env: { DEBUG_AUTH_TOKEN: 't', FLAGS_KV: kvFrom({}, { throwOnGet: true }) },
      getKv: (e) => e.FLAGS_KV,
    });
    expect(await reader.isEnabled('platform.debugEndpoints')).toBe(true); // KV down -> source
  });

  it('caches the KV read within the TTL window (one read per key)', async () => {
    const get = vi.fn().mockResolvedValue('true');
    const kv = { get } as unknown as KVNamespace;
    const reader = createFlagReader<TestEnv>({
      env: { FLAGS_KV: kv },
      getKv: (e) => e.FLAGS_KV,
    });
    await reader.isEnabled('platform.debugEndpoints');
    await reader.isEnabled('platform.debugEndpoints');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('with cacheTtlMs 0 does not cache', async () => {
    const get = vi.fn().mockResolvedValue('true');
    const reader = createFlagReader<TestEnv>({
      env: { FLAGS_KV: { get } as unknown as KVNamespace },
      getKv: (e) => e.FLAGS_KV,
      cacheTtlMs: 0,
    });
    await reader.isEnabled('platform.debugEndpoints');
    await reader.isEnabled('platform.debugEndpoints');
    expect(get).toHaveBeenCalledTimes(2);
  });
});

describe('resolveSourceBase — static and predicate/kv kinds', () => {
  it('honors static, custom env predicate, and kv-default flags', async () => {
    const registry: FlagDefinition[] = [
      {
        key: 'x.static',
        description: '',
        source: { kind: 'static', value: true },
        exposeToClient: false,
      },
      {
        key: 'x.pred',
        description: '',
        source: { kind: 'env', key: 'N', predicate: (r) => (r ?? '').length > 3 },
        exposeToClient: false,
      },
      {
        key: 'x.kv',
        description: '',
        source: { kind: 'kv', default: true },
        exposeToClient: false,
      },
    ];
    const reader = createFlagReader<TestEnv & { N?: string }>({ env: { N: 'abcd' }, registry });
    expect(await reader.isEnabled('x.static' as never)).toBe(true);
    expect(await reader.isEnabled('x.pred' as never)).toBe(true);
    expect(await reader.isEnabled('x.kv' as never)).toBe(true);

    const shortPred = createFlagReader<TestEnv & { N?: string }>({ env: { N: 'ab' }, registry });
    expect(await shortPred.isEnabled('x.pred' as never)).toBe(false);
  });
});

describe('resolveFlagSource — synchronous, source-only resolution', () => {
  it('resolves env-kind flags byte-identically to the ad-hoc presence checks', () => {
    expect(resolveFlagSource<TestEnv>({ DEBUG_AUTH_TOKEN: '' }, 'platform.debugEndpoints')).toBe(
      false
    );
    // platform.debugEndpoints ← DEBUG_AUTH_TOKEN (mirrors the debug-auth guard)
    expect(resolveFlagSource<TestEnv>({}, 'platform.debugEndpoints')).toBe(false);
    expect(resolveFlagSource<TestEnv>({ DEBUG_AUTH_TOKEN: 't' }, 'platform.debugEndpoints')).toBe(
      true
    );
  });

  it('ignores live KV overrides (source value only) and throws on an unknown key', () => {
    // A KV override never reaches this path — it is the hot-path counterpart.
    const registry: FlagDefinition[] = [
      {
        key: 'x.static',
        description: '',
        source: { kind: 'static', value: true },
        exposeToClient: false,
      },
      {
        key: 'x.kv',
        description: '',
        source: { kind: 'kv', default: true },
        exposeToClient: false,
      },
    ];
    expect(resolveFlagSource<TestEnv>({}, 'x.static' as never, registry)).toBe(true);
    expect(resolveFlagSource<TestEnv>({}, 'x.kv' as never, registry)).toBe(true);
    expect(() => resolveFlagSource<TestEnv>({}, 'nope' as never)).toThrow(/unknown flag key/);
  });
});

describe('flagGate + flagsMiddleware', () => {
  it('gates a route when the flag is OFF and passes through when ON', async () => {
    const app = new Hono<{ Bindings: TestEnv; Variables: { flags?: FlagReader } }>();
    app.use('*', flagsMiddleware<TestEnv>({ getKv: (e) => e.FLAGS_KV }));
    app.use(
      '/gated/*',
      flagGate<TestEnv>({
        flag: 'platform.debugEndpoints',
        respond: (c) => c.json({ error: 'unavailable' }, 503),
      })
    );
    app.get('/gated/status', (c) => c.json({ ok: true }));

    const off = await app.fetch(new Request('http://x/gated/status'), {} as TestEnv);
    expect(off.status).toBe(503);
    expect(await off.json()).toEqual({ error: 'unavailable' });

    const on = await app.fetch(new Request('http://x/gated/status'), {
      DEBUG_AUTH_TOKEN: 't',
    } as TestEnv);
    expect(on.status).toBe(200);
  });

  it('flagGate self-provisions a reader when none is on the context', async () => {
    const app = new Hono<{ Bindings: TestEnv }>();
    app.use(
      '/x',
      flagGate<TestEnv>({ flag: 'platform.debugEndpoints', respond: (c) => c.text('off', 503) })
    );
    app.get('/x', (c) => c.text('on'));
    const res = await app.fetch(new Request('http://x/x'), { DEBUG_AUTH_TOKEN: 't' } as TestEnv);
    expect(res.status).toBe(200);
  });
});
