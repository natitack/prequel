/**
 * The notes backend over D1 `notes-db`. Internal only: it has no route, so the gateway's
 * `NOTES_WORKER` binding is the way in, and every call carries a gateway-signed user.
 */

import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  applyStandardWorkerMiddleware,
  baseServiceEnvSchema,
  createHealthEndpointHandler,
  createOpenApiRouter,
  d1HealthProbe,
  healthQuerySchema,
  registerOpenApiSpec,
  registerScalarUI,
} from '@workers/shared';
import { noteCreateSchema, notePatchSchema } from '@workers/shared/notes';
import type { AppVariables, Env } from './env.js';
import { createNote, deleteNote, listNotes, patchNote, readNote } from './notes.js';
import { requireUser } from './principal.js';

const PUBLIC_PATHS = ['/', '/health', '/openapi.json', '/docs'];

const idParamSchema = z.object({ id: z.string().min(1).max(64) });

/** A refused body is a 400 with Zod's issues, so the SPA can show what was wrong. */
const validationHook = (
  result: { success: boolean; error?: { issues: unknown } },
  c: { json: (body: unknown, status: 400) => Response }
) =>
  result.success
    ? undefined
    : c.json({ error: 'invalid_request', issues: result.error?.issues }, 400);

const notFound = { error: 'not_found', message: 'No such note' } as const;

const app = createOpenApiRouter<Env, AppVariables>();

registerOpenApiSpec(app, { title: 'notes-worker', version: '1.0.0' });
registerScalarUI(app, { pageTitle: 'notes-worker' });

applyStandardWorkerMiddleware(app, {
  workerId: 'notes-worker',
  envSchema: baseServiceEnvSchema,
  publicPaths: PUBLIC_PATHS,
  corsMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
});

// Mounted under `/notes` only: `publicPaths` above exempts nothing mounted after it.
app.use('/notes', requireUser());
app.use('/notes/*', requireUser());

const routes = app
  .get('/', (c) => c.json({ service: 'notes-worker', environment: c.env.ENVIRONMENT }))
  .get(
    '/health',
    zValidator('query', healthQuerySchema),
    createHealthEndpointHandler<Env>({
      getWorkerId: (env) => env.WORKER_ID,
      version: '1.0.0',
      checkExternalDependencies: async (env) => [await d1HealthProbe(env.NOTES_DB)],
    })
  )
  .get('/notes', async (c) => c.json({ notes: await listNotes(c.env.NOTES_DB, c.get('userId')) }))
  .post('/notes', zValidator('json', noteCreateSchema, validationHook), async (c) => {
    const note = await createNote(c.env.NOTES_DB, c.get('userId'), c.req.valid('json'));
    return c.json({ note }, 201);
  })
  .get('/notes/:id', zValidator('param', idParamSchema), async (c) => {
    const note = await readNote(c.env.NOTES_DB, c.get('userId'), c.req.valid('param').id);
    return note === null ? c.json(notFound, 404) : c.json({ note });
  })
  .patch(
    '/notes/:id',
    zValidator('param', idParamSchema),
    zValidator('json', notePatchSchema, validationHook),
    async (c) => {
      const note = await patchNote(
        c.env.NOTES_DB,
        c.get('userId'),
        c.req.valid('param').id,
        c.req.valid('json')
      );
      return note === null ? c.json(notFound, 404) : c.json({ note });
    }
  )
  .delete('/notes/:id', zValidator('param', idParamSchema), async (c) => {
    const deleted = await deleteNote(c.env.NOTES_DB, c.get('userId'), c.req.valid('param').id);
    return deleted ? c.body(null, 204) : c.json(notFound, 404);
  });

export default routes;
export type AppType = typeof routes;
