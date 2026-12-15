/**
 * Health Endpoint Factory Tests
 * Tests for the createHealthEndpointHandler factory
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { createHealthEndpointHandler, d1HealthProbe } from '../health-endpoint.js';
import { healthQuerySchema } from '../../schemas/health.js';
import type { D1Database } from '@cloudflare/workers-types';

/** Shape the handler responds with, as far as these tests assert on it. */
type HealthBody = {
  status: string;
  workerId: string;
  version: string;
  timestamp: string;
  responseTimeMs: number;
  externalDependencies: { name: string; status: string; error?: string }[];
  dependencies: { workerId: string; status: string; error?: string }[];
};

interface TestEnv {
  WORKER_ID: string;
}

describe('createHealthEndpointHandler', () => {
  let app: Hono<{ Bindings: TestEnv }>;
  let mockEnv: TestEnv;

  beforeEach(() => {
    mockEnv = {
      WORKER_ID: 'test-worker',
    };

    app = new Hono<{ Bindings: TestEnv }>();
  });

  describe('basic health check', () => {
    it('should return healthy status with minimal config', async () => {
      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler<TestEnv>({
          getWorkerId: (env) => env.WORKER_ID,
        })
      );

      const response = await app.request('/health', {}, mockEnv);
      expect(response.status).toBe(200);

      const data = await response.json<HealthBody>();
      expect(data.status).toBe('healthy');
      expect(data.workerId).toBe('test-worker');
      expect(data.timestamp).toBeDefined();
      expect(data.responseTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('should include version when provided', async () => {
      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler<TestEnv>({
          getWorkerId: (env) => env.WORKER_ID,
          version: '2.0.0',
        })
      );

      const response = await app.request('/health', {}, mockEnv);
      const data = await response.json<HealthBody>();
      expect(data.version).toBe('2.0.0');
    });

    it('should handle default query params', async () => {
      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler<TestEnv>({
          getWorkerId: (env) => env.WORKER_ID,
        })
      );

      const response = await app.request('/health', {}, mockEnv);
      const data = await response.json<HealthBody>();

      // With default params (shallow, no external), should not include these
      expect(data.externalDependencies).toBeUndefined();
      expect(data.dependencies).toBeUndefined();
    });
  });

  describe('external dependency checks', () => {
    it('should not call checkExternalDependencies when includeExternal=false', async () => {
      const mockCheckExternal = vi.fn().mockResolvedValue([
        {
          name: 'test-api',
          status: 'healthy',
          lastChecked: new Date().toISOString(),
        },
      ]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkExternalDependencies: mockCheckExternal,
        })
      );

      await app.request('/health', {}, mockEnv);
      expect(mockCheckExternal).not.toHaveBeenCalled();
    });

    it('should call checkExternalDependencies when includeExternal=true', async () => {
      const mockCheckExternal = vi.fn().mockResolvedValue([
        {
          name: 'test-api',
          status: 'healthy',
          responseTimeMs: 50,
          lastChecked: new Date().toISOString(),
        },
      ]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkExternalDependencies: mockCheckExternal,
        })
      );

      const response = await app.request('/health?includeExternal=true', {}, mockEnv);
      const data = await response.json<HealthBody>();

      expect(mockCheckExternal).toHaveBeenCalledWith(mockEnv);
      expect(data.externalDependencies).toHaveLength(1);
      expect(data.externalDependencies[0].name).toBe('test-api');
    });

    it('should aggregate status with external dependency status', async () => {
      const mockCheckExternal = vi.fn().mockResolvedValue([
        {
          name: 'failing-api',
          status: 'unhealthy',
          error: 'Connection refused',
          lastChecked: new Date().toISOString(),
        },
      ]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkExternalDependencies: mockCheckExternal,
        })
      );

      const response = await app.request('/health?includeExternal=true', {}, mockEnv);
      const data = await response.json<HealthBody>();

      expect(data.status).toBe('unhealthy');
      expect(data.externalDependencies[0].status).toBe('unhealthy');
    });

    it('should handle errors in checkExternalDependencies', async () => {
      const mockCheckExternal = vi.fn().mockRejectedValue(new Error('Check failed'));

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkExternalDependencies: mockCheckExternal,
        })
      );

      const response = await app.request('/health?includeExternal=true', {}, mockEnv);
      const data = await response.json<HealthBody>();

      expect(data.status).toBe('unhealthy');
      expect(data.externalDependencies).toHaveLength(1);
      expect(data.externalDependencies[0].name).toBe('external-check');
      expect(data.externalDependencies[0].error).toBe('Check failed');
    });
  });

  describe('downstream worker checks', () => {
    it('should not call checkDownstreamWorkers when depth=shallow', async () => {
      const mockCheckDownstream = vi.fn().mockResolvedValue([
        {
          workerId: 'downstream-worker',
          status: 'healthy',
        },
      ]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkDownstreamWorkers: mockCheckDownstream,
        })
      );

      await app.request('/health', {}, mockEnv);
      expect(mockCheckDownstream).not.toHaveBeenCalled();
    });

    it('should call checkDownstreamWorkers when depth=deep', async () => {
      const mockCheckDownstream = vi.fn().mockResolvedValue([
        {
          workerId: 'downstream-worker',
          status: 'healthy',
          responseTimeMs: 25,
        },
      ]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkDownstreamWorkers: mockCheckDownstream,
        })
      );

      const response = await app.request('/health?depth=deep', {}, mockEnv);
      const data = await response.json<HealthBody>();

      expect(mockCheckDownstream).toHaveBeenCalledWith(mockEnv, { includeExternal: false });
      expect(data.dependencies).toHaveLength(1);
      expect(data.dependencies[0].workerId).toBe('downstream-worker');
    });

    it('should pass includeExternal option to checkDownstreamWorkers', async () => {
      const mockCheckDownstream = vi.fn().mockResolvedValue([]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkDownstreamWorkers: mockCheckDownstream,
        })
      );

      await app.request('/health?depth=deep&includeExternal=true', {}, mockEnv);

      expect(mockCheckDownstream).toHaveBeenCalledWith(mockEnv, { includeExternal: true });
    });

    it('should aggregate status with downstream worker status', async () => {
      const mockCheckDownstream = vi.fn().mockResolvedValue([
        {
          workerId: 'healthy-worker',
          status: 'healthy',
        },
        {
          workerId: 'degraded-worker',
          status: 'degraded',
        },
      ]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkDownstreamWorkers: mockCheckDownstream,
        })
      );

      const response = await app.request('/health?depth=deep', {}, mockEnv);
      const data = await response.json<HealthBody>();

      expect(data.status).toBe('degraded');
    });

    it('should handle errors in checkDownstreamWorkers', async () => {
      const mockCheckDownstream = vi.fn().mockRejectedValue(new Error('Worker unreachable'));

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkDownstreamWorkers: mockCheckDownstream,
        })
      );

      const response = await app.request('/health?depth=deep', {}, mockEnv);
      const data = await response.json<HealthBody>();

      expect(data.status).toBe('unhealthy');
      expect(data.dependencies).toHaveLength(1);
      expect(data.dependencies[0].workerId).toBe('downstream-check');
      expect(data.dependencies[0].error).toBe('Worker unreachable');
    });
  });

  describe('combined checks', () => {
    it('should check both external and downstream when both configured and requested', async () => {
      const mockCheckExternal = vi
        .fn()
        .mockResolvedValue([
          { name: 'api', status: 'healthy', lastChecked: new Date().toISOString() },
        ]);
      const mockCheckDownstream = vi
        .fn()
        .mockResolvedValue([{ workerId: 'worker', status: 'healthy' }]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkExternalDependencies: mockCheckExternal,
          checkDownstreamWorkers: mockCheckDownstream,
        })
      );

      const response = await app.request('/health?depth=deep&includeExternal=true', {}, mockEnv);
      const data = await response.json<HealthBody>();

      expect(mockCheckExternal).toHaveBeenCalled();
      expect(mockCheckDownstream).toHaveBeenCalled();
      expect(data.externalDependencies).toHaveLength(1);
      expect(data.dependencies).toHaveLength(1);
      expect(data.status).toBe('healthy');
    });

    it('should return worst status when multiple failures occur', async () => {
      const mockCheckExternal = vi
        .fn()
        .mockResolvedValue([
          { name: 'api', status: 'degraded', lastChecked: new Date().toISOString() },
        ]);
      const mockCheckDownstream = vi
        .fn()
        .mockResolvedValue([{ workerId: 'worker', status: 'unhealthy', error: 'Timeout' }]);

      app.get(
        '/health',
        zValidator('query', healthQuerySchema),
        createHealthEndpointHandler({
          getWorkerId: (env) => env.WORKER_ID,
          checkExternalDependencies: mockCheckExternal,
          checkDownstreamWorkers: mockCheckDownstream,
        })
      );

      const response = await app.request('/health?depth=deep&includeExternal=true', {}, mockEnv);
      const data = await response.json<HealthBody>();

      // unhealthy is worse than degraded
      expect(data.status).toBe('unhealthy');
    });
  });
});

describe('clamped elapsed durations', () => {
  it('reports responseTimeMs as zero when the wall clock stepped backwards during the handler', async () => {
    const t = 1700000000000;
    const spy = vi
      .spyOn(Date, 'now')
      .mockReturnValueOnce(t)
      .mockReturnValue(t - 6000);

    const handlerApp = new Hono<{ Bindings: TestEnv }>();
    handlerApp.get(
      '/health',
      zValidator('query', healthQuerySchema),
      createHealthEndpointHandler<TestEnv>({
        getWorkerId: (env) => env.WORKER_ID,
      })
    );

    try {
      const response = await handlerApp.request('/health', {}, { WORKER_ID: 'test-worker' });
      const data = await response.json<HealthBody>();
      expect(data.responseTimeMs).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('reports responseTimeMs as zero when the wall clock stepped backwards during d1HealthProbe success', async () => {
    const t = 1700000000000;
    const spy = vi
      .spyOn(Date, 'now')
      .mockReturnValueOnce(t)
      .mockReturnValue(t - 6000);

    const mockDb = {
      prepare: vi.fn(() => ({ first: async () => null })),
    } as unknown as D1Database;

    try {
      const result = await d1HealthProbe(mockDb);
      expect(result.responseTimeMs).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('reports responseTimeMs as zero when the wall clock stepped backwards during d1HealthProbe error', async () => {
    const t = 1700000000000;
    const spy = vi
      .spyOn(Date, 'now')
      .mockReturnValueOnce(t)
      .mockReturnValue(t - 6000);

    const failingDb = {
      prepare: vi.fn(() => ({
        first: async () => {
          throw new Error('d1 unavailable');
        },
      })),
    } as unknown as D1Database;

    try {
      const result = await d1HealthProbe(failingDb);
      expect(result.status).toBe('unhealthy');
      expect(result.responseTimeMs).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });
});
