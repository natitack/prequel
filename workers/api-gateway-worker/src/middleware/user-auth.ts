/** Cookie-session auth middleware: a `SessionChecker` resolves the session to a UserContext. */

import { createMiddleware } from 'hono/factory';
import type { DebugAuthVariables, UserContext } from '@workers/shared';
import { mapSessionToUserContext } from './session-context.js';

/** Resolves a session from request headers; null when there is none. */
export type SessionChecker = (headers: Headers) => Promise<{
  user: { id: string; email: string };
  session: {
    createdAt: string | Date;
    [key: string]: unknown;
  };
} | null>;

type UserAuthVariables = {
  userContext: UserContext;
} & Partial<DebugAuthVariables>;

/** The debug user for non-production requests with a valid debug token; no permissions. */
const DEBUG_USER_CONTEXT: UserContext = {
  userId: 'debug|admin-user',
  email: 'debug@example.com',
  authenticatedAt: new Date().toISOString(),
  permissions: [],
};

/**
 * Requires a session, or 401. In non-production, a valid `X-Debug-Token` skips the session check.
 */
export function requireUserAuth(getSession: SessionChecker) {
  return createMiddleware<{ Variables: UserAuthVariables }>(async (c, next) => {
    // Check for debug mode (set by debugAuth middleware)
    if (c.get('isDebugMode') === true) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          event: 'debug_auth_bypassed_session',
          message: 'Session verification bypassed via debug mode',
          path: c.req.path,
          method: c.req.method,
          timestamp: new Date().toISOString(),
        })
      );
      c.set('userContext', DEBUG_USER_CONTEXT);
      return next();
    }

    const session = await getSession(c.req.raw.headers);
    if (!session) {
      return c.json({ error: 'Unauthorized - No valid session' }, 401);
    }

    c.set('userContext', mapSessionToUserContext(session));
    await next();
  });
}
