import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import type { WorkerHealth, AggregateHealthResponse } from '@workers/shared';
import {
  healthQuerySchema,
  checkWorkerHealth,
  aggregateHealthStatus,
  logHealthCheck,
} from '@workers/shared';
import type { Env, AppVariables } from '../env.js';
import { realmBindingReport } from '../auth.js';

const health = new Hono<{ Bindings: Env; Variables: AppVariables }>();

/**
 * A realm whose `AUTH_DB_<REALM>` is unbound cannot authenticate its product's users, so the
 * product is down, not degraded: hence `unhealthy` and the 503 it drives. Checked here, not at
 * boot, so one missing binding cannot 500 every request. Presence only: `/health` is polled often.
 */
function authRealmsHealth(env: Env): WorkerHealth {
  const { realms, missing } = realmBindingReport(env);
  if (missing.length === 0) {
    return { workerId: 'auth-realms', status: 'healthy', responseTimeMs: 0 };
  }
  return {
    workerId: 'auth-realms',
    status: 'unhealthy',
    responseTimeMs: 0,
    error:
      `${realms.length - missing.length}/${realms.length} realms bound; missing ` +
      missing.map((m) => `${m.binding} (realm "${m.realm}")`).join(', ') +
      ' — add to workers/api-gateway-worker/wrangler.toml, then ' +
      '`pnpm check:product-wiring -- --only C2`',
  };
}

/** GET `/`: the aggregate health of every downstream worker, and this gateway. */
health.get('/', zValidator('query', healthQuerySchema), async (c) => {
  const startTime = Date.now();
  const { includeExternal } = c.req.valid('query');

  const services: Record<string, WorkerHealth> = {};
  let healthyCount = 0;
  let degradedCount = 0;
  let unhealthyCount = 0;

  // Every downstream worker, in parallel: a worker missing from this list would read as healthy.
  // Kept at `deep: false` with a 3s timeout: this endpoint is polled every 5 seconds per deploy.
  const DOWNSTREAM: ReadonlyArray<readonly [string, Fetcher | undefined]> = [
    ['notes-worker', c.env.NOTES_WORKER],
  ];

  const checks = await Promise.all(
    DOWNSTREAM.map(async ([workerId, fetcher]): Promise<[string, WorkerHealth]> => {
      // A binding absent from this deploy is reported, not skipped, so no worker drops out unseen.
      if (fetcher === undefined) {
        return [
          workerId,
          {
            workerId,
            status: 'unhealthy',
            responseTimeMs: 0,
            error: `${workerId} service binding is not configured on this deployment`,
          },
        ];
      }
      return [
        workerId,
        await checkWorkerHealth(fetcher, c.env, workerId, {
          deep: false,
          includeExternal: includeExternal === 'true',
          timeoutMs: 3000,
        }),
      ];
    })
  );

  for (const [workerId, result] of checks) services[workerId] = result;

  // Config-derived, not a network call. Assigned before the counting loop so `summary` sees it.
  services['auth-realms'] = authRealmsHealth(c.env);

  Object.values(services).forEach((s) => {
    if (s.status === 'healthy') healthyCount++;
    else if (s.status === 'degraded') degradedCount++;
    else unhealthyCount++;
  });

  const totalResponseTimeMs = Date.now() - startTime;
  const overallStatus = aggregateHealthStatus(Object.values(services).map((s) => s.status));

  const totalServices = Object.keys(services).length + 1;

  logHealthCheck({
    level: overallStatus === 'unhealthy' ? 'error' : overallStatus === 'degraded' ? 'warn' : 'info',
    event: 'health_check_complete',
    workerId: c.env.WORKER_ID,
    status: overallStatus,
    responseTimeMs: totalResponseTimeMs,
  });

  const statusCode = overallStatus === 'unhealthy' ? 503 : 200;

  const response: AggregateHealthResponse = {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    totalResponseTimeMs,
    services: {
      // The key is a stable contract; the value's `workerId` shows which deployment answered.
      'api-gateway-worker': {
        workerId: c.env.WORKER_ID,
        status: 'healthy',
        responseTimeMs: 0,
      },
      ...services,
    },
    summary: {
      healthy: healthyCount + 1, // +1 for api-gateway-worker
      degraded: degradedCount,
      unhealthy: unhealthyCount,
      total: totalServices,
    },
  };

  return c.json(response, statusCode);
});

export default health;
