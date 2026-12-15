/**
 * A notes-worker stand-in: answers `/health`, 404s `/notes/missing`, and echoes everything else
 * the gateway forwarded. The echo carries headers the gateway must drop as well as ones it keeps.
 */

import { mockWorkerHealth } from './helpers';

/** The `GATEWAY_SECRET` vitest.config.ts binds, which a signed request carries. */
const GATEWAY_SECRET = 'test-gateway-secret';

export async function NOTES_WORKER(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/health') return mockWorkerHealth('notes-worker');
  if (url.pathname === '/notes/missing') {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }
  return Response.json(
    {
      method: request.method,
      path: url.pathname,
      search: url.search,
      body: request.method === 'GET' || request.method === 'HEAD' ? null : await request.text(),
      contentType: request.headers.get('Content-Type'),
      userContext: request.headers.get('X-User-Context'),
      signed: request.headers.get('X-Gateway-Secret') === GATEWAY_SECRET,
      cookie: request.headers.get('Cookie'),
    },
    {
      headers: {
        'Cache-Control': 'private, no-store',
        'Set-Cookie': 'notes-worker=internal',
        'X-Notes-Internal': 'db=primary',
      },
    }
  );
}
