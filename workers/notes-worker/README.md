# notes-worker

The Notes backend: create, read, update and delete a user's notes in D1 (`NOTES_DB`). It has no
public origin. The SPA calls `/api/notes…`, its host forwards to api-gateway-worker, and the gateway
checks the session and calls this worker over its `NOTES_WORKER` service binding with the gateway
token and the signed-in user's context.

## Quick reference

- **Port**: 8813 · inspector 9255 (slot 0; [dev slots](../README.md#several-stacks-at-once-dev-slots))
- **Database**: D1 `NOTES_DB` (`notes-db` in production), migrations in `migrations/`
- **Docs**: `GET /openapi.json`, and Scalar at `GET /docs`
- **Schemas**: `@workers/shared/notes` (`noteCreateSchema`, `notePatchSchema`, `noteSchema`)

## API

Every `/notes` route needs the gateway token and a user in `X-User-Context`; a call with neither is
refused before the handler.

| Method   | Path         | Body                              | Answers                                              |
| -------- | ------------ | --------------------------------- | ---------------------------------------------------- |
| `GET`    | `/notes`     | -                                 | `200 { notes }`, the user's notes, newest edit first |
| `POST`   | `/notes`     | `{ title, body? }`                | `201 { note }`; `400` with Zod's issues              |
| `GET`    | `/notes/:id` | -                                 | `200 { note }`; `404` when it is not the user's      |
| `PATCH`  | `/notes/:id` | `{ title?, body? }`, one at least | `200 { note }`; `400`; `404`                         |
| `DELETE` | `/notes/:id` | -                                 | `204`; `404`                                         |

`GET /`, `GET /health` (with a D1 probe), `GET /openapi.json` and `GET /docs` are public.

## Development

```bash
pnpm --filter notes-worker run dev             # applies local migrations, then wrangler dev
pnpm --filter notes-worker run test            # workerd + Miniflare D1
pnpm --filter notes-worker run test:coverage   # with the floors in vitest.config.ts
pnpm --filter notes-worker run typecheck
```

`pnpm run dev` starts it with the rest of the stack. A new migration is a new numbered file in
`migrations/` ([d1-migrations.md](../../docs/d1-migrations.md)).

## Invariants and gotchas

### Every query is scoped by `user_id`

The table holds every user's notes. Each statement in `src/notes.ts` binds the caller's id in its
`WHERE` clause, reads included, so a note id from another user answers `404`, never `403`: a
different status would confirm that the id exists. A new query takes the user id as a parameter,
and its test proves a second user cannot see or change the first one's row.

### The user comes from the gateway, and only from it

`src/principal.ts` takes the user id from the gateway-signed `X-User-Context`. A request whose
context names no user, or a placeholder identity a debug caller carries, is `401`, so no two callers
share one store. The worker never reads a cookie.

### Reachable only through the gateway binding

`workers_dev = false` and `preview_urls = false` in every deployed environment, stated explicitly
because both keys are inherited ([SECURITY.md](../../SECURITY.md#service-to-service-authentication)).
The binding is the only way in, and the gateway's `notes` route group is what exposes it to the
product: a route added here is unreachable until the gateway forwards it.

### Schemas live in `@workers/shared/notes`

The SPA, the gateway and this worker validate against the same Zod definitions. Change a field there,
never in a local copy, and the change reaches all three at compile time.

### `requireUser` is mounted on `/notes` and `/notes/*` only

Not on `*`: `publicPaths` exempts a path from the standard middleware, not from a middleware mounted
after it, so a wildcard mount would gate `/health` and `/docs` too. A new subtree needs its own
mount.
