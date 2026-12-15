import { afterAll, describe, expect, it } from 'vitest';
import { kvFindings, parseKvNamespaces } from '../check-kv-namespaces.mjs';
import { fixtureTrees, run, stage, write } from './oracle-fixture.mjs';

const trees = fixtureTrees('kv-namespaces');
afterAll(trees.cleanup);

const namespace = (over = {}) => ({
  binding: 'CACHE_KV',
  concern: 'a cache',
  boundBy: ['cache-worker'],
  envs: ['local', 'staging', 'production'],
  ...over,
});

const toml = ({ extra = '', stagingId = false } = {}) =>
  [
    'name = "cache-worker"',
    '[[kv_namespaces]]',
    'binding = "CACHE_KV"',
    extra,
    '[env.staging]',
    '[[env.staging.kv_namespaces]]',
    'binding = "CACHE_KV"',
    ...(stagingId ? [`id = "${'c'.repeat(32)}"`] : []),
    '[env.production]',
    '[[env.production.kv_namespaces]]',
    'binding = "CACHE_KV"',
    '',
  ].join('\n');

const findings = (wrangler = toml(), namespaces = [namespace()]) =>
  kvFindings({ namespaces }, { 'cache-worker': parseKvNamespaces(wrangler) });

describe('kvFindings', () => {
  it('accepts a registry and a wrangler config that agree in every env', () => {
    expect(findings()).toEqual([]);
  });

  it('refuses a committed id or preview_id, naming worker, env and binding', () => {
    expect(findings(toml({ stagingId: true }))).toEqual([
      expect.stringMatching(
        /^workers\/cache-worker\/wrangler\.toml \[staging\] "CACHE_KV" sets id — remove it/
      ),
    ]);
    expect(findings(toml({ extra: `preview_id = "${'b'.repeat(32)}"` }))).toEqual([
      expect.stringContaining('[local] "CACHE_KV" sets preview_id'),
    ]);
  });

  it('refuses a toml binding the registry does not declare', () => {
    const wrangler = `${toml()}[[kv_namespaces]]\nbinding = "ROGUE_KV"\n`;
    expect(findings(wrangler)).toEqual([
      expect.stringContaining('"ROGUE_KV" is not declared in config/kv-namespaces.json'),
    ]);
  });

  it('refuses a binding in a worker or env the registry does not name', () => {
    expect(findings(toml(), [namespace({ boundBy: ['other-worker'] })])).toContain(
      `workers/cache-worker/wrangler.toml [local] "CACHE_KV" is bound here, but config/kv-namespaces.json's boundBy for it omits "cache-worker"`
    );
    expect(findings(toml(), [namespace({ envs: ['local', 'staging'] })])).toEqual([
      expect.stringContaining('does not declare it for [production]'),
    ]);
  });

  it('refuses a declared namespace a worker does not bind', () => {
    const unbound = toml().replace('[[env.production.kv_namespaces]]\nbinding = "CACHE_KV"\n', '');
    expect(findings(unbound)).toEqual([
      'workers/cache-worker/wrangler.toml [production] does not bind "CACHE_KV", which config/kv-namespaces.json declares there',
    ]);
  });

  it('refuses a registry entry with no concern, a duplicate, or an unknown env', () => {
    const out = findings(toml(), [
      namespace({ concern: '' }),
      namespace({ envs: ['local', 'staging', 'production', 'preview'] }),
    ]);
    expect(out).toEqual(
      expect.arrayContaining([
        expect.stringContaining('"CACHE_KV" has no `concern`'),
        expect.stringContaining('declares "CACHE_KV" twice'),
        expect.stringContaining('names unknown env "preview"'),
      ])
    );
  });
});

describe('check-kv-namespaces.mjs', () => {
  const tree = (wrangler) => {
    const root = trees.tree();
    const oracle = stage(root, 'scripts/oracles/check-kv-namespaces.mjs');
    write(root, 'config/kv-namespaces.json', JSON.stringify({ namespaces: [namespace()] }));
    write(root, 'workers/cache-worker/wrangler.toml', wrangler);
    return run(process.execPath, [oracle], { cwd: root });
  };

  it('exits 0 and says how many namespaces it checked', () => {
    const r = tree(toml());
    expect(r.code).toBe(0);
    expect(r.out).toContain('in sync with the wrangler configs (1 namespaces checked)');
  });

  it('exits 1 and lists each problem', () => {
    const r = tree(toml({ stagingId: true }));
    expect(r.code).toBe(1);
    expect(r.out).toContain('1 problem(s). Reconcile config/kv-namespaces.json');
  });
});
