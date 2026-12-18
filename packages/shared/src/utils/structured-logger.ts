/** Structured JSON logs for Cloudflare Worker Logs, with trace context for correlation. */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** The field names are a schema that log queries read, so renaming one breaks them. */
export interface LogEntry {
  level: LogLevel;
  timestamp: string;
  traceId?: string;
  spanId?: string;
  workerId: string;
  event: string;
  message: string;
  method?: string;
  path?: string;
  statusCode?: number;
  durationMs?: number;
  metadata?: Record<string, unknown>;
}

export interface LoggerConfig {
  workerId: string;
  enableDebug?: boolean;
}

/**
 * A value a route may bind onto a log line that middleware emits. Logs persist unredacted,
 * so the shape is an allow-list: ASCII letters, digits and `._:/-` only, at most
 * {@link LOG_FIELD_MAX_CHARS} characters. A sentence, an email or a prompt fragment cannot pass.
 */
export type LogFieldValue = string | number | boolean | null;

export type LogFields = Readonly<Record<string, LogFieldValue>>;

export const LOG_FIELD_MAX_CHARS = 64;

const LOG_FIELD_PATTERN = /^[A-Za-z0-9._:/-]+$/;

export const LOG_FIELD_MAX_KEYS = 12;

/** Replaces a refused value; a sentinel shows the refusal, which a silent drop would hide. */
export const UNSAFE_LOG_FIELD = '(unsafe)';

export const LOG_FIELDS_DROPPED_KEY = 'logFieldsDropped';

function isSafeToken(value: string): boolean {
  return value.length > 0 && value.length <= LOG_FIELD_MAX_CHARS && LOG_FIELD_PATTERN.test(value);
}

/**
 * Reduces fields to what a durable log store may hold; a refused value becomes
 * `UNSAFE_LOG_FIELD`. It does not throw, since a log call must not fail a request.
 */
export function logSafeFields(fields: LogFields | undefined): Record<string, LogFieldValue> {
  if (fields === undefined || fields === null) return {};
  const safe: Record<string, LogFieldValue> = {};
  let dropped = 0;
  let kept = 0;

  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (!isSafeToken(key)) {
      dropped += 1;
      continue;
    }
    if (kept >= LOG_FIELD_MAX_KEYS) {
      dropped += 1;
      continue;
    }
    if (typeof value === 'number') {
      // Non-finite numbers serialise to `null`, which reads as a measured absence.
      safe[key] = Number.isFinite(value) ? value : UNSAFE_LOG_FIELD;
    } else if (typeof value === 'boolean' || value === null) {
      safe[key] = value;
    } else if (typeof value === 'string') {
      safe[key] = isSafeToken(value) ? value : UNSAFE_LOG_FIELD;
    } else {
      safe[key] = UNSAFE_LOG_FIELD;
    }
    kept += 1;
  }

  if (dropped > 0) safe[LOG_FIELDS_DROPPED_KEY] = dropped;
  return safe;
}

export class StructuredLogger {
  private config: LoggerConfig;
  private traceId?: string;
  private spanId?: string;

  constructor(config: LoggerConfig) {
    this.config = config;
  }

  withTrace(traceId: string, spanId?: string): StructuredLogger {
    const logger = new StructuredLogger(this.config);
    logger.traceId = traceId;
    logger.spanId = spanId;
    return logger;
  }

  private log(level: LogLevel, event: string, message: string, extra?: Partial<LogEntry>): void {
    if ((level === 'debug' && !this.config.enableDebug) || isLogQuiet()) {
      return;
    }

    const entry: LogEntry = {
      level,
      timestamp: new Date().toISOString(),
      traceId: this.traceId,
      spanId: this.spanId,
      workerId: this.config.workerId,
      event,
      message,
      ...extra,
    };

    const cleaned = Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== undefined));

    const logLine = JSON.stringify(cleaned);

    switch (level) {
      case 'error':
        console.error(logLine);
        break;
      case 'warn':
        console.warn(logLine);
        break;
      default:
        console.log(logLine);
    }
  }

  debug(event: string, message: string, metadata?: Record<string, unknown>): void {
    this.log('debug', event, message, { metadata });
  }

  info(event: string, message: string, metadata?: Record<string, unknown>): void {
    this.log('info', event, message, { metadata });
  }

  warn(event: string, message: string, metadata?: Record<string, unknown>): void {
    this.log('warn', event, message, { metadata });
  }

  error(event: string, message: string, error?: Error, metadata?: Record<string, unknown>): void {
    this.log('error', event, message, {
      metadata: {
        ...metadata,
        ...(error && {
          errorName: error.name,
          errorMessage: error.message,
          errorStack: error.stack?.split('\n').slice(0, 5).join('\n'),
        }),
      },
    });
  }

  requestStart(method: string, path: string, metadata?: Record<string, unknown>): void {
    this.log('info', 'request_start', `${method} ${path}`, {
      method,
      path,
      metadata,
    });
  }

  /** `fields` carry what the route knows but middleware cannot, such as an `X-Ai-Stage` slug. */
  requestComplete(
    method: string,
    path: string,
    statusCode: number,
    durationMs: number,
    fields?: LogFields
  ): void {
    const safe = logSafeFields(fields);
    this.log('info', 'request_complete', `${method} ${path} -> ${statusCode}`, {
      method,
      path,
      statusCode,
      durationMs,
      // Absent, not `{}`: an empty object would claim the request had no stage.
      ...(Object.keys(safe).length > 0 ? { metadata: safe } : {}),
    });
  }

  serviceCallStart(targetWorker: string, method: string, path: string): void {
    this.log('info', 'service_call_start', `Calling ${targetWorker}: ${method} ${path}`, {
      metadata: { targetWorker, method, path },
    });
  }

  serviceCallComplete(targetWorker: string, statusCode: number, durationMs: number): void {
    this.log('info', 'service_call_complete', `${targetWorker} responded ${statusCode}`, {
      statusCode,
      durationMs,
      metadata: { targetWorker },
    });
  }

  serviceCallError(targetWorker: string, error: Error, durationMs?: number): void {
    this.log('error', 'service_call_error', `${targetWorker} call failed: ${error.message}`, {
      durationMs,
      metadata: {
        targetWorker,
        errorName: error.name,
        errorMessage: error.message,
      },
    });
  }
}

let quietProbe: (() => boolean) | undefined;

/** Lets a worker's request scope silence every logger while it runs: `@workers/shared/quiet`. */
export function setLogQuietProbe(probe: (() => boolean) | undefined): void {
  quietProbe = probe;
}

/** Whether the running request is one no log line may describe. */
export function isLogQuiet(): boolean {
  return quietProbe?.() === true;
}

export function createLogger(config: LoggerConfig): StructuredLogger {
  return new StructuredLogger(config);
}

/** Log-safe stand-in for an address, `a***@example.com`. A hash of one is reversible. */
export function redactEmail(email: string | null | undefined): string {
  if (email === null || email === undefined || email === '') return '(none)';
  // lastIndexOf, not indexOf: a local part may legally contain '@' when quoted.
  const at = email.lastIndexOf('@');
  // With no local part there is nothing safe to show, so the input is malformed.
  if (at <= 0) return '(malformed)';
  return `${email[0]}***@${email.slice(at + 1)}`;
}

const LOCAL_CHAR = /[A-Za-z0-9._%+-]/;
const DOMAIN_CHAR = /[A-Za-z0-9.-]/;
const LETTER = /[A-Za-z]/;

/** Where the domain starting at `start` ends, after its last dot and two or more letters, or -1. */
function domainEnd(text: string, start: number): number {
  let end = start;
  while (end < text.length && DOMAIN_CHAR.test(text[end])) end++;
  let letters = 0;
  for (let i = end - 1; i > start; i--) {
    if (LETTER.test(text[i])) letters++;
    else if (text[i] === '.' && letters >= 2) return i + 1 + letters;
    else letters = 0;
  }
  return -1;
}

/**
 * Scrubs addresses from error messages at the producer, since stored messages persist.
 * Reads outward from each `@`: one pattern for the whole address is quadratic on hostile text.
 * An address here is narrower than RFC 5322, which would swallow whole sentences in free text.
 */
export function redactEmailsInText(text: string | null | undefined): string {
  if (text === null || text === undefined || text === '') return '';
  let out = '';
  let done = 0;
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    let start = at;
    while (start > done && LOCAL_CHAR.test(text[start - 1])) start--;
    if (start === at) continue;
    const end = domainEnd(text, at + 1);
    if (end === -1) continue;
    out += text.slice(done, start) + redactEmail(text.slice(start, end));
    done = end;
  }
  return out + text.slice(done);
}
