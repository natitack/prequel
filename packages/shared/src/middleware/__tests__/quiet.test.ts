import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger, isLogQuiet } from '../../utils/structured-logger.js';
import {
  QUIET_REQUEST_HEADER,
  inQuietRequest,
  markedQuiet,
  quietHeaders,
  quietRequests,
} from '../quiet.js';

const logger = createLogger({ workerId: 'test-worker' });

function app(status = 200) {
  const hono = new Hono();
  hono.use(
    '*',
    quietRequests('test-worker', (c) => c.req.path.startsWith('/quiet'))
  );
  hono.all('*', async (c) => {
    logger.info('handled', 'A request was handled', { path: c.req.path });
    // A log after an await still knows its request.
    await new Promise((resolve) => setTimeout(resolve, 1));
    logger.warn('later', 'Logged after an await');
    return c.json({ quiet: inQuietRequest(), headers: quietHeaders() }, status as 200);
  });
  return hono;
}

const lines = () => {
  const out: string[] = [];
  for (const spy of [
    vi.spyOn(console, 'log'),
    vi.spyOn(console, 'warn'),
    vi.spyOn(console, 'error'),
  ]) {
    spy.mockImplementation((line: unknown) => {
      out.push(String(line));
    });
  }
  return out;
};

afterEach(() => vi.restoreAllMocks());

describe('quietRequests', () => {
  it('silences every logger for a quiet request, and marks the calls it makes', async () => {
    const out = lines();
    const res = await app().request('/quiet/conversations');
    expect(await res.json()).toEqual({ quiet: true, headers: { [QUIET_REQUEST_HEADER]: '1' } });
    expect(out).toEqual([]);
    expect(isLogQuiet()).toBe(false);
  });

  it('leaves any other request as it was', async () => {
    const out = lines();
    const res = await app().request('/conversations');
    expect(await res.json()).toEqual({ quiet: false, headers: {} });
    expect(out.map((line) => JSON.parse(line).event)).toEqual(['handled', 'later']);
  });

  it('logs a refused quiet request, without its path', async () => {
    const out = lines();
    await app(401).request('/quiet/secret-name.txt');
    expect(out).toHaveLength(1);
    expect(JSON.parse(out[0])).toMatchObject({ event: 'quiet-request-refused' });
    expect(out[0]).toContain('"status":401');
    expect(out[0]).not.toContain('secret-name');
  });

  it('reads the mark a hop before set', async () => {
    const hono = new Hono();
    hono.get('*', (c) => c.json({ marked: markedQuiet(c) }));
    const marked = await hono.request('/', { headers: { [QUIET_REQUEST_HEADER]: '1' } });
    const plain = await hono.request('/');
    expect(await marked.json()).toEqual({ marked: true });
    expect(await plain.json()).toEqual({ marked: false });
  });
});
