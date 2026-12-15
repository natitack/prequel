/**
 * Validates that the fake service bindings in vitest.config.ts return what the shared Zod schemas
 * describe. A fake must keep the real worker's response shape, or gateway tests pass against a
 * stale fake while real responses have changed.
 */

import { describe, it, expect } from 'vitest';
import { checkWorkerHealth, healthResponseSchema } from '@workers/shared';
import { env } from 'cloudflare:workers';

describe('Contract: notes-worker fake', () => {
  it('GET /health matches healthResponseSchema', async () => {
    const response = await env.NOTES_WORKER.fetch('https://notes-worker/health');
    expect(response.status).toBe(200);
    const parsed = healthResponseSchema.safeParse(await response.json());
    expect(parsed.success ? null : parsed.error.issues).toBeNull();
  });

  it('reads as healthy through the check the gateway’s /health runs', async () => {
    const result = await checkWorkerHealth(env.NOTES_WORKER, env, 'notes-worker', {
      timeoutMs: 3000,
    });
    expect(result.status).toBe('healthy');
  });
});
