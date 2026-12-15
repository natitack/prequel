/** Error responses shared by the API wrapper workers, so each route formats errors one way. */

import type { Context } from 'hono';

/** Signals a missing resource, so the caller answers 404 rather than an API error. */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

/** An error with an HTTP status code and optional details. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 500,
    public readonly details?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ErrorResponse {
  error: string;
  details?: string;
}

/** One `details` entry per Zod issue, so a client reads each `path` and `code`, not a message. */
export interface ZodIssueErrorResponse {
  error: 'validation_error';
  details: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string; code: string }>;
}

export function zodIssueErrorResponse(
  c: Context,
  zodError: { issues: ZodIssueErrorResponse['details'] }
): Response {
  return c.json(
    { error: 'validation_error', details: zodError.issues } satisfies ZodIssueErrorResponse,
    400
  );
}

export interface ErrorChainEntry {
  worker: string;
  error: string | null;
}

export interface TracedErrorResponse extends ErrorResponse {
  traceId?: string;
  source?: string;
  chain?: ErrorChainEntry[];
}

/** Preserves a downstream error response, including its trace ID and error chain. */
export class ServiceBindingError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly downstreamError: TracedErrorResponse,
    public readonly targetWorker: string
  ) {
    super(message);
    this.name = 'ServiceBindingError';
  }
}

export function handleApiError(c: Context, error: unknown, fallbackMessage: string): Response {
  if (error instanceof ApiError) {
    const body: ErrorResponse = {
      error: error.message,
    };
    if (error.details) {
      body.details = error.details;
    }
    return c.json(body, error.statusCode as any);
  }

  if (error instanceof Error) {
    return c.json(
      {
        error: fallbackMessage,
        details: error.message,
      } satisfies ErrorResponse,
      500
    );
  }

  return c.json(
    {
      error: fallbackMessage,
    } satisfies ErrorResponse,
    500
  );
}

export function notFoundResponse(c: Context, message: string): Response {
  return c.json({ error: message } satisfies ErrorResponse, 404);
}

export function badRequestResponse(c: Context, message: string, details?: string): Response {
  const body: ErrorResponse = { error: message };
  if (details) {
    body.details = details;
  }
  return c.json(body, 400);
}

export function forbiddenResponse(c: Context, message: string, details?: string): Response {
  const body: ErrorResponse = { error: message };
  if (details) {
    body.details = details;
  }
  return c.json(body, 403);
}

export function withErrorHandler<E extends object>(
  fallbackMessage: string,
  handler: (c: Context<{ Bindings: E }>) => Promise<Response>
): (c: Context<{ Bindings: E }>) => Promise<Response> {
  return async (c) => {
    try {
      return await handler(c);
    } catch (error) {
      return handleApiError(c, error, fallbackMessage);
    }
  };
}

/** Like `handleApiError`, but also carries the trace ID and the downstream error chain. */
export function handleApiErrorWithTrace(
  c: Context,
  error: unknown,
  fallbackMessage: string,
  traceId?: string,
  workerId?: string
): Response {
  const baseResponse: TracedErrorResponse = {
    error: fallbackMessage,
    traceId,
    source: workerId,
  };

  // Handle ServiceBindingError - preserve downstream error context
  if (error instanceof ServiceBindingError) {
    const downstreamChain = error.downstreamError.chain ?? [];
    // Add this worker to the chain (with null error since we're just propagating)
    const chain: ErrorChainEntry[] = [
      { worker: workerId ?? 'unknown', error: null },
      ...downstreamChain,
    ];

    return c.json(
      {
        ...baseResponse,
        error: error.message,
        details: error.downstreamError.details,
        chain,
      } satisfies TracedErrorResponse,
      error.statusCode as 400 | 401 | 403 | 404 | 500 | 502 | 503 | 504
    );
  }

  if (error instanceof ApiError) {
    return c.json(
      {
        ...baseResponse,
        error: error.message,
        details: error.details,
      } satisfies TracedErrorResponse,
      error.statusCode as 400 | 401 | 403 | 404 | 500 | 502 | 503 | 504
    );
  }

  if (error instanceof Error) {
    return c.json(
      {
        ...baseResponse,
        error: fallbackMessage,
        details: error.message,
      } satisfies TracedErrorResponse,
      500
    );
  }

  return c.json(baseResponse satisfies TracedErrorResponse, 500);
}
