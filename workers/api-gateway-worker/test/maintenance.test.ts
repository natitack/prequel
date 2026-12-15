/** Maintenance kill-switch wiring: the gate runs before auth; `/health` passes through. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { env, exports } from 'cloudflare:workers';
import { getProduct } from '@workers/product-manifest';
import { productHost } from './helpers.js';

const NOTES_FLAG_KEY = getProduct('notes').maintenanceFlagKey;
const NOTES_HOST = productHost('notes');

// The first request pays the miniflare cold start, so the timeout is raised.
vi.setConfig({ testTimeout: 90000 });

describe('maintenance kill-switch (api-gateway)', () => {
  beforeAll(async () => {
    await env.CONTROL_KV!.put(NOTES_FLAG_KEY, 'true');
  });

  afterAll(async () => {
    await env.CONTROL_KV!.delete(NOTES_FLAG_KEY);
  });

  it('returns 503 maintenance on a gated path (before auth)', async () => {
    for (const path of ['/preferences', '/notes']) {
      const res = await exports.default.fetch(`http://localhost${path}`, {
        headers: { 'X-Forwarded-Host': NOTES_HOST },
      });
      expect(res.status).toBe(503);
      expect(res.headers.get('Retry-After')).toBe('3600');
      expect(res.headers.get('X-Maintenance')).toBe('true');
      expect(await res.json()).toEqual({
        error: 'maintenance',
        message: expect.stringContaining('maintenance'),
      });
    }
  });

  it('never gates /health, even on the product origin under maintenance', async () => {
    const res = await exports.default.fetch('http://localhost/health', {
      headers: { 'X-Forwarded-Host': NOTES_HOST },
    });
    const body = (await res.json()) as { error?: string };
    expect(body.error).not.toBe('maintenance');
  });

  it('gates the root descriptor too', async () => {
    const res = await exports.default.fetch('http://localhost/', {
      headers: { 'X-Forwarded-Host': NOTES_HOST },
    });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: 'maintenance',
      message: expect.stringContaining('maintenance'),
    });
  });

  it('never gates /health (deploy health-wait + smoke survive maintenance)', async () => {
    const res = await exports.default.fetch('http://localhost/health');
    const body = (await res.json()) as { error?: string };
    expect(body.error).not.toBe('maintenance');
  });

  it('refuses a request whose X-Forwarded-Host names no product before any flag', async () => {
    // A forged host selects no product, so it is refused with 421 before the gate.
    const res = await exports.default.fetch('http://localhost/preferences', {
      headers: { 'X-Forwarded-Host': 'evil.example.com' },
    });
    expect(res.status).toBe(421);
    expect(await res.json()).toEqual({ error: 'unknown_product' });
  });
});
