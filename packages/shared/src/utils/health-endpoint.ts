/**
 * Creates the `/health` handler, which aggregates the external and downstream checks it is given.
 */

import type { Context } from 'hono';
import type {
  HealthResponse,
  HealthStatus,
  ExternalDependencyHealth,
  WorkerHealth,
} from '../schemas/health.js';
import { aggregateHealthStatus } from './health-check.js';
import { clampedElapsed } from './clamped-elapsed.js';

export interface HealthEndpointConfig<E extends object> {
  getWorkerId: (env: E) => string;

  version?: string;

  /** Runs when `includeExternal=true`. */
  checkExternalDependencies?: (env: E) => Promise<ExternalDependencyHealth[]>;

  /** Runs when `depth=deep`. */
  checkDownstreamWorkers?: (
    env: E,
    options: { includeExternal: boolean }
  ) => Promise<WorkerHealth[]>;
}

/**
 * Mount behind `zValidator('query', healthQuerySchema)`. Omit both optional checks for a leaf
 * worker.
 */
export function createHealthEndpointHandler<E extends object>(
  config: HealthEndpointConfig<E>
): (c: Context<{ Bindings: E }>) => Promise<Response> {
  const { getWorkerId, version, checkExternalDependencies, checkDownstreamWorkers } = config;

  return async (c) => {
    const startTime = Date.now();

    const { depth, includeExternal } = (
      c.req as unknown as { valid: (type: string) => { depth?: string; includeExternal?: string } }
    ).valid('query');

    const isDeep = depth === 'deep';
    const shouldCheckExternal = includeExternal === 'true';

    const statuses: HealthStatus[] = ['healthy']; // Start with base healthy status
    let externalDependencies: ExternalDependencyHealth[] | undefined;
    let dependencies: WorkerHealth[] | undefined;

    if (shouldCheckExternal && checkExternalDependencies) {
      try {
        externalDependencies = await checkExternalDependencies(c.env);
        statuses.push(...externalDependencies.map((d) => d.status));
      } catch (error) {
        externalDependencies = [
          {
            name: 'external-check',
            status: 'unhealthy',
            error: error instanceof Error ? error.message : 'Unknown error',
            lastChecked: new Date().toISOString(),
          },
        ];
        statuses.push('unhealthy');
      }
    }

    if (isDeep && checkDownstreamWorkers) {
      try {
        dependencies = await checkDownstreamWorkers(c.env, {
          includeExternal: shouldCheckExternal,
        });
        statuses.push(...dependencies.map((d) => d.status));
      } catch (error) {
        dependencies = [
          {
            workerId: 'downstream-check',
            status: 'unhealthy',
            error: error instanceof Error ? error.message : 'Unknown error',
          },
        ];
        statuses.push('unhealthy');
      }
    }

    const responseTimeMs = clampedElapsed(startTime);
    const status = aggregateHealthStatus(statuses);

    const response: HealthResponse = {
      status,
      workerId: getWorkerId(c.env),
      version,
      timestamp: new Date().toISOString(),
      responseTimeMs,
      ...(externalDependencies && { externalDependencies }),
      ...(dependencies && { dependencies }),
    };

    return c.json(response);
  };
}

/** Runs `SELECT 1` and reports `healthy` or `unhealthy` with the round-trip latency. */
export async function d1HealthProbe(
  db: D1Database,
  name = 'd1-database'
): Promise<ExternalDependencyHealth> {
  const startTime = Date.now();
  try {
    await db.prepare('SELECT 1').first();
    return {
      name,
      status: 'healthy',
      responseTimeMs: clampedElapsed(startTime),
      lastChecked: new Date().toISOString(),
    };
  } catch (error) {
    return {
      name,
      status: 'unhealthy',
      responseTimeMs: clampedElapsed(startTime),
      error: error instanceof Error ? error.message : 'Unknown error',
      lastChecked: new Date().toISOString(),
    };
  }
}
