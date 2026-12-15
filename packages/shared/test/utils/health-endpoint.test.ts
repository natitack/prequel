import { describe, it, expect } from 'vitest';
import { d1HealthProbe } from '../../src/utils/health-endpoint.js';

/** Minimal D1 stand-in: only `prepare(...).first()` is exercised by the probe. */
function fakeDb(first: () => Promise<unknown>): D1Database {
  return { prepare: () => ({ first }) } as unknown as D1Database;
}

describe('d1HealthProbe', () => {
  it('reports healthy on a successful SELECT 1', async () => {
    const result = await d1HealthProbe(fakeDb(async () => ({ 1: 1 })));
    expect(result.name).toBe('d1-database');
    expect(result.status).toBe('healthy');
    expect(typeof result.responseTimeMs).toBe('number');
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
    expect(() => new Date(result.lastChecked ?? '').toISOString()).not.toThrow();
    expect(result.error).toBeUndefined();
  });

  it('uses a custom dependency name when provided', async () => {
    const result = await d1HealthProbe(
      fakeDb(async () => null),
      'health-db'
    );
    expect(result.name).toBe('health-db');
    expect(result.status).toBe('healthy');
  });

  it('reports unhealthy with the error message on failure', async () => {
    const result = await d1HealthProbe(
      fakeDb(async () => {
        throw new Error('connection refused');
      })
    );
    expect(result.status).toBe('unhealthy');
    expect(result.error).toBe('connection refused');
  });

  it('falls back to "Unknown error" for non-Error throws', async () => {
    const result = await d1HealthProbe(
      fakeDb(async () => {
        throw 'string failure';
      })
    );
    expect(result.status).toBe('unhealthy');
    expect(result.error).toBe('Unknown error');
  });
});
