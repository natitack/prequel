/** Debug endpoints, reachable only in staging and local with a debug token. */

import { Hono } from 'hono';
import type { Env, AppVariables } from '../env.js';

const debug = new Hono<{ Bindings: Env; Variables: AppVariables }>();

debug.get('/ping', (c) => {
  if (!c.get('isDebugMode')) {
    return c.json({ error: 'Debug mode not enabled' }, 403);
  }
  return c.json({
    workerId: c.env.WORKER_ID,
    status: 'ok',
    traceId: c.get('traceContext')?.traceId,
    timestamp: new Date().toISOString(),
  });
});

debug.get('/echo', (c) => {
  if (!c.get('isDebugMode')) {
    return c.json({ error: 'Debug mode not enabled' }, 403);
  }
  const headers: Record<string, string> = {};
  c.req.raw.headers.forEach((value, key) => {
    if (
      key.toLowerCase().includes('secret') ||
      key.toLowerCase().includes('token') ||
      key.toLowerCase().includes('auth')
    ) {
      headers[key] = '[REDACTED]';
    } else {
      headers[key] = value;
    }
  });
  return c.json({
    workerId: c.env.WORKER_ID,
    timestamp: new Date().toISOString(),
    traceId: c.get('traceContext')?.traceId,
    request: {
      method: c.req.method,
      url: c.req.url,
      path: c.req.path,
      query: c.req.query(),
      headers,
    },
  });
});

export default debug;
