/**
 * Auth routes: the Better Auth handler and the custom endpoints. A factory, since env is
 * not available at module level. `POST /auth/test-login` mounts only where `isTestLoginEnabled`.
 */

import { Hono } from 'hono';
import { isTestSwitchEnvironment, timingSafeEqual } from '@workers/shared';
import { mapSessionToUserContext } from '../middleware/session-context.js';
import { authDescriptor } from '@workers/product-manifest';
import { getAuth, createSessionChecker, resolveAuthInstance } from '../auth.js';
import type { Env, AppVariables } from '../env.js';
import { gatewayErrorHandler } from '../errors.js';
import { productContext } from '../middleware/product.js';
import { findOrCreateUser, insertSession, setSessionCookie } from '../session-mint.js';
import { ownerBootstrap } from './owner-bootstrap.js';

/**
 * Whether test-login is mounted: `ENVIRONMENT` is `staging` or `local`, with `E2E_TEST_SECRET` set.
 */
export function isTestLoginEnabled(env: Pick<Env, 'ENVIRONMENT' | 'E2E_TEST_SECRET'>): boolean {
  return isTestSwitchEnvironment(env.ENVIRONMENT) && Boolean(env.E2E_TEST_SECRET);
}

export function createAuthRoutes(env: Env) {
  const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  // Own error boundary: `/auth/*` is mounted with `use`, so the root `onError` skips it.
  app.onError(gatewayErrorHandler);

  app.use('*', productContext());

  app.get('/auth/me', async (c) => {
    const getSession = createSessionChecker(c.env, c.var.product);
    const session = await getSession(c.req.raw.headers);
    if (!session) {
      return c.json({ error: 'Unauthorized' }, 401);
    }
    return c.json(mapSessionToUserContext(session));
  });

  app.get('/auth/config', (c) => c.json(authDescriptor(c.var.product)));

  const e2eSecret = env.E2E_TEST_SECRET;
  if (isTestLoginEnabled(env) && e2eSecret) {
    // Mints any identity in any realm, so it exists only in staging and local, behind a secret.
    // Authorization still comes from `requireProductOwner`: a minted non-owner gets 403.
    app.post('/auth/test-login', async (c) => {
      const testSecret = c.req.header('X-Test-Secret');
      if (!testSecret || !timingSafeEqual(testSecret, e2eSecret)) {
        return c.json({ error: 'Forbidden' }, 403);
      }

      const body = await c.req.json<{ email?: string; name?: string }>();
      const email = body.email ?? 'test@example.com';
      const name = body.name ?? 'Test User';

      const instance = resolveAuthInstance(c.env, c.var.product);
      const user = await findOrCreateUser(instance.database, email, name);
      const sessionToken = await insertSession(instance.database, user.id);
      await setSessionCookie(c, sessionToken, instance);

      return c.json({
        user: { id: user.id, email, name },
        message: 'Test session created',
      });
    });

    app.delete('/auth/test-login', async (c) => {
      const testSecret = c.req.header('X-Test-Secret');
      if (!testSecret || !timingSafeEqual(testSecret, e2eSecret)) {
        return c.json({ error: 'Forbidden' }, 403);
      }

      const db = resolveAuthInstance(c.env, c.var.product).database;
      const userPredicate = `email LIKE 'test+%@example.com' OR email = 'test@example.com'`;
      const userIds = `SELECT id FROM "user" WHERE ${userPredicate}`;

      await db.batch([
        db.prepare(`DELETE FROM session WHERE userId IN (${userIds})`),
        db.prepare(`DELETE FROM account WHERE userId IN (${userIds})`),
        db.prepare(`DELETE FROM "user" WHERE ${userPredicate}`),
      ]);

      return c.json({ message: 'Test users cleaned up' });
    });
  }

  // The first sign-in of a deployment with no email: docs/deployment-guide.md#first-sign-in.
  app.get('/auth/owner-bootstrap', ownerBootstrap);

  // The catch-all must stay last: it rewrites `/auth/*` onto Better Auth's `/api/auth` basePath.
  app.all('/auth/*', async (c) => {
    const authInstance = getAuth(c.env, c.var.product);
    const url = new URL(c.req.raw.url);
    url.pathname = `/api${url.pathname}`;
    const rewritten = new Request(url.toString(), c.req.raw);
    return authInstance.handler(rewritten);
  });

  return app;
}
