/**
 * CSRF check for cookie-based sessions: state-changing requests must send `X-Requested-With`.
 * Browsers block cross-origin custom headers without a CORS preflight.
 */

import { createMiddleware } from 'hono/factory';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface CsrfOptions {
  /** Paths skipped by the CSRF check, e.g. `/auth/`, which runs its own. */
  excludePaths?: string[];
}

export function csrfProtection(options?: CsrfOptions) {
  const excludePaths = options?.excludePaths ?? [];

  return createMiddleware(async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) {
      return next();
    }

    const path = c.req.path;
    if (excludePaths.some((prefix) => path.startsWith(prefix))) {
      return next();
    }

    // No cookies = no session to exploit (service-to-service or pre-auth)
    const cookieHeader = c.req.header('Cookie');
    if (!cookieHeader) {
      return next();
    }

    const xRequestedWith = c.req.header('X-Requested-With');
    if (!xRequestedWith) {
      return c.json({ error: 'Forbidden', message: 'Missing X-Requested-With header' }, 403);
    }

    return next();
  });
}
