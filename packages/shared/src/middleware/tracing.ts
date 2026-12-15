import type { Context, MiddlewareHandler } from 'hono';
import { extractTraceContext, TRACE_ID_HEADER, type TraceContext } from '../utils/tracing.js';

export interface TracingVariables {
  /** Trace context for the current request */
  traceContext: TraceContext;
}

/** Extracts or generates the request's trace context before any logging runs. */
export function tracingMiddleware(): MiddlewareHandler<{
  Variables: TracingVariables;
}> {
  return async (c: Context<{ Variables: TracingVariables }>, next) => {
    const traceContext = extractTraceContext(c.req.raw);

    c.set('traceContext', traceContext);

    c.header(TRACE_ID_HEADER, traceContext.traceId);

    await next();
  };
}

/** Returns the trace context, or undefined when the middleware is not applied. */
export function getTraceContext(
  c: Context<{ Variables: Partial<TracingVariables> }>
): TraceContext | undefined {
  return c.get('traceContext');
}

/** Returns the trace ID, or 'unknown' when the middleware is not applied. */
export function getTraceId(c: Context<{ Variables: Partial<TracingVariables> }>): string {
  return c.get('traceContext')?.traceId ?? 'unknown';
}
