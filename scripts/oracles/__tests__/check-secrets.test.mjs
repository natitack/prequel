import { describe, expect, it } from 'vitest';

import { GATEWAY_DIR, localPresentNames, missingFrom, run } from '../check-secrets.mjs';

const manifest = await import('../../../packages/product-manifest/dist/index.js').catch(() => null);

/** A gateway config as `readWorkerConfig` returns it, reduced to what this oracle reads. */
const config = ({ vars = [], secrets = null } = {}) => ({
  varNames: { local: vars, staging: [], production: [] },
  secretsRequired: { local: secrets, staging: [], production: [] },
});

/** A log that records each line it is handed, by level. */
const recorder = () => {
  const lines = [];
  const at = (level) => (text) => lines.push({ level, text });
  return { lines, log: { info: at('info'), error: at('error') } };
};

const required = [
  { name: 'GATEWAY_SECRET', source: 'base', note: 'service-to-service auth' },
  { name: 'EMAIL_FROM', source: 'base', note: 'default auth From address' },
  { name: 'NOTES_OWNER_EMAILS', source: 'product', product: 'notes', note: 'owners' },
];
const deps = (gateway) => ({
  requiredSecretsForEnv: (env) => (env === 'local' ? required : []),
  readConfig: (dir) => {
    expect(dir).toBe(GATEWAY_DIR);
    return gateway;
  },
});

describe('localPresentNames', () => {
  it('is what [vars] sets and what [secrets] requires, and nothing else', () => {
    const present = localPresentNames(
      config({ vars: ['EMAIL_FROM'], secrets: ['GATEWAY_SECRET'] })
    );
    expect([...present].sort()).toEqual(['EMAIL_FROM', 'GATEWAY_SECRET']);
  });

  it('treats a worker with no [secrets] table as binding only its [vars]', () => {
    expect([...localPresentNames(config({ vars: ['A'] }))]).toEqual(['A']);
  });

  it('ignores the shell: a name only the environment sets is still missing', () => {
    process.env.SECRETS_CHECK_TEST_ONLY = 'set';
    const present = localPresentNames(config());
    delete process.env.SECRETS_CHECK_TEST_ONLY;
    expect(missingFrom([{ name: 'SECRETS_CHECK_TEST_ONLY' }], present)).toHaveLength(1);
  });
});

describe('run', () => {
  it('passes, and says so, when every required name is bound', () => {
    const { lines, log } = recorder();
    const gateway = config({
      vars: ['EMAIL_FROM'],
      secrets: ['GATEWAY_SECRET', 'NOTES_OWNER_EMAILS'],
    });
    expect(run([], { ...deps(gateway), log })).toBe(0);
    expect(lines).toEqual([{ level: 'info', text: expect.stringMatching(/^✓ .* all 3 secrets/) }]);
  });

  it('fails, naming each missing name with its source and the fix', () => {
    const { lines, log } = recorder();
    expect(run([], { ...deps(config({ vars: ['EMAIL_FROM'] })), log })).toBe(1);
    const text = lines.map((l) => l.text).join('\n');
    expect(text).toContain('2 required secret(s)');
    expect(text).toContain('GATEWAY_SECRET  (base)');
    expect(text).toContain('NOTES_OWNER_EMAILS  (product:notes)');
    expect(text).toContain('[secrets] required in workers/api-gateway-worker/wrangler.toml');
    expect(lines.every((l) => l.level === 'error')).toBe(true);
  });

  it('prints names only as JSON, and still fails on a missing one', () => {
    const { lines, log } = recorder();
    expect(run(['--json'], { ...deps(config({ secrets: ['GATEWAY_SECRET'] })), log })).toBe(1);
    expect(JSON.parse(lines[0].text)).toEqual({
      required: ['GATEWAY_SECRET', 'EMAIL_FROM', 'NOTES_OWNER_EMAILS'],
      missing: ['EMAIL_FROM', 'NOTES_OWNER_EMAILS'],
    });
  });

  // The manifest's dist exists once `secrets:check` or a build has run; skipped, visibly, before.
  it.skipIf(!manifest)('passes on this tree', () => {
    const { log } = recorder();
    expect(run([], { requiredSecretsForEnv: manifest.requiredSecretsForEnv, log })).toBe(0);
  });
});
