/** Debug endpoint handlers for staging and local, gated by the caller on debug mode. */

import type { Context } from 'hono';

const SENSITIVE_HEADER_PATTERNS = ['secret', 'token', 'auth', 'key', 'password', 'credential'];

const SENSITIVE_ENV_PATTERNS = ['secret', 'token', 'key', 'password', 'credential', 'private'];

function isSensitive(key: string): boolean {
  const lowerKey = key.toLowerCase();
  return (
    SENSITIVE_HEADER_PATTERNS.some((pattern) => lowerKey.includes(pattern)) ||
    SENSITIVE_ENV_PATTERNS.some((pattern) => lowerKey.includes(pattern))
  );
}

/** Redacts sensitive request headers; one loop serves every worker's debug endpoints. */
export function redactSensitiveHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key] = isSensitive(key) ? '[REDACTED]' : value;
  });
  return out;
}

export interface DebugEndpoints<E extends object> {
  echo: (c: Context<{ Bindings: E }>) => Promise<Response>;

  config: (c: Context<{ Bindings: E }>) => Response;

  ping: (c: Context<{ Bindings: E }>) => Response;
}

/** Handlers for `workerId`'s debug endpoints, mounted only in staging or local. */
export function createDebugEndpoints<E extends object>(workerId: string): DebugEndpoints<E> {
  return {
    echo: async (c: Context<{ Bindings: E }>) => {
      const headers: Record<string, string> = {};

      c.req.raw.headers.forEach((value, key) => {
        if (isSensitive(key)) {
          headers[key] = '[REDACTED]';
        } else {
          headers[key] = value;
        }
      });

      let body: string | null = null;
      if (['POST', 'PUT', 'PATCH'].includes(c.req.method)) {
        try {
          const text = await c.req.text();
          body = text.length > 1000 ? text.slice(0, 1000) + '...[truncated]' : text;
        } catch {
          body = '[Unable to read body]';
        }
      }

      return c.json({
        workerId,
        timestamp: new Date().toISOString(),
        request: {
          method: c.req.method,
          url: c.req.url,
          path: c.req.path,
          query: c.req.query(),
          headers,
          body,
        },
      });
    },

    config: (c: Context<{ Bindings: E }>) => {
      const env = c.env as Record<string, unknown>;
      const safeConfig: Record<string, unknown> = {};

      for (const [key, value] of Object.entries(env)) {
        if (isSensitive(key)) {
          continue;
        }

        // Skip object bindings (KV, DO, Service Bindings, etc.)
        if (typeof value === 'object' && value !== null) {
          continue;
        }

        if (typeof value === 'function') {
          continue;
        }

        safeConfig[key] = value;
      }

      return c.json({
        workerId,
        timestamp: new Date().toISOString(),
        config: safeConfig,
      });
    },

    ping: (c: Context<{ Bindings: E }>) => {
      return c.json({
        workerId,
        status: 'ok',
        timestamp: new Date().toISOString(),
      });
    },
  };
}
