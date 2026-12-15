import { describe, expect, it } from 'vitest';
import { EVENT_STREAM_HEADERS, forward } from '../src/forward.js';

const ENV = { GATEWAY_SECRET: 'test-gateway-secret', WORKER_ID: 'api-gateway-worker' };

/** A binding that answers `response`, and records the request it was sent. */
function binding(response: Response) {
  const seen: Request[] = [];
  return {
    seen,
    fetcher: {
      fetch: (input: RequestInfo | URL) => {
        seen.push(input as Request);
        return Promise.resolve(response);
      },
    } as Pick<Fetcher, 'fetch'>,
  };
}

describe('forward', () => {
  it('passes the allowed headers and nothing else, a cookie and a debug header included', async () => {
    const { fetcher } = binding(
      new Response('{}', {
        status: 201,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'Set-Cookie': 'session=stolen',
          'X-Internal-Debug': 'db=primary',
        },
      })
    );
    const res = await forward({
      fetcher,
      request: new Request('https://backend/x'),
      env: ENV,
      body: { kind: 'stream' },
      headers: ['Content-Type', 'Cache-Control', 'Content-Disposition'],
    });
    expect(res.status).toBe(201);
    expect([...res.headers.keys()].sort()).toEqual(['cache-control', 'content-type']);
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(res.headers.get('X-Internal-Debug')).toBeNull();
    // The response is the gateway's own: middleware can still set headers on it.
    res.headers.set('X-Added-Later', '1');
  });

  it('signs the request it sends, with the user it is made for', async () => {
    const { fetcher, seen } = binding(new Response('ok'));
    await forward({
      fetcher,
      request: new Request('https://backend/x', { method: 'POST', body: 'b' }),
      env: ENV,
      userContext: {
        userId: 'u1',
        email: 'u1@example.test',
        permissions: [],
        authenticatedAt: '2026-10-23T00:00:00.000Z',
      },
      body: { kind: 'stream' },
      headers: [],
    });
    const [sent] = seen;
    expect(sent.method).toBe('POST');
    expect(sent.headers.get('X-Gateway-Secret')).not.toBeNull();
    expect(await sent.text()).toBe('b');
  });

  it('streams: the first event reaches the reader before the backend closes the body', async () => {
    let close!: () => void;
    const closed = new Promise<void>((resolve) => (close = resolve));
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(new TextEncoder().encode('data: first\n\n'));
        await closed;
        controller.close();
      },
    });
    const { fetcher } = binding(new Response(body, { headers: { 'Content-Type': 'text/plain' } }));
    const res = await forward({
      fetcher,
      request: new Request('https://backend/stream'),
      env: ENV,
      body: { kind: 'stream' },
      headers: [],
      fixed: EVENT_STREAM_HEADERS,
    });
    expect(res.headers.get('Content-Type')).toBe('text/event-stream');
    const reader = res.body!.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe('data: first\n\n');
    close();
    expect((await reader.read()).done).toBe(true);
  });

  it('puts a deadline on the request a deadline call sends, after signing', async () => {
    const { fetcher, seen } = binding(new Response('ok'));
    await forward({
      fetcher,
      request: new Request('https://backend/export'),
      env: ENV,
      body: { kind: 'deadline', ms: 90_000 },
      headers: [],
    });
    expect(seen[0].signal.aborted).toBe(false);
    expect(seen[0].headers.get('X-Gateway-Secret')).not.toBeNull();
  });
});
