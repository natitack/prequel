/**
 * The env validator — what the gateway refuses to boot without.
 *
 * It validates once per isolate, on the first request that passes, so the
 * refusal case runs first: a failed validation leaves it armed.
 */

import { describe, it, expect } from 'vitest';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import worker from '../src/index.js';
import { gatewayEnvSchema } from '../src/env-schema.js';
import type { Env } from '../src/env.js';

/** Vars and bindings a fresh deploy may lack: none of them may be required to boot. */
const OPTIONAL = [
  'EMAIL',
  'EMAIL_FROM',
  'CONTROL_KV',
  'ALLOWED_ORIGINS',
  'NOTES_OWNER_EMAILS',
  'DEV_SLOT',
  'STACK_PUBLIC_BASE',
];

async function healthWith(requestEnv: Record<string, unknown>): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request('http://localhost/health'),
    requestEnv as unknown as Env,
    ctx
  );
  await waitOnExecutionContext(ctx);
  return res;
}

describe('envValidator', () => {
  it('refuses to serve without a required secret, naming nothing', async () => {
    const withoutSecret = Object.fromEntries(
      Object.entries(env as unknown as Record<string, unknown>).filter(
        ([key]) => key !== 'GATEWAY_SECRET'
      )
    );
    const res = await healthWith(withoutSecret);
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('Service misconfigured');
  });

  it('refuses to serve in staging without BETTER_AUTH_SECRET', async () => {
    const res = await healthWith({
      ...(env as unknown as Record<string, unknown>),
      ENVIRONMENT: 'staging',
      BETTER_AUTH_SECRET: undefined,
    });
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('Service misconfigured');
  });

  it('boots with none of the optional vars or bindings', async () => {
    const stripped = Object.fromEntries(
      Object.entries(env as unknown as Record<string, unknown>).filter(
        ([key]) => !OPTIONAL.includes(key)
      )
    );
    for (const key of OPTIONAL) expect(stripped).not.toHaveProperty(key);
    const res = await healthWith(stripped);
    expect(res.status).toBe(200);
  });
});

describe('gatewayEnvSchema — BETTER_AUTH_SECRET', () => {
  const base = { GATEWAY_SECRET: 'g', EMAIL_FROM: 'from@example.com' };

  it.each(['staging', 'production', 'prod', 'Production'])(
    'requires it when ENVIRONMENT is %s',
    (environment) => {
      const result = gatewayEnvSchema.safeParse({ ...base, ENVIRONMENT: environment });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.path.join('.'))).toEqual(['BETTER_AUTH_SECRET']);
    }
  );

  it('rejects an empty one', () => {
    const result = gatewayEnvSchema.safeParse({
      ...base,
      ENVIRONMENT: 'production',
      BETTER_AUTH_SECRET: '',
    });
    expect(result.success).toBe(false);
  });

  it('accepts one in production', () => {
    const result = gatewayEnvSchema.safeParse({
      ...base,
      ENVIRONMENT: 'production',
      BETTER_AUTH_SECRET: 's'.repeat(32),
    });
    expect(result.success).toBe(true);
  });

  it('does not require it in local, where test-login signs with a fixed fallback', () => {
    expect(gatewayEnvSchema.safeParse({ ...base, ENVIRONMENT: 'local' }).success).toBe(true);
  });
});
