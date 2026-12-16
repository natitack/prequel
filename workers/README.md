# Workers

The deployed Cloudflare Workers. This page covers the patterns and conventions common to all of
them; each worker's own `README.md` covers itself, including the invariants that matter when
changing it.

| Worker                                    | Role                                                       |
| ----------------------------------------- | ---------------------------------------------------------- |
| [api-gateway-worker](api-gateway-worker/) | The auth boundary: Better Auth per realm, route-group gate |
| [notes-worker](notes-worker/README.md)    | The notes API over D1, reached only through the gateway    |
| [notes-app-worker](notes-app-worker/)     | The Notes SPA host and its `/api` proxy                    |

TDD, DRY and the docs-in-the-same-PR rule apply here as everywhere ([AGENTS.md](../AGENTS.md)).

## Task Navigation

| Task               | Read                                                          |
| ------------------ | ------------------------------------------------------------- |
| Add new endpoint   | Worker's README.md + [Hono docs](https://hono.dev)            |
| Add validation     | [Zod validator docs](https://hono.dev/docs/guides/validation) |
| Add a KV namespace | [KV setup](../docs/kv-namespace-setup.md) + Worker README     |
| Add authentication | [SECURITY.md](../SECURITY.md)                                 |
| Deploy             | [Deployment guide](../docs/deployment-guide.md)               |
| Debug issues       | [Troubleshooting](../docs/troubleshooting.md)                 |
| Create new worker  | [Creating new workers](../docs/creating-new-workers.md)       |

## Common Patterns

### OpenAPI Router

New routers use `createOpenApiRouter`, which serves `GET /openapi.json` and `GET /docs` (Scalar):

```typescript
import { createOpenApiRouter, registerOpenApiSpec, registerScalarUI } from '@workers/shared';

const app = createOpenApiRouter<Env, AppVariables>();

// 1. OpenAPI docs before any route
registerOpenApiSpec(app, { title: 'my-worker', version: '1.0.0' });
registerScalarUI(app, { pageTitle: 'my-worker' });

// 2. Middleware, then 3. routes, chained so the types survive
const routes = app.get('/', handler).post('/items', zValidator('json', itemSchema), create);

export default routes;
export type AppType = typeof routes;
```

[notes-worker](notes-worker/README.md) is the worked example. api-gateway-worker builds a plain
`new Hono()` app and keeps its RPC types the same way, by method chaining.

### Standard middleware

`applyStandardWorkerMiddleware` from `@workers/shared` applies env validation (`envValidator()`), debug auth,
security headers, CORS, and the gateway-token check on every path not listed in `publicPaths`:

```typescript
applyStandardWorkerMiddleware(app, {
  workerId: 'notes-worker',
  envSchema: baseServiceEnvSchema,
  publicPaths: ['/', '/health', '/openapi.json', '/docs'],
  corsMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
});
```

### Gateway token service authentication

A backend refuses any call without the gateway token; `requireServiceAuth()` is the check the
standard middleware mounts. The gateway calls a backend through `callServiceBinding`, which signs
the headers ([SECURITY.md](../SECURITY.md#service-to-service-authentication)).

### Zod validation

```typescript
import { zValidator } from '@hono/zod-validator';
import { noteCreateSchema } from '@workers/shared/notes';

app.post('/notes', zValidator('json', noteCreateSchema), async (c) => {
  const input = c.req.valid('json'); // typed
});
```

Request and response schemas live in `@workers/shared`, never in a worker, so the SPA and the
backend validate against the same definition.

### Health endpoint factory

```typescript
app.get(
  '/health',
  zValidator('query', healthQuerySchema),
  createHealthEndpointHandler<Env>({
    getWorkerId: (env) => env.WORKER_ID,
    version: '1.0.0',
    checkExternalDependencies: async (env) => [await d1HealthProbe(env.NOTES_DB)],
  })
);
```

All options: [packages/shared/README.md](../packages/shared/README.md#endpoint-factories).

### API gateway pattern

```
notes-app-worker (SPA host)  ──/api/*──▶  api-gateway-worker  ──NOTES_WORKER──▶  notes-worker
```

- The SPA host proxies `/api/*` to the gateway, stripping `/api` and stamping `X-Forwarded-Host`.
  It is a thin `createSpaHost()` config over [`@workers/spa-host`](../packages/spa-host/README.md);
  hosting behaviour belongs in that package, not in a worker.
- The gateway resolves the product from that host, verifies the Better Auth session for its realm,
  and forwards to the backend with the gateway token and the user's context.
- Backends never see a cookie and have no public origin.

**Adding an API subtree:**

1. Add a route module in `workers/api-gateway-worker/src/routes/` and mount it in `src/index.ts`.
2. **Classify it into a route group.** Gating is deny-by-default, so an unclassified subtree is
   refused for every product, and `test/middleware/route-group.test.ts` fails until you do.
3. Add the group to the product's `routeGroups` in its manifest entry.
4. The SPA reaches it at `/api/...`.

## Platform limits

On the Workers Free plan an invocation may make 50 external subrequests
([limits](https://developers.cloudflare.com/workers/platform/limits/)); service-binding calls do not
count toward it.

### A promise belongs to the request that created it

workerd settles a promise only inside the request that created it, and module scope outlives every
request, so a pending promise cached at module scope fails every later request that awaits it once
its own request has ended. Cache only settled values: what a request's own `await` returned.
`getAuth` in api-gateway-worker's `src/auth.ts` is the shape.

## Anti-patterns

### Never Do

- **Never create worker-specific schemas** — use `@workers/shared`
- **Never bypass gateway token auth** — every service binding call carries it
- **Never return non-JSON from API endpoints** — keep one response format
- **Never forget to export `AppType`** — it breaks RPC type inference for clients
- **Never use Service Worker format** — ES modules only
- **Never hardcode secrets** — `[secrets] required` and wrangler secrets
- **Never register OpenAPI after catch-all routes** — Hono matches in registration order

### Route order

Hono matches routes in registration order, so a catch-all registered first swallows everything
after it. The order is: OpenAPI registration, middleware, routes, catch-all, export.

### Always Do

- **Import from `@workers/shared`** — check it before writing a utility
- **Clone immutable responses** before middleware edits their headers:
  `new Response(response.body, response)` for anything from `ASSETS` or `fetch`
- **Run one workspace's tests at a time** — `pnpm --filter {worker-name} run test`

## Shared Configuration

| Config           | Description                                               |
| ---------------- | --------------------------------------------------------- |
| `GATEWAY_SECRET` | The same value on the gateway and every backend           |
| `WORKER_ID`      | Unique per worker and environment, in `[vars]`            |
| Bindings         | D1 and KV by name only; `wrangler deploy` provisions them |
| ESLint           | Type-aware rules from the root `eslint.config.js`         |

### Secrets: `[secrets] required`

- **`[secrets] required` in a worker's `wrangler.toml` lists every secret it reads.** Once the table
  exists, wrangler binds only `required` names and `[vars]`, so a name missing from it is silently
  absent. `pnpm run dev` writes the local values into `.dev.vars`; `pnpm run deploy` sets the
  deployed ones.
- **`[env.staging.secrets]` and `[env.production.secrets]` stay `required = []`**: the deploy sets
  secrets after the upload, and a non-empty list makes the upload refuse. `check:product-wiring`
  holds both rules.

### TypeScript and ESLint

Each worker has two tsconfigs: `tsconfig.build.json` is the emit contract (`src/**` only), and
`tsconfig.json` extends it with tests and configs for typecheck, the editor and lint. The repo root
claims no file, so one no workspace config claims is a parse error; `tsconfig:check` keeps that from
happening. A new worker also needs a rules block in the root `eslint.config.js`, which
`check:product-wiring` asks for. Details: [eslint-configuration.md](../docs/eslint-configuration.md)
and [creating-new-workers.md](../docs/creating-new-workers.md).

## Development Ports

Ports are **allocated, not chosen**: `pnpm run gen:product` assigns them and writes the table to
[`config/product-topology.json`](../config/product-topology.json). `pnpm run topology:check` fails
if it drifts, and `check:product-wiring` fails if two workers claim one port.

```bash
node -e "console.table(require('./config/product-topology.json').ports)"
```

### Several stacks at once: dev slots

The ports in `wrangler.toml` and `vite.config.ts` are slot 0's. `pnpm run dev` first acquires a
**dev slot** (`scripts/dev/dev-slot.mjs`) and shifts every worker, inspector and Vite port by
1000 × slot, so up to three worktrees run stacks side by side. The lease is reclaimed when its pid
or worktree is gone; `pnpm run dev:slots` lists who holds what, and `DEV_SLOT=<n>` forces one. The
offset is applied at runtime and never written to a file, which is what keeps `topology:check`
meaningful: never add a slot dimension to the topology file.

### The front door

`scripts/dev/front-door.mjs` puts one port, **1910**, in front of every slot and routes by `Host`,
WebSocket upgrades included:

| Host                                   | Reaches                             |
| -------------------------------------- | ----------------------------------- |
| `<product>.localhost:1910`             | that product's SPA worker in slot 0 |
| `<product>.s<n>.localhost:1910`        | the same worker in slot `n`         |
| `<product>-vite[.s<n>].localhost:1910` | its Vite server, hot reload too     |

An unknown host answers 404 listing the known ones; a target that is not listening answers 502. The
door belongs to no stack: the first `pnpm run dev` starts it, later stacks reuse it, and it exits a
minute after the last stack stops.

### A product is its hostname

**Open a product at `http://<product>.localhost:1910`, never at a worker's port.** The gateway
resolves a product from the host its SPA worker forwards, so a call from `localhost:<port>` answers
`421 unknown_product`, and auth rejects that origin. Passkeys use the full host as the rpID and
cookies are host-only, so each slot signs in separately. Backend workers have no hostname:
`curl localhost:<port>` reaches them.

### Local D1 migrations

`scripts/db/migrate-local.mjs` runs before a worker starts. It fingerprints the worker's
`migrations/` directory and skips wrangler when nothing changed. See
[d1-migrations.md](../docs/d1-migrations.md).

## Testing Workers

```bash
pnpm --filter {worker-name} run test         # one workspace, in isolation
pnpm --filter {worker-name} run test:watch
pnpm run test:workers                        # every worker, two at a time
```

Worker suites run in workerd through `@cloudflare/vitest-plugin`, with D1 and KV in Miniflare.
Their conventions: [testing-conventions.md](../docs/testing-conventions.md#worker-suites).

## See also

- [Hono best practices](https://hono.dev/docs/guides/best-practices)
- [Creating new workers](../docs/creating-new-workers.md)
- [Security model](../SECURITY.md)
