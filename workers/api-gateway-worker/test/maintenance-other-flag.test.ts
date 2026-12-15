/**
 * Maintenance kill-switch, keyed per product: a flag the manifest gives no product leaves notes
 * traffic flowing. Its own file: the gate caches each flag per isolate, and each file gets a
 * fresh isolate.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { env, exports } from 'cloudflare:workers';
import { getProduct } from '@workers/product-manifest';
import { productHost } from './helpers.js';

const OTHER_FLAG_KEY = 'maintenance:other:enabled';

// The first request pays the miniflare cold start, so the timeout is raised.
vi.setConfig({ testTimeout: 90000 });

describe('maintenance kill-switch (a flag notes does not read)', () => {
  beforeAll(async () => {
    expect(getProduct('notes').maintenanceFlagKey).not.toBe(OTHER_FLAG_KEY);
    await env.CONTROL_KV!.put(OTHER_FLAG_KEY, 'true');
  });

  afterAll(async () => {
    await env.CONTROL_KV!.delete(OTHER_FLAG_KEY);
  });

  it("does NOT gate notes traffic: notes's host reads notes's flag, which is off", async () => {
    const res = await exports.default.fetch('http://localhost/notes', {
      headers: { 'X-Forwarded-Host': productHost('notes') },
    });
    expect(res.status).toBe(401);
  });
});
