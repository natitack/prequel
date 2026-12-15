/**
 * Who a request acts as. The gateway signs `X-User-Context`; a signed request naming no user, or
 * the placeholder identities a debug caller carries, is refused so no two callers share a store.
 */

import { createMiddleware } from 'hono/factory';
import type { AppVariables, Env } from './env.js';

const NON_HUMAN_USER_IDS: ReadonlySet<string> = new Set(['', 'anonymous', 'debug|admin-user']);

export function requireUser() {
  return createMiddleware<{ Bindings: Env; Variables: AppVariables }>(async (c, next) => {
    const userId = c.get('userContext')?.userId?.trim() ?? '';
    if (NON_HUMAN_USER_IDS.has(userId)) {
      return c.json({ error: 'unauthorized', message: 'A signed-in user is required' }, 401);
    }
    c.set('userId', userId);
    await next();
  });
}
