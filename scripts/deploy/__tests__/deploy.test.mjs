import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  BOOTSTRAP_TTL_MS,
  bootstrapToken,
  parseDeployArgs,
  planSecrets,
  withSubdomain,
} from '../deploy.mjs';

describe('parseDeployArgs', () => {
  it('defaults to production with no owner and no bootstrap', () => {
    expect(parseDeployArgs([])).toEqual({ env: 'production', owner: undefined, bootstrap: false });
  });

  it('takes staging, an owner and a bootstrap request', () => {
    expect(
      parseDeployArgs(['--env', 'staging', '--owner', 'me@example.com', '--bootstrap'])
    ).toEqual({
      env: 'staging',
      owner: 'me@example.com',
      bootstrap: true,
    });
  });

  it('refuses an environment it cannot deploy', () => {
    expect(() => parseDeployArgs(['--env', 'local'])).toThrow(/production, staging/);
  });

  it('refuses an owner that is not one email address', () => {
    expect(() => parseDeployArgs(['--owner', 'a@example.com,b@example.com'])).toThrow(
      /not an email/
    );
    expect(() => parseDeployArgs(['--owner', 'nobody'])).toThrow(/not an email/);
  });

  it('refuses an unknown flag', () => {
    expect(() => parseDeployArgs(['--force'])).toThrow();
  });
});

describe('withSubdomain', () => {
  const text = "export const WORKERS_DEV_SUBDOMAIN = 'your-subdomain';\n";

  it('replaces the subdomain and nothing else', () => {
    expect(withSubdomain(text, 'acme')).toBe("export const WORKERS_DEV_SUBDOMAIN = 'acme';\n");
  });

  it('is a no-op when the value already matches', () => {
    expect(withSubdomain(text, 'your-subdomain')).toBe(text);
  });

  it('returns null when the constant is gone', () => {
    expect(withSubdomain('export const OTHER = 1;\n', 'acme')).toBeNull();
  });

  it('refuses a value that would break out of the string', () => {
    expect(() => withSubdomain(text, "x'; process.exit(); '")).toThrow(
      /not a workers.dev subdomain/
    );
  });
});

describe('planSecrets', () => {
  let n = 0;
  const random = () => `r${++n}`;
  const opts = {
    ownerEnvVars: ['NOTES_OWNER_EMAILS'],
    allowedOrigins: 'https://a.example',
    random,
  };

  it('sets nothing when every worker has every secret', () => {
    const workers = [{ dir: 'gw', required: ['GATEWAY_SECRET'], present: ['GATEWAY_SECRET'] }];
    expect(planSecrets(workers, opts)).toEqual({ plan: {}, needsOwner: false });
  });

  it('regenerates a shared secret on every worker when one lacks it', () => {
    n = 0;
    const workers = [
      { dir: 'gw', required: ['GATEWAY_SECRET'], present: ['GATEWAY_SECRET'] },
      { dir: 'notes', required: ['GATEWAY_SECRET'], present: [] },
    ];
    const { plan } = planSecrets(workers, opts);
    expect(plan).toEqual({ gw: { GATEWAY_SECRET: 'r1' }, notes: { GATEWAY_SECRET: 'r1' } });
  });

  it('derives the allowed origins and asks for the owner when none is given', () => {
    const workers = [
      { dir: 'gw', required: ['ALLOWED_ORIGINS', 'NOTES_OWNER_EMAILS'], present: [] },
    ];
    const { plan, needsOwner } = planSecrets(workers, opts);
    expect(plan).toEqual({ gw: { ALLOWED_ORIGINS: 'https://a.example' } });
    expect(needsOwner).toBe(true);
  });

  it('uses the owner it is given', () => {
    const workers = [{ dir: 'gw', required: ['NOTES_OWNER_EMAILS'], present: [] }];
    expect(planSecrets(workers, { ...opts, owner: 'me@example.com' })).toEqual({
      plan: { gw: { NOTES_OWNER_EMAILS: 'me@example.com' } },
      needsOwner: false,
    });
  });

  it('refuses a secret it has no rule for, rather than deploying without it', () => {
    const workers = [{ dir: 'gw', required: ['STRIPE_KEY'], present: [] }];
    expect(() => planSecrets(workers, opts)).toThrow(/no rule for secret STRIPE_KEY/);
  });

  it('generates 64 hex characters by default', () => {
    const workers = [{ dir: 'gw', required: ['BETTER_AUTH_SECRET'], present: [] }];
    const { plan } = planSecrets(workers, { ownerEnvVars: [], allowedOrigins: '' });
    expect(plan.gw.BETTER_AUTH_SECRET).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('bootstrapToken', () => {
  it('stores only the hash of the token, with its expiry', () => {
    const { token, secret } = bootstrapToken(1_000, new Uint8Array(32).fill(7));
    const [hash, expiry] = secret.split('.');
    expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(Number(expiry)).toBe(1_000 + BOOTSTRAP_TTL_MS);
    expect(secret).not.toContain(token);
  });

  it('draws a different token each time', () => {
    expect(bootstrapToken().token).not.toBe(bootstrapToken().token);
  });
});
