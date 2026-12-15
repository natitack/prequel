/** Service-to-service auth middleware: validates `X-Gateway-Secret` on service-binding requests. */

import type { Context, MiddlewareHandler } from 'hono';
import type { ServiceAuthEnv, UserContext, GatewayAuthInfo } from '../types/auth.js';
import { validateGatewayRequest } from '../utils/internal-auth.js';
import {
  IDENTITY_SIGNATURE_HEADER,
  identityKeysOf,
  verifyIdentity,
} from '../utils/identity-signing.js';
import { isLogQuiet } from '../utils/structured-logger.js';

export interface ServiceAuthVariables {
  authInfo: GatewayAuthInfo;
  userContext?: UserContext;
}

/** Rejects requests without a valid gateway token, and sets `authInfo` on the context. */
export function serviceAuthServer<E extends ServiceAuthEnv>(): MiddlewareHandler<{
  Bindings: E;
  Variables: ServiceAuthVariables;
}> {
  return async (c: Context<{ Bindings: E; Variables: ServiceAuthVariables }>, next) => {
    const env = c.env;

    if (!env.GATEWAY_SECRET) {
      console.error('GATEWAY_SECRET not configured');
      return c.json(
        {
          error: 'Internal Server Error',
          message: 'Authentication not configured',
        },
        500
      );
    }

    if (!env.WORKER_ID) {
      console.error('WORKER_ID not configured');
      return c.json(
        {
          error: 'Internal Server Error',
          message: 'Worker not configured',
        },
        500
      );
    }

    const validation = validateGatewayRequest(c.req.raw, env.GATEWAY_SECRET);

    // An unsigned call is still accepted: no worker holds a key until one is deployed, and the
    // deploy order upgrades every callee before the gateway that signs. A signature that IS
    // presented must hold, so the day a key exists this enforces for that caller.
    const presented = c.req.raw.headers.get(IDENTITY_SIGNATURE_HEADER);
    if (validation.valid && presented !== null) {
      const identity = await verifyIdentity(
        identityKeysOf(env.IDENTITY_PUBLIC_KEYS),
        presented,
        {
          method: c.req.method,
          url: c.req.raw.url,
          workerId: c.req.raw.headers.get('X-Gateway-Worker-Id') ?? 'unknown',
          userContext: c.req.raw.headers.get('X-User-Context') ?? '',
        },
        Date.now()
      );
      if (!identity.valid) {
        console.warn('Identity signature rejected:', {
          error: identity.error,
          path: c.req.path,
          method: c.req.method,
        });
        return c.json({ error: 'Unauthorized', message: identity.error }, 401);
      }
    }

    if (!validation.valid) {
      console.warn('Authentication failed:', {
        error: validation.error,
        path: c.req.path,
        method: c.req.method,
      });

      return c.json(
        {
          error: 'Unauthorized',
          message: validation.error,
        },
        401
      );
    }

    const authInfo = validation.authInfo!;
    c.set('authInfo', authInfo);

    if (authInfo.userContext) {
      c.set('userContext', authInfo.userContext);
    }

    if (!isLogQuiet()) {
      console.log('Authenticated request:', {
        from: authInfo.workerId,
        to: env.WORKER_ID,
        path: c.req.path,
        method: c.req.method,
        hasUserContext: !!authInfo.userContext,
      });
    }

    await next();
  };
}

/** Rejects requests without `X-Gateway-Secret`, so only service bindings reach the worker. */
export function blockDirectHTTP(): MiddlewareHandler {
  return async (c, next) => {
    const hasAuthHeaders = c.req.header('X-Gateway-Secret') !== undefined;

    if (!hasAuthHeaders) {
      console.warn('Direct HTTP access blocked:', {
        path: c.req.path,
        method: c.req.method,
        ip: c.req.header('cf-connecting-ip'),
      });

      return c.json(
        {
          error: 'Forbidden',
          message: 'This endpoint is only accessible via service bindings',
          hint: 'Use the gateway API instead',
        },
        403
      );
    }

    await next();
  };
}

/** Blocks direct HTTP, then validates the gateway token. The default for internal workers. */
export function requireServiceAuth<E extends ServiceAuthEnv>(): MiddlewareHandler<{
  Bindings: E;
  Variables: ServiceAuthVariables;
}> {
  return async (c: Context<{ Bindings: E; Variables: ServiceAuthVariables }>, next) => {
    const hasAuthHeaders = c.req.header('X-Gateway-Secret') !== undefined;

    if (!hasAuthHeaders) {
      console.warn('Direct HTTP access blocked:', {
        path: c.req.path,
        method: c.req.method,
        ip: c.req.header('cf-connecting-ip'),
      });

      return c.json(
        {
          error: 'Forbidden',
          message: 'This endpoint is only accessible via service bindings',
          hint: 'Use the gateway API instead',
        },
        403
      );
    }

    return serviceAuthServer<E>()(c, next);
  };
}
