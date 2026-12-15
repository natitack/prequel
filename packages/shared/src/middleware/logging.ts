/**
 * Logging middleware: request start and completion lines carry the trace context.
 * Apply after `tracingMiddleware`, which supplies that context.
 */

import type { Context, Env as HonoEnv, MiddlewareHandler } from 'hono';
import {
  createLogger,
  type LogFields,
  type LogFieldValue,
  type StructuredLogger,
} from '../utils/structured-logger.js';
import type { TracingVariables } from './tracing.js';
import { clampedElapsed } from '../utils/clamped-elapsed.js';

export interface LoggingVariables {
  logger: StructuredLogger;
  /** Fields a route binds for the completion line, via `bindLogFields`. */
  logFields?: LogFields;
}

export interface LoggingMiddlewareOptions {
  workerId: string;
  enableDebug?: boolean;
  skipPaths?: string[];
  /** A path under any of these is never logged: a worker with no quiet scope keeps out of them. */
  skipPrefixes?: string[];
}

export function loggingMiddleware(options: LoggingMiddlewareOptions): MiddlewareHandler<{
  Variables: TracingVariables & LoggingVariables;
}> {
  const baseLogger = createLogger({
    workerId: options.workerId,
    enableDebug: options.enableDebug,
  });

  const skipPaths = new Set(options.skipPaths ?? []);
  const skipPrefixes = options.skipPrefixes ?? [];

  return async (c: Context<{ Variables: TracingVariables & LoggingVariables }>, next) => {
    const startTime = Date.now();
    const path = c.req.path;

    const shouldLog =
      !skipPaths.has(path) && !skipPrefixes.some((prefix) => path.startsWith(prefix));

    const traceContext = c.get('traceContext');

    const logger = traceContext
      ? baseLogger.withTrace(traceContext.traceId, traceContext.spanId)
      : baseLogger;

    c.set('logger', logger);

    if (shouldLog) {
      logger.requestStart(c.req.method, path);
    }

    await next();

    if (shouldLog) {
      const durationMs = clampedElapsed(startTime);
      // Read after `next()`: `request_start` has no fields, since its handler has not run yet.
      logger.requestComplete(c.req.method, path, c.res.status, durationMs, c.get('logFields'));
    }
  };
}

/**
 * Merges into the request's `request_complete` line; every value passes `logSafeFields` first.
 * Generic over `E`: Hono's `Context` is invariant in its env, so a narrow type rejects workers.
 */
export function bindLogFields<E extends HonoEnv & { Variables: LoggingVariables }>(
  c: Context<E>,
  fields: Readonly<Record<string, LogFieldValue | undefined>>
): void {
  const existing = c.get('logFields') ?? {};
  c.set('logFields', { ...existing, ...fields } as E['Variables']['logFields']);
}

export function getLogger(
  c: Context<{ Variables: Partial<LoggingVariables & TracingVariables> }>,
  fallbackWorkerId: string = 'unknown'
): StructuredLogger {
  const existingLogger = c.get('logger');
  if (existingLogger) {
    return existingLogger;
  }

  const logger = createLogger({ workerId: fallbackWorkerId });
  const traceContext = c.get('traceContext');
  if (traceContext) {
    return logger.withTrace(traceContext.traceId, traceContext.spanId);
  }
  return logger;
}
