/** Gateway auth middleware wrappers: bind the session checker to the request's env and product. */

import { createMiddleware } from 'hono/factory';
import { requireUserAuth as sharedRequireUserAuth } from './middleware/user-auth.js';
import { createSessionChecker } from './auth.js';
import type { Env, AppVariables } from './env.js';

/**
 * Require an authenticated session, or 401. A cookie-less request skips the Better Auth cold start.
 */
export function requireAuth() {
  return createMiddleware<{ Bindings: Env; Variables: AppVariables }>(async (c, next) => {
    if (c.get('isDebugMode') !== true && !c.req.header('Cookie')) {
      return c.json({ error: 'Unauthorized - No valid session' }, 401);
    }
    // Product-keyed: the session is checked against this product's own realm.
    const getSession = createSessionChecker(c.env, c.var.product);
    const middleware = sharedRequireUserAuth(getSession);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return middleware(c as any, next);
  });
}
