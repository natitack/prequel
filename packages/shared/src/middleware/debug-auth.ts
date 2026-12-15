/** Debug auth middleware: `isDebugMode` for allow-listed environments that send a debug token. */

import type { Context, MiddlewareHandler } from 'hono';
import { resolveFlagSource } from '../flags/reader.js';
import { timingSafeEqual } from '../utils/internal-auth.js';

/** Where test-only switches may arm. An allow-list, so an unset `ENVIRONMENT` fails closed. */
export const TEST_SWITCH_ENVIRONMENTS = ['staging', 'local'] as const;

export function isTestSwitchEnvironment(environment: string | undefined): boolean {
  return (TEST_SWITCH_ENVIRONMENTS as readonly string[]).includes(environment ?? '');
}

export const DEBUG_TOKEN_HEADER = 'X-Debug-Token';

export interface DebugAuthEnv {
  /** Debug token for bypassing gateway token auth (only set in staging/local) */
  DEBUG_AUTH_TOKEN?: string;
  ENVIRONMENT?: string;
}

export interface DebugAuthVariables {
  isDebugMode: boolean;
}

/** Sets `isDebugMode` for the request when the debug token header matches `DEBUG_AUTH_TOKEN`. */
export function debugAuth<E extends DebugAuthEnv>(): MiddlewareHandler<{
  Bindings: E;
  Variables: DebugAuthVariables;
}> {
  return async (c: Context<{ Bindings: E; Variables: DebugAuthVariables }>, next) => {
    const env = c.env;

    if (!isTestSwitchEnvironment(env.ENVIRONMENT)) {
      c.set('isDebugMode', false);
      return next();
    }

    if (!resolveFlagSource(env, 'platform.debugEndpoints')) {
      c.set('isDebugMode', false);
      return next();
    }

    // Constant-time. The empty-string check stops an absent header matching an unset token.
    const debugToken = c.req.header(DEBUG_TOKEN_HEADER) ?? '';
    const expectedToken = env.DEBUG_AUTH_TOKEN ?? '';
    const isDebugMode =
      debugToken !== '' && expectedToken !== '' && timingSafeEqual(debugToken, expectedToken);

    c.set('isDebugMode', isDebugMode);

    if (isDebugMode) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          event: 'debug_auth_used',
          message: 'Request authenticated via debug token',
          path: c.req.path,
          method: c.req.method,
          environment: env.ENVIRONMENT,
          timestamp: new Date().toISOString(),
        })
      );
    }

    return next();
  };
}

/** True when debug mode is active for the request. */
export function isDebugMode(c: Context<{ Variables: Partial<DebugAuthVariables> }>): boolean {
  return c.get('isDebugMode') === true;
}
