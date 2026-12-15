/** Session-gated passthrough to notes-worker: every call carries the signed-in user's context. */

import { Hono } from 'hono';
import { forward } from '../forward.js';
import { requireAuth } from '../middleware.js';
import type { Env, AppVariables } from '../env.js';

const NOTES_RESPONSE_HEADERS = ['Content-Type', 'Cache-Control'];

const notesRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

notesRoutes.use('*', requireAuth());

notesRoutes.all('/*', async (c) => {
  const url = new URL(c.req.url);
  const path = url.pathname.replace(/^\/notes/, '') || '/';
  const method = c.req.method;
  const hasBody = method !== 'GET' && method !== 'HEAD';

  const headers = new Headers();
  if (hasBody) headers.set('Content-Type', 'application/json');

  const request = new Request(
    `https://notes-worker/notes${path === '/' ? '' : path}${url.search}`,
    {
      method,
      headers,
      body: hasBody ? await c.req.text() : undefined,
    }
  );

  return forward({
    fetcher: c.env.NOTES_WORKER,
    request,
    env: c.env,
    userContext: c.get('userContext'),
    body: { kind: 'deadline', ms: 10_000 },
    headers: NOTES_RESPONSE_HEADERS,
  });
});

export default notesRoutes;
