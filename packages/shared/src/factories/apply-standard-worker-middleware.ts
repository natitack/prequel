/**
 * The middleware sequence every gateway-fronted worker uses, in the one order they all need.
 * `debugAuth` runs before the gateway-auth wrapper, so debug-mode requests bypass it.
 */

import type { Context, MiddlewareHandler } from 'hono';
import { z, type ZodObject, type ZodRawShape } from 'zod';

import { envValidator } from '../utils/env-validator.js';
import { tracingMiddleware } from '../middleware/tracing.js';
import { debugAuth, type DebugAuthEnv } from '../middleware/debug-auth.js';
import { loggingMiddleware } from '../middleware/logging.js';
import { applyApiWrapperMiddlewareWithPatterns } from '../middleware/api-wrapper-middleware.js';

/** The env every gateway-fronted worker requires; extend it with worker-specific secrets. */
export const baseServiceEnvSchema = z.object({
  GATEWAY_SECRET: z.string().min(1),
  WORKER_ID: z.string().min(1),
});

export interface StandardWorkerMiddlewareOptions {
  workerId: string;
  envSchema: ZodObject<ZodRawShape>;
  publicPaths: string[];
  corsMethods: string[];
  skipPaths?: string[];
  notFound?: boolean;
}

interface MiddlewareCapableApp {
  use(path: string, ...handlers: MiddlewareHandler[]): unknown;
  notFound(handler: (c: Context) => Response | Promise<Response>): unknown;
}

/** Applies the sequence, and the JSON 404 handler unless disabled. Call before defining routes. */
export function applyStandardWorkerMiddleware(
  app: MiddlewareCapableApp,
  opts: StandardWorkerMiddlewareOptions
): void {
  app.use('*', envValidator(opts.envSchema));
  app.use('*', tracingMiddleware());
  app.use('*', debugAuth<DebugAuthEnv>());
  app.use(
    '*',
    loggingMiddleware({ workerId: opts.workerId, skipPaths: opts.skipPaths ?? ['/health', '/'] })
  );
  applyApiWrapperMiddlewareWithPatterns(
    app as unknown as Parameters<typeof applyApiWrapperMiddlewareWithPatterns>[0],
    { publicPaths: opts.publicPaths, corsMethods: opts.corsMethods }
  );
  if (opts.notFound !== false) {
    app.notFound((c) =>
      c.json({ error: 'not_found', message: `Route ${c.req.method} ${c.req.path} not found` }, 404)
    );
  }
}
