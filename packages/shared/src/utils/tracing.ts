/** Trace IDs propagated through service bindings: docs/troubleshooting.md#request-tracing */

export const TRACE_ID_HEADER = 'X-Trace-Id';

export const SPAN_ID_HEADER = 'X-Span-Id';

export const PARENT_SPAN_ID_HEADER = 'X-Parent-Span-Id';

export interface TraceContext {
  /** Unique ID for the entire request chain (UUID v4) */
  traceId: string;
  spanId: string;
  parentSpanId?: string;
}

export function generateTraceId(): string {
  return crypto.randomUUID();
}

// Eight random bytes: a span ID only needs to be unique within one trace.
export function generateSpanId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Generates a trace ID only when the request has none, so this worker becomes the origin. */
export function extractTraceContext(request: Request): TraceContext {
  const existingTraceId = request.headers.get(TRACE_ID_HEADER);
  const existingSpanId = request.headers.get(SPAN_ID_HEADER);

  return {
    traceId: existingTraceId || generateTraceId(),
    spanId: generateSpanId(),
    parentSpanId: existingSpanId || undefined,
  };
}

export function addTraceHeaders(headers: Headers, context: TraceContext): void {
  headers.set(TRACE_ID_HEADER, context.traceId);
  headers.set(SPAN_ID_HEADER, context.spanId);
  if (context.parentSpanId) {
    headers.set(PARENT_SPAN_ID_HEADER, context.parentSpanId);
  }
}

export function createTraceHeaders(context: TraceContext): Headers {
  const headers = new Headers();
  addTraceHeaders(headers, context);
  return headers;
}

export function formatTraceForLog(context: TraceContext): Pick<TraceContext, 'traceId' | 'spanId'> {
  return {
    traceId: context.traceId,
    spanId: context.spanId,
  };
}
