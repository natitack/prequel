/**
 * Tests for health check utilities
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  checkWorkerHealth,
  aggregateHealthStatus,
  createLeafHealthResponse,
  logHealthCheck,
  createHealthCheckLog,
  HEALTH_CHECK_TIMEOUT_MS,
} from '../health-check.js';
import type { ServiceAuthEnv } from '../../types/auth.js';
import type { HealthResponse } from '../../schemas/health.js';

// Mock environment
const createMockEnv = (): ServiceAuthEnv => ({
  GATEWAY_SECRET: 'test-gateway-secret',
  WORKER_ID: 'test-worker',
});

describe('HEALTH_CHECK_TIMEOUT_MS', () => {
  it('should be 3000ms', () => {
    expect(HEALTH_CHECK_TIMEOUT_MS).toBe(3000);
  });
});

describe('aggregateHealthStatus', () => {
  it('returns healthy when all statuses are healthy', () => {
    expect(aggregateHealthStatus(['healthy', 'healthy', 'healthy'])).toBe('healthy');
  });

  it('returns degraded when any status is degraded (no unhealthy)', () => {
    expect(aggregateHealthStatus(['healthy', 'degraded', 'healthy'])).toBe('degraded');
    expect(aggregateHealthStatus(['degraded', 'degraded'])).toBe('degraded');
  });

  it('returns unhealthy when any status is unhealthy', () => {
    expect(aggregateHealthStatus(['healthy', 'unhealthy', 'degraded'])).toBe('unhealthy');
    expect(aggregateHealthStatus(['unhealthy'])).toBe('unhealthy');
    expect(aggregateHealthStatus(['healthy', 'unhealthy'])).toBe('unhealthy');
  });

  it('returns healthy for empty array', () => {
    expect(aggregateHealthStatus([])).toBe('healthy');
  });

  it('handles single status', () => {
    expect(aggregateHealthStatus(['healthy'])).toBe('healthy');
    expect(aggregateHealthStatus(['degraded'])).toBe('degraded');
    expect(aggregateHealthStatus(['unhealthy'])).toBe('unhealthy');
  });
});

describe('checkWorkerHealth', () => {
  let mockEnv: ServiceAuthEnv;
  let mockFetcher: Fetcher;

  beforeEach(() => {
    mockEnv = createMockEnv();
    vi.clearAllMocks();
  });

  it('returns healthy status for successful response', async () => {
    const mockResponse: HealthResponse = {
      status: 'healthy',
      workerId: 'target-worker',
      timestamp: new Date().toISOString(),
      responseTimeMs: 50,
    };

    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify(mockResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker');

    expect(result.status).toBe('healthy');
    expect(result.workerId).toBe('target-worker');
    expect(result.responseTimeMs).toBeDefined();
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('returns unhealthy status for HTTP error', async () => {
    mockFetcher = {
      fetch: vi.fn(async () => new Response('Internal Server Error', { status: 500 })),
    } as unknown as Fetcher;

    const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker');

    expect(result.status).toBe('unhealthy');
    expect(result.error).toBe('HTTP 500');
    expect(result.workerId).toBe('target-worker');
  });

  it('returns unhealthy status for 404 error', async () => {
    mockFetcher = {
      fetch: vi.fn(async () => new Response('Not Found', { status: 404 })),
    } as unknown as Fetcher;

    const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker');

    expect(result.status).toBe('unhealthy');
    expect(result.error).toBe('HTTP 404');
  });

  it('reports non-negative responseTimeMs when the clock steps backwards (healthy path)', async () => {
    const t = 1700000000000;
    const spy = vi
      .spyOn(Date, 'now')
      .mockReturnValueOnce(t)
      .mockReturnValue(t - 6000);

    const mockResponse: HealthResponse = {
      status: 'healthy',
      workerId: 'target-worker',
      timestamp: new Date(t).toISOString(),
      responseTimeMs: 50,
    };
    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify(mockResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    try {
      const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker');
      expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('reports non-negative responseTimeMs when the clock steps backwards (error path)', async () => {
    const t = 1700000000000;
    const spy = vi
      .spyOn(Date, 'now')
      .mockReturnValueOnce(t)
      .mockReturnValue(t - 6000);

    mockFetcher = {
      fetch: vi.fn(async () => {
        throw new Error('Network error');
      }),
    } as unknown as Fetcher;

    try {
      const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker');
      expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('returns unhealthy status for network error', async () => {
    mockFetcher = {
      fetch: vi.fn(async () => {
        throw new Error('Network error');
      }),
    } as unknown as Fetcher;

    const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker');

    expect(result.status).toBe('unhealthy');
    expect(result.error).toBe('Network error');
    expect(result.workerId).toBe('target-worker');
  });

  it('includes deep health check data when deep=true', async () => {
    const mockResponse: HealthResponse = {
      status: 'healthy',
      workerId: 'target-worker',
      timestamp: new Date().toISOString(),
      responseTimeMs: 50,
      dependencies: [
        {
          workerId: 'nested-worker',
          status: 'healthy',
          responseTimeMs: 25,
        },
      ],
    };

    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify(mockResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker', { deep: true });

    expect(result.dependencies).toBeDefined();
    expect(result.dependencies?.[0].workerId).toBe('nested-worker');

    // Verify URL contains depth=deep
    const fetchCall = mockFetcher.fetch as ReturnType<typeof vi.fn>;
    const calledRequest = fetchCall.mock.calls[0][0] as Request;
    expect(calledRequest.url).toContain('depth=deep');
  });

  it('includes external dependency check when includeExternal=true', async () => {
    const mockResponse: HealthResponse = {
      status: 'healthy',
      workerId: 'target-worker',
      timestamp: new Date().toISOString(),
      responseTimeMs: 50,
      externalDependencies: [
        {
          name: 'nominatim-api',
          status: 'healthy',
          responseTimeMs: 100,
          lastChecked: new Date().toISOString(),
        },
      ],
    };

    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify(mockResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker', {
      includeExternal: true,
    });

    expect(result.externalDependencies).toBeDefined();
    expect(result.externalDependencies?.[0].name).toBe('nominatim-api');

    // Verify URL contains includeExternal=true
    const fetchCall = mockFetcher.fetch as ReturnType<typeof vi.fn>;
    const calledRequest = fetchCall.mock.calls[0][0] as Request;
    expect(calledRequest.url).toContain('includeExternal=true');
  });

  it('propagates degraded status', async () => {
    const mockResponse: HealthResponse = {
      status: 'degraded',
      workerId: 'target-worker',
      timestamp: new Date().toISOString(),
      responseTimeMs: 50,
    };

    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify(mockResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker');

    expect(result.status).toBe('degraded');
  });

  it('uses custom timeout when specified', async () => {
    const mockResponse: HealthResponse = {
      status: 'healthy',
      workerId: 'target-worker',
      timestamp: new Date().toISOString(),
      responseTimeMs: 50,
    };

    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify(mockResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    const result = await checkWorkerHealth(mockFetcher, mockEnv, 'target-worker', {
      timeoutMs: 5000,
    });

    expect(result.status).toBe('healthy');
  });
});

describe('createLeafHealthResponse', () => {
  it('creates healthy response for no external dependencies', () => {
    const response = createLeafHealthResponse('test-worker', '1.0');

    expect(response.status).toBe('healthy');
    expect(response.workerId).toBe('test-worker');
    expect(response.version).toBe('1.0');
    expect(response.timestamp).toBeDefined();
    expect(response.responseTimeMs).toBe(0);
    expect(response.externalDependencies).toBeUndefined();
  });

  it('creates healthy response without version', () => {
    const response = createLeafHealthResponse('test-worker');

    expect(response.status).toBe('healthy');
    expect(response.workerId).toBe('test-worker');
    expect(response.version).toBeUndefined();
  });

  it('creates degraded response when external dependency is degraded', () => {
    const response = createLeafHealthResponse('test-worker', '1.0', [
      { name: 'external-api', status: 'degraded' },
    ]);

    expect(response.status).toBe('degraded');
    expect(response.externalDependencies).toHaveLength(1);
    expect(response.externalDependencies?.[0].name).toBe('external-api');
    expect(response.externalDependencies?.[0].lastChecked).toBeDefined();
  });

  it('creates unhealthy response when external dependency is unhealthy', () => {
    const response = createLeafHealthResponse('test-worker', '1.0', [
      { name: 'external-api', status: 'unhealthy', error: 'Connection failed' },
    ]);

    expect(response.status).toBe('unhealthy');
    expect(response.externalDependencies?.[0].error).toBe('Connection failed');
  });

  it('aggregates multiple external dependencies correctly', () => {
    const response = createLeafHealthResponse('test-worker', '1.0', [
      { name: 'api-1', status: 'healthy' },
      { name: 'api-2', status: 'degraded' },
    ]);

    expect(response.status).toBe('degraded');
    expect(response.externalDependencies).toHaveLength(2);
  });

  it('uses unhealthy as overall status when any external is unhealthy', () => {
    const response = createLeafHealthResponse('test-worker', '1.0', [
      { name: 'api-1', status: 'healthy' },
      { name: 'api-2', status: 'degraded' },
      { name: 'api-3', status: 'unhealthy' },
    ]);

    expect(response.status).toBe('unhealthy');
  });
});

describe('createHealthCheckLog', () => {
  it('creates structured log entry with timestamp', () => {
    const entry = createHealthCheckLog({
      level: 'info',
      event: 'health_check_start',
      workerId: 'test-worker',
      targetWorker: 'target-worker',
    });

    expect(entry.level).toBe('info');
    expect(entry.event).toBe('health_check_start');
    expect(entry.workerId).toBe('test-worker');
    expect(entry.targetWorker).toBe('target-worker');
    expect(entry.timestamp).toBeDefined();
    expect(new Date(entry.timestamp).getTime()).not.toBeNaN();
  });

  it('creates complete log entry', () => {
    const entry = createHealthCheckLog({
      level: 'error',
      event: 'health_check_error',
      workerId: 'test-worker',
      targetWorker: 'failing-worker',
      status: 'unhealthy',
      responseTimeMs: 3000,
      error: 'Timeout',
    });

    expect(entry.level).toBe('error');
    expect(entry.status).toBe('unhealthy');
    expect(entry.responseTimeMs).toBe(3000);
    expect(entry.error).toBe('Timeout');
  });
});

describe('logHealthCheck', () => {
  it('logs info level to console.log', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    logHealthCheck({
      level: 'info',
      event: 'health_check_start',
      workerId: 'test-worker',
      targetWorker: 'target-worker',
    });

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('"event":"health_check_start"')
    );
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('"workerId":"test-worker"'));
    consoleSpy.mockRestore();
  });

  it('logs warn level to console.warn', () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    logHealthCheck({
      level: 'warn',
      event: 'health_check_complete',
      workerId: 'test-worker',
      status: 'degraded',
    });

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('"level":"warn"'));
    consoleSpy.mockRestore();
  });

  it('logs error level to console.error', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    logHealthCheck({
      level: 'error',
      event: 'health_check_error',
      workerId: 'test-worker',
      error: 'Connection failed',
    });

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('"level":"error"'));
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('"error":"Connection failed"'));
    consoleSpy.mockRestore();
  });

  it('includes timestamp in JSON log', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    logHealthCheck({
      level: 'info',
      event: 'health_check_start',
      workerId: 'test-worker',
    });

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('"timestamp"'));
    consoleSpy.mockRestore();
  });
});
