/** Requests no log line may describe: README.md, "A quiet request leaves no line". */
import type { Context, Env, MiddlewareHandler } from 'hono';
import { contextStorage, tryGetContext } from 'hono/context-storage';
import { createLogger, setLogQuietProbe } from '../utils/structured-logger.js';

export const QUIET_REQUEST_HEADER = 'X-Quiet-Request';

const QUIET = 'quietRequest';

type QuietEnv = { Variables: { [QUIET]?: boolean } };

export function inQuietRequest(): boolean {
  return tryGetContext<QuietEnv>()?.var[QUIET] === true;
}

export function quietHeaders(): Record<string, string> {
  return inQuietRequest() ? { [QUIET_REQUEST_HEADER]: '1' } : {};
}

/** Trusted only behind service auth. */
export function markedQuiet(c: Context): boolean {
  return c.req.header(QUIET_REQUEST_HEADER) === '1';
}

/** Mount before anything that logs; a refusal is still logged, without its path. */
export function quietRequests<E extends Env>(
  workerId: string,
  isQuiet: (c: Context<E>) => boolean
): MiddlewareHandler<E> {
  // Here, not on import: nothing in this package acts when imported.
  setLogQuietProbe(inQuietRequest);
  const logger = createLogger({ workerId });
  const storage = contextStorage();
  return async (c, next) => {
    if (!isQuiet(c)) return next();
    const quiet = c as unknown as Context<QuietEnv>;
    quiet.set(QUIET, true);
    await storage(c, next);
    if (c.res.status === 401 || c.res.status === 403) {
      quiet.set(QUIET, false);
      logger.warn('quiet-request-refused', 'A quiet request was refused', {
        status: c.res.status,
        method: c.req.method,
      });
    }
  };
}
