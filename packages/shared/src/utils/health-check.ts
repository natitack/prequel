/**
 * Health check utilities for service binding chain monitoring
 */
import type { ServiceAuthEnv } from '../types/auth.js';
import type { HealthResponse, HealthStatus, WorkerHealth } from '../schemas/health.js';
import { signGatewayRequest } from './internal-auth.js';
import { clampedElapsed } from './clamped-elapsed.js';

/**
 * Default timeout for health checks (fast to avoid blocking)
 */
export const HEALTH_CHECK_TIMEOUT_MS = 3000;

export interface HealthCheckOptions {
  timeoutMs?: number;
  deep?: boolean;
  includeExternal?: boolean;
}

export interface HealthCheckLogEntry {
  level: 'info' | 'warn' | 'error';
  event: 'health_check_start' | 'health_check_complete' | 'health_check_error';
  workerId: string;
  targetWorker?: string;
  status?: HealthStatus;
  responseTimeMs?: number;
  error?: string;
  timestamp: string;
}

export function createHealthCheckLog(
  entry: Omit<HealthCheckLogEntry, 'timestamp'>
): HealthCheckLogEntry {
  return {
    ...entry,
    timestamp: new Date().toISOString(),
  };
}

export function logHealthCheck(entry: Omit<HealthCheckLogEntry, 'timestamp'>): void {
  const log = createHealthCheckLog(entry);
  const logMessage = JSON.stringify(log);

  switch (log.level) {
    case 'error':
      console.error(logMessage);
      break;
    case 'warn':
      console.warn(logMessage);
      break;
    default:
      console.log(logMessage);
  }
}

/**
 * Check health of a downstream worker via service binding
 */
export async function checkWorkerHealth(
  fetcher: Fetcher,
  env: ServiceAuthEnv,
  targetWorkerId: string,
  options: HealthCheckOptions = {}
): Promise<WorkerHealth> {
  const startTime = Date.now();
  const { timeoutMs = HEALTH_CHECK_TIMEOUT_MS, deep = false, includeExternal = false } = options;

  logHealthCheck({
    level: 'info',
    event: 'health_check_start',
    workerId: env.WORKER_ID,
    targetWorker: targetWorkerId,
  });

  try {
    const queryParams = new URLSearchParams();
    if (deep) queryParams.set('depth', 'deep');
    if (includeExternal) queryParams.set('includeExternal', 'true');

    const url = `https://stub/health?${queryParams.toString()}`;
    const request = new Request(url);

    // Sign with the gateway token; a health check has no user context.
    const signedRequest = signGatewayRequest(request, env.GATEWAY_SECRET, env.WORKER_ID);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // Clone request to add signal (can't modify signed request directly)
      const requestWithSignal = new Request(signedRequest, {
        signal: controller.signal,
      });

      const response = await fetcher.fetch(requestWithSignal);
      clearTimeout(timeoutId);

      // `clampedElapsed` keeps the value non-negative, since `Date.now()` can step backwards.
      // A step still undercounts a duration, so the clamp is a floor, not an accurate value.
      const responseTimeMs = clampedElapsed(startTime);

      if (!response.ok) {
        const error = `HTTP ${response.status}`;
        logHealthCheck({
          level: 'error',
          event: 'health_check_error',
          workerId: env.WORKER_ID,
          targetWorker: targetWorkerId,
          error,
          responseTimeMs,
        });

        return {
          workerId: targetWorkerId,
          status: 'unhealthy',
          responseTimeMs,
          error,
        };
      }

      const healthData = (await response.json()) as HealthResponse;

      logHealthCheck({
        level:
          healthData.status === 'unhealthy'
            ? 'error'
            : healthData.status === 'degraded'
              ? 'warn'
              : 'info',
        event: 'health_check_complete',
        workerId: env.WORKER_ID,
        targetWorker: targetWorkerId,
        status: healthData.status,
        responseTimeMs,
      });

      return {
        workerId: targetWorkerId,
        status: healthData.status,
        responseTimeMs,
        dependencies: healthData.dependencies,
        externalDependencies: healthData.externalDependencies,
      };
    } catch (fetchError) {
      clearTimeout(timeoutId);
      throw fetchError;
    }
  } catch (error) {
    // Clamped as on the healthy path, so a stepped clock cannot report a negative time.
    const responseTimeMs = clampedElapsed(startTime);
    const errorMessage =
      error instanceof Error
        ? error.name === 'AbortError'
          ? 'Timeout'
          : error.message
        : 'Unknown error';

    logHealthCheck({
      level: 'error',
      event: 'health_check_error',
      workerId: env.WORKER_ID,
      targetWorker: targetWorkerId,
      error: errorMessage,
      responseTimeMs,
    });

    return {
      workerId: targetWorkerId,
      status: 'unhealthy',
      responseTimeMs,
      error: errorMessage,
    };
  }
}

export function aggregateHealthStatus(statuses: HealthStatus[]): HealthStatus {
  if (statuses.length === 0) {
    return 'healthy';
  }
  if (statuses.some((s) => s === 'unhealthy')) {
    return 'unhealthy';
  }
  if (statuses.some((s) => s === 'degraded')) {
    return 'degraded';
  }
  return 'healthy';
}

export function createLeafHealthResponse(
  workerId: string,
  version?: string,
  externalDependencies?: Array<{ name: string; status: HealthStatus; error?: string }>
): HealthResponse {
  const timestamp = new Date().toISOString();

  return {
    status: aggregateHealthStatus(externalDependencies?.map((d) => d.status) ?? ['healthy']),
    workerId,
    version,
    timestamp,
    responseTimeMs: 0, // Will be calculated by caller
    externalDependencies: externalDependencies?.map((d) => ({
      ...d,
      lastChecked: timestamp,
    })),
  };
}
