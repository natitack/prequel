/**
 * Typed gateway errors, mapped to a response in one place. `/auth/*` is its own Hono app, so
 * both apps mount the same error handler, and the mapping lives here.
 */

import type { ErrorHandler } from 'hono';
import { isTestSwitchEnvironment } from '@workers/shared';
import type { Env, AppVariables } from './env.js';
import { logger } from './logger.js';

/** A realm's `AUTH_DB_<REALM>` binding is absent. Deploy-time checks catch this first. */
export class RealmUnconfiguredError extends Error {
  readonly realm: string;
  readonly binding: string;

  constructor(realm: string, binding: string) {
    super(
      `auth: realm "${realm}" has no D1 binding "${binding}" — add it to ` +
        `workers/api-gateway-worker/wrangler.toml (all three env blocks) and provision ` +
        `the database. \`pnpm check:product-wiring -- --only C2\` prints the exact ` +
        `block to paste (see docs/adding-a-product.md).`
    );
    this.name = 'RealmUnconfiguredError';
    this.realm = realm;
    this.binding = binding;
  }

  /** 503 + a machine-readable body naming the realm and the missing binding. */
  getResponse(): Response {
    return Response.json(
      { error: 'realm_unconfigured', realm: this.realm, binding: this.binding },
      { status: 503 }
    );
  }
}

/** Missing bindings already logged this isolate, so a broken realm logs once, not per request. */
const loggedMissingBindings = new Set<string>();

export const gatewayErrorHandler: ErrorHandler<{
  Bindings: Env;
  Variables: AppVariables;
}> = (err, c) => {
  if (err instanceof RealmUnconfiguredError) {
    if (!loggedMissingBindings.has(err.binding)) {
      loggedMissingBindings.add(err.binding);
      logger.error(
        'realm_unconfigured',
        `Realm "${err.realm}" has no ${err.binding} binding — that product cannot authenticate`,
        err,
        { realm: err.realm, binding: err.binding, path: c.req.path, method: c.req.method }
      );
    }
    return err.getResponse();
  }

  logger.error('unhandled_error', `Unhandled error on ${c.req.method} ${c.req.path}`, err, {
    path: c.req.path,
    method: c.req.method,
    workerId: c.env.WORKER_ID,
  });

  return c.json(
    {
      error: 'Internal Server Error',
      // A message can quote SQL or a binding, so a deployed caller reads it only in the log.
      ...(isTestSwitchEnvironment(c.env.ENVIRONMENT) ? { details: err.message } : {}),
      path: c.req.path,
      workerId: c.env.WORKER_ID,
    },
    500
  );
};
