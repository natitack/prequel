/**
 * What a failed request means, and whether to ask again. Every SPA reads failures through these,
 * so one status reads the same in every product.
 */
function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  return typeof error.status === 'number' ? error.status : undefined;
}

export function isUnauthorized(error: unknown): boolean {
  return statusOf(error) === 401;
}

export function isForbidden(error: unknown): boolean {
  return statusOf(error) === 403;
}

export function isNotFound(error: unknown): boolean {
  return statusOf(error) === 404;
}

export function isMaintenance(error: unknown): boolean {
  return (
    statusOf(error) === 503 &&
    typeof error === 'object' &&
    error !== null &&
    'maintenance' in error &&
    error.maintenance === true
  );
}

/** A 503 that is not maintenance: missing configuration, or a backend not answering. */
export function isUnavailable(error: unknown): boolean {
  return statusOf(error) === 503 && !isMaintenance(error);
}

export interface QueryRetryOptions {
  attempts?: number;
}

/** A TanStack Query `retry` function. A 4xx or maintenance 503 is not fixed by asking again. */
export function queryRetry({ attempts = 2 }: QueryRetryOptions = {}): (
  failureCount: number,
  error: unknown
) => boolean {
  return (failureCount, error) => {
    const status = statusOf(error);
    if (status !== undefined && ((status >= 400 && status < 500) || status === 503)) return false;
    return failureCount < attempts;
  };
}
