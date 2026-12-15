import { describe, expect, it } from 'vitest';
import { secretsRequiredFindings } from '../secrets-required.mjs';
import { readAllWorkerConfigs } from '../wrangler-scan.mjs';

/**
 * Product-wiring C24, off synthetic configs: each rule fires on the shape it
 * names and on nothing else.
 */

/** A config as `readWorkerConfig` returns it, reduced to what C24 reads. */
function worker(dir, { local = null, staging = [], production = [], vars = {}, envs = true } = {}) {
  return {
    dir,
    hasEnvBlock: { local: true, staging: envs, production: envs },
    secretsRequired: {
      local,
      staging: envs ? staging : null,
      production: envs ? production : null,
    },
    varNames: { local: vars.local ?? [], staging: vars.staging ?? [], production: [] },
  };
}

const OPTS = {
  gatewayDir: 'gw',
  gatewayNeeds: ['GATEWAY_SECRET', 'EMAIL_FROM'],
};
const run = (workers, opts = {}) =>
  secretsRequiredFindings(Object.fromEntries(workers.map((w) => [w.dir, w])), {
    ...OPTS,
    ...opts,
  });
const GATEWAY = worker('gw', { local: ['GATEWAY_SECRET', 'EMAIL_FROM'] });

describe('secretsRequiredFindings', () => {
  it('finds nothing in a correctly declared mesh, SPA hosts with no [secrets] included', () => {
    expect(run([GATEWAY, worker('spa', { staging: null, production: null })])).toEqual([]);
  });

  it('(a) names every manifest secret missing from the gateway', () => {
    const findings = run([worker('gw', { local: ['GATEWAY_SECRET'] })], {
      gatewayNeeds: ['GATEWAY_SECRET', 'EMAIL_FROM', 'E2E_TEST_SECRET', 'EMAIL_FROM'],
    });
    expect(findings).toHaveLength(1);
    expect(findings[0].file).toBe('workers/gw/wrangler.toml');
    expect(findings[0].message).toMatch(/lacks E2E_TEST_SECRET, EMAIL_FROM —/);
  });

  it('(a) treats a gateway with no [secrets] as lacking all of them', () => {
    const [finding] = run([worker('gw')]);
    expect(finding.message).toMatch(/lacks EMAIL_FROM, GATEWAY_SECRET/);
  });

  it('(b) wants [env.*.secrets] beside a top-level [secrets], in each env it defines', () => {
    const findings = run([GATEWAY, worker('w', { local: ['A'], production: null })]);
    expect(findings.map((f) => f.message)).toEqual([
      expect.stringMatching(/^declares \[secrets\] but not \[env\.production\.secrets\]/),
    ]);
    expect(run([GATEWAY, worker('w', { local: ['A'], envs: false })])).toEqual([]);
  });

  it('(b) refuses a deployed env that requires anything, [secrets] at top level or not', () => {
    const findings = run([GATEWAY, worker('w', { staging: ['A', 'B'], production: null })]);
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toMatch(
      /^\[env\.staging\.secrets\] requires A, B — wrangler deploy/
    );
    expect(findings[0].fix).toBe('set [env.staging.secrets] required = []');
  });

  it('(c) refuses a name both required and set by [vars] in the same env', () => {
    const findings = run([
      GATEWAY,
      worker('w', { local: ['A', 'WORKER_ID'], vars: { local: ['WORKER_ID'], staging: ['A'] } }),
    ]);
    expect(findings.map((f) => f.message)).toEqual([
      '[secrets] requires WORKER_ID, which its [vars] also sets — wrangler rejects a name bound twice',
    ]);
  });

  it('(a) counts a name the gateway sets in [vars] as bound', () => {
    const gateway = worker('gw', { local: ['GATEWAY_SECRET'], vars: { local: ['EMAIL_FROM'] } });
    expect(run([gateway])).toEqual([]);
  });
});

describe('the repository’s own wrangler configs', () => {
  const configs = readAllWorkerConfigs();

  it('declare [secrets] only on backends, never on an asset host', () => {
    const declaring = Object.values(configs)
      .filter((cfg) => cfg.secretsRequired.local !== null)
      .map((cfg) => cfg.dir);
    expect(declaring).toContain('api-gateway-worker');
    for (const dir of declaring) expect(configs[dir].hasAssets.local).toBe(false);
  });

  it('pass every rule that needs no manifest', () => {
    expect(
      secretsRequiredFindings(configs, {
        gatewayDir: 'api-gateway-worker',
        gatewayNeeds: [],
      })
    ).toEqual([]);
  });
});
