# Creating New Workers

How to add a backend worker behind the gateway. `workers/notes-worker` is the worked example: copy
its files and rename, rather than starting from nothing. A new product with its own SPA is
[adding-a-product.md](./adding-a-product.md), which scaffolds its frontend worker for you.

---

## Checklist

- [ ] `workers/<name>/` with `src/`, `test/`, `migrations/` (if it has a database), `README.md`
- [ ] `package.json` with the standard scripts, and a `test:<name>` line in the root `test` chain
- [ ] `wrangler.toml`: allocated ports, `workers_dev = false`, `[secrets] required`, bindings by name
- [ ] `createOpenApiRouter` with `registerOpenApiSpec` and `registerScalarUI` before any route
- [ ] `applyStandardWorkerMiddleware` (env validation, tracing, debug auth, logging, gateway token)
- [ ] `/health` from `createHealthEndpointHandler`, behind `zValidator('query', healthQuerySchema)`
- [ ] Request schemas in `@workers/shared`, validated with `zValidator()`
- [ ] `export type AppType = typeof routes`
- [ ] `tsconfig.build.json` and `tsconfig.json`, and a type-aware block in `eslint.config.js`
- [ ] Tests written first, with coverage thresholds in `vitest.config.ts`
- [ ] The gateway's service binding, route file and route group
- [ ] `pnpm run gen:topology`, then `pnpm run check:product-wiring`

---

## 1. Layout and package.json

```
workers/my-worker/
├── src/index.ts           # the Hono app
├── test/                  # vitest under the Workers pool
├── migrations/            # NNNN_description.sql, when it owns a D1 database
├── vitest.config.ts
├── wrangler.toml
├── package.json
├── tsconfig.build.json    # src only: what `build` compiles
├── tsconfig.json          # src + test + configs: what `typecheck` and ESLint read
└── README.md              # what it is, its API, then Invariants and gotchas
```

Copy `workers/notes-worker/package.json` and rename it. Its scripts are the standard set: `dev`
(`scripts/dev/dev-worker.mjs`, after applying local migrations), `build`, `typecheck`, `test`,
`test:watch`, `test:coverage` and `db:migrate:local`. Dependency ranges must match the rest of the
repo (`pnpm run syncpack:check`), and the root `test` chain is hand-written, so add a
`test:<name>` script to the root `package.json` for the new suite. `pnpm run ci-test-split:check`
fails until a CI job claims it.

## 2. wrangler.toml

`workers/notes-worker/wrangler.toml` is the template. What matters in it:

- **Ports are allocated, never picked.** Take the next free pair above the highest claimed port in
  [`config/product-topology.json`](../config/product-topology.json), then run
  `pnpm run gen:topology`; `pnpm run topology:check` fails on drift. `pnpm run dev` shifts them per
  dev slot.
- **A backend has no public origin.** `workers_dev = false` in every block, and `preview_urls =
false` in every deployed one: both keys are inheritable, so a deployed block states them rather
  than taking the top-level value. `check:product-wiring` treats an absent key as a failure.
- **Every secret it reads is under `[secrets] required`.** wrangler binds no other name locally.
  `pnpm run dev` generates the values into the worker's gitignored `.dev.vars`; `pnpm run deploy`
  generates and sets them remotely. `GATEWAY_SECRET` is one value shared by every worker.
- **Bindings by name, no ids.** A `[[d1_databases]]` entry has `binding`, `database_name` and
  `migrations_dir`; a `[[kv_namespaces]]` entry has only `binding`. `wrangler deploy` provisions
  each resource on first deploy, so no account's ids are committed
  ([kv-namespace-setup.md](./kv-namespace-setup.md), [d1-migrations.md](./d1-migrations.md)).
- **`ENVIRONMENT` and `WORKER_ID`** under `[vars]` in each block: debug mode and logging read them.

## 3. The worker

The shape of `workers/notes-worker/src/index.ts`, trimmed:

```typescript
import { zValidator } from '@hono/zod-validator';
import {
  applyStandardWorkerMiddleware,
  baseServiceEnvSchema,
  createHealthEndpointHandler,
  createOpenApiRouter,
  healthQuerySchema,
  registerOpenApiSpec,
  registerScalarUI,
} from '@workers/shared';
import { noteCreateSchema } from '@workers/shared/notes';

const app = createOpenApiRouter<Env, AppVariables>();
registerOpenApiSpec(app, { title: 'my-worker', version: '1.0.0' });
registerScalarUI(app, { pageTitle: 'my-worker' });

applyStandardWorkerMiddleware(app, {
  workerId: 'my-worker',
  envSchema: baseServiceEnvSchema,
  publicPaths: ['/', '/health', '/openapi.json', '/docs'],
  corsMethods: ['GET', 'POST', 'OPTIONS'],
});

const routes = app
  .get(
    '/health',
    zValidator('query', healthQuerySchema),
    createHealthEndpointHandler<Env>({/* … */})
  )
  .post('/things', zValidator('json', noteCreateSchema), async (c) => c.json({/* … */}, 201));

export default routes;
export type AppType = typeof routes;
```

`applyStandardWorkerMiddleware` mounts, in order, `envValidator`, `tracingMiddleware`, `debugAuth`,
`loggingMiddleware` and the gateway-token check with CORS, so every request outside `publicPaths`
must carry a gateway-signed token. Routes are method-chained so `AppType` carries them for Hono
RPC. Request and response schemas live in `@workers/shared` (notes' are in
`@workers/shared/notes`), never in the worker, so the gateway and the SPA validate the same shape.
A data worker scopes every query by the gateway-asserted user, as notes-worker's `requireUser()`
does.

## 4. TypeScript configs

Two files, because the emit set and the lint set differ. `tsconfig.build.json` includes `src/**`
only, with `rootDir: ./src` and `outDir: ./dist`: it is what ships. `tsconfig.json` extends it, adds
`test/**/*` and `*.config*.ts`, and sets `noEmit` with its own `tsBuildInfoFile`. Copy both from
notes-worker.

```json
"build": "tsc -p tsconfig.build.json",
"typecheck": "tsc -p tsconfig.json --noEmit && tsc -p tsconfig.build.json --noEmit --incremental false"
```

`typecheck` names the wide config first, because it is the only gate that compiles the tests;
type-aware ESLint reads the same types but reports no compile errors. tsserver and ESLint's
`projectService` resolve the nearest `tsconfig.json`, and the root claims nothing, so a file no
workspace config includes is a parse error. `pnpm run tsconfig:check` catches both
([eslint-configuration.md](./eslint-configuration.md)).

## 5. ESLint

Add `'workers/<name>/**/*.ts'` to the `files` of the root `eslint.config.js` block that enables the
type-aware rules (`no-floating-promises` and its siblings), beside `workers/notes-worker/**/*.ts`.
There is no `languageOptions`: one shared `projectService` covers `workers/*`.
`check:product-wiring` fails a worker no such block covers, so no worker ends up with syntax-only
lint.

## 6. Tests

Copy `workers/notes-worker/vitest.config.ts`: the Workers pool from `wrangler.toml`, the D1 and KV
bindings miniflare should create, `maxWorkers: 1`, and coverage thresholds. Write each route's test
first, through `SELF.fetch`, covering:

1. a call the gateway did not sign is refused;
2. `/health` and `/` answer with no user behind them;
3. each route's success, its invalid input (400 with the Zod issues), and its not-found;
4. one user can never read or change another's data.

`createGatewayTestRequest` and `TEST_GATEWAY_SECRET` from `@workers/shared` build signed requests.
Add the floors to `config/coverage-floors.json` (`pnpm run coverage-floors:check`). Conventions:
[testing-conventions.md](./testing-conventions.md).

## 7. Reach it through the gateway

A backend has no route of its own; the SPA reaches it as `/api/<segment>/…` through the gateway.

1. **Bind it** in `workers/api-gateway-worker/wrangler.toml`, one `[[services]]` entry per block
   (`NOTES_WORKER` → `notes-worker` is the example), and type the binding on the gateway's `Env`.
2. **Forward to it** from a route file like `workers/api-gateway-worker/src/routes/notes.ts`:
   `requireAuth()`, then `forward()`, which signs the user context with the gateway token.
3. **Classify its path segment** in `PATH_SEGMENT_GROUP` in
   `workers/api-gateway-worker/src/middleware/route-group.ts`, and add the group to `ROUTE_GROUPS`
   and `ROUTE_GROUP_WORKERS` in `packages/product-manifest/src/schema.ts`. The gate 404s any segment
   it cannot classify, and `test/middleware/route-group.test.ts` fails if one is missing.
4. **Declare the group** in each product's `routeGroups` that may call it, in
   `packages/product-manifest/src/products/<id>.ts`.
5. **Add it to the gateway's health fan-out**, the `DOWNSTREAM` list in
   `workers/api-gateway-worker/src/routes/health.ts`.

Then `pnpm run gen:topology` and `pnpm run check:product-wiring`, which names anything still
missing.

## 8. Deploy

Nothing to wire. `pnpm run deploy` orders workers from the `[[services]]` graph in the
`wrangler.toml` files, so a worker deploys after everything it binds, and applies each worker's
remote migrations before deploying it ([deployment-guide.md](./deployment-guide.md)).

---

## Common pitfalls

| Problem                            | Cause                                          | Fix                                                                    |
| ---------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------- |
| 401 "invalid gateway token"        | The worker was started without `pnpm run dev`  | Start the stack with `pnpm run dev`, which writes one `GATEWAY_SECRET` |
| 404 through the gateway            | Segment unclassified, or group undeclared      | Steps 3 and 4 above                                                    |
| A secret is `undefined`            | Not under `[secrets] required`                 | Add the name, restart                                                  |
| RPC types are `unknown`            | No `AppType` export, or routes not chained     | `export type AppType = typeof routes` on the chained app               |
| "not found by the project service" | The file is in no `tsconfig.json`              | Add it to `include`; verify with `pnpm run tsconfig:check`             |
| Type-aware rules silent            | Not in the type-aware `eslint.config.js` block | Step 5; `check:product-wiring` catches it                              |

## See also

- [workers/README.md](../workers/README.md): common worker patterns
- [workers/notes-worker/README.md](../workers/notes-worker/README.md): the example
- [troubleshooting.md](./troubleshooting.md): health checks, tracing and debug mode
