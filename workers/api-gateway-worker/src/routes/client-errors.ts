/**
 * POST /client-errors: a SPA render error, logged like a worker error. Unauthenticated, so
 * the body is the attack surface: a `.strict()` length-capped schema, and a per-IP rate limit.
 * Answers 204 on every well-formed body, so a client learns nothing about what was kept.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { redactEmailsInText } from '@workers/shared';
import { logger } from '../logger.js';
import type { Env, AppVariables } from '../env.js';

const clientErrorRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const clientErrorSchema = z
  .object({
    message: z.string().min(1).max(500),
    stack: z.string().max(2000).optional(),
    componentStack: z.string().max(2000).optional(),
    app: z.string().min(1).max(64),
    path: z.string().max(512),
  })
  .strict();

clientErrorRoutes.post('/', zValidator('json', clientErrorSchema), (c) => {
  const body = c.req.valid('json');

  // Redacted like worker errors, so browser and worker errors read the same.
  logger.warn('client_error', redactEmailsInText(body.message), {
    app: body.app,
    path: body.path,
    stack: redactEmailsInText(body.componentStack ?? body.stack ?? '').slice(0, 2000),
  });

  return c.body(null, 204);
});

export default clientErrorRoutes;
