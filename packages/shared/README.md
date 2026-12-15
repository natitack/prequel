# @workers/shared

Shared utilities, types, schemas, and middleware for Cloudflare Workers in this
monorepo. **Check here before writing a utility in a worker**: the extraction
rules (1 occurrence inline, 2 consider, 3+ extract here) and the step-by-step for
adding code are in [packages/README.md](../README.md).

> **Invariants**: [below](#invariants-and-gotchas) | **Docs**: [docs/](./docs/)

---

## Overview

| Category                    | Purpose                                                  |
| --------------------------- | -------------------------------------------------------- |
| **Schemas**                 | Zod validation for all API endpoints                     |
| **Authentication**          | Gateway token service-to-service + Better Auth user auth |
| **Service Binding Helpers** | Reduce binding calls from ~10 lines to 1-3               |
| **Utilities**               | Rate limiting, logging, redaction, test helpers          |
| **Middleware**              | Service auth, maintenance, tracing, logging, API wrapper |
| **OpenAPI & Docs**          | Auto-generated API docs with Scalar UI                   |

| Document                                            | Contents                                             |
| --------------------------------------------------- | ---------------------------------------------------- |
| [authentication-api.md](docs/authentication-api.md) | Gateway token + Better Auth utilities and middleware |

`src/index.ts` is the single barrel and the authoritative list. It is an
explicit named re-export list on purpose: that is what lets tooling verify
statically that a symbol named in a doc actually exists.

---

## Exports Summary

### Schemas

`src/schemas/` holds one module per domain. Each schema carries `.openapi()`
metadata, so the live `GET /openapi.json` + `/docs` (Scalar) on every worker is
the reference that cannot go stale. A product's schemas are a subpath, not barrel
names: the notes API is `@workers/shared/notes`, imported by notes-worker and the
notes SPA.

| Module        | Covers                                                                    |
| ------------- | ------------------------------------------------------------------------- |
| `notes`       | The notes API: `noteSchema`, create and patch bodies, the response shapes |
| `auth`        | `userContextSchema`, the runtime shape of `X-User-Context`                |
| `invitations` | Sign-in invitations                                                       |
| `preferences` | User preferences                                                          |
| `health`      | The `/health` response contract (a worker's liveness, not a product)      |

### Authentication

| Export                        | Purpose                              |
| ----------------------------- | ------------------------------------ |
| `signGatewayRequest()`        | Sign outgoing gateway token requests |
| `validateGatewayRequest()`    | Validate incoming gateway tokens     |
| `timingSafeEqual()`           | Constant-time string comparison      |
| `requireServiceAuth()`        | Middleware: require gateway token    |
| `applyApiWrapperMiddleware()` | Pre-configured CORS + auth           |

`requireServiceAuth()` puts `authInfo` (with its `workerId`) on the context. A
user's session is checked by api-gateway-worker alone, with its own
`requireAuth()` (`workers/api-gateway-worker/src/middleware/user-auth.ts`), so
it is not here.

See: [authentication-api.md](docs/authentication-api.md)

### Service Binding Helpers

| Export                           | Purpose                         |
| -------------------------------- | ------------------------------- |
| `callServiceBinding()`           | Call binding with gateway token |
| `createAuthenticatedRpcClient()` | Type-safe Hono RPC client       |

`callServiceBinding` replaces hand-rolled signing, fetching and parsing:

```typescript
import { callServiceBinding } from '@workers/shared';
import { noteListResponseSchema } from '@workers/shared/notes';

const { notes } = await callServiceBinding({
  fetcher: env.NOTES_WORKER,
  url: 'https://notes-worker/notes',
  env,
  userContext,
  schema: noteListResponseSchema,
});
```

A relay that is not JSON-validated (a stream, a download, a body passed through as is) uses
api-gateway-worker's own `forward` (`src/forward.ts`), which signs the request and copies an
allow-list of response headers; the gateway's notes routes use it.

### Maintenance Mode

A KV-backed, live-flippable kill-switch that takes a public worker "down" for
maintenance without a redeploy.

| Export               | Purpose                                                          |
| -------------------- | ---------------------------------------------------------------- |
| `maintenanceGate()`  | Middleware: 503 all traffic except health paths when ON          |
| `MAINTENANCE_HEADER` | Header (`X-Maintenance`) stamped `true` on every maintenance 503 |

```typescript
import { maintenanceGate } from '@workers/shared';

// Mount early (before auth and routes). Health paths are never gated.
app.use(
  '*',
  maintenanceGate<Env>({
    allowExactPaths: ['/health'], // exact match; query string is ignored
    getKv: (env) => env.MAINTENANCE_KV,
    respond: (c) => c.json({ error: 'maintenance' }, 503, { 'Retry-After': '3600' }),
  })
);
```

- **Live flip (no redeploy):** `pnpm maintenance <product-id> on|off|status`
  toggles that product's `maintenanceFlagKey` in KV.
- **`X-Maintenance: true`:** the gate stamps this header on the `respond()` 503
  whatever the body, so a caller can tell maintenance from an outage.
- **Fail-open:** a KV read error or missing binding is treated as off, so a KV
  outage can never take the site down.
- **Cached in-isolate** for `cacheTtlMs` (default 10s), so a flip propagates
  within ~10s with at most ~one KV read per isolate.
- **Never gate the deploy health-wait:** a deploy polls a health endpoint to
  decide success, so that exact path must be in `allowExactPaths`.

Operating it per product: [maintenance-mode.md](../product-manifest/docs/maintenance-mode.md)

### Utilities

| Export                                   | Purpose                                         |
| ---------------------------------------- | ----------------------------------------------- |
| `FixedWorkersKVStore`                    | Rate limiter KV store                           |
| `redactEmail()` / `redactEmailsInText()` | `a***@example.com` for a log line               |
| `redactSensitiveHeaders()`               | A header record with its secrets masked         |
| `bindLogFields()`                        | Put a route's field on `request_complete`       |
| `logSafeFields()`                        | The content rule, enforced at the door          |
| `isRecord()` / `envRecord()`             | Narrow `unknown`; read an env by a runtime name |
| `fnv1a32()` / `fnv1a32Hex()`             | A fast, non-cryptographic hash                  |
| `arrayBufferToBase64()` and its inverse  | Base64 over bytes, with no Node `Buffer`        |
| `isPlaceholderSecret()`                  | Is a secret absent or the local placeholder?    |

**`redactEmail()`** returns `a***@example.com`, or `'(none)'` / `'(malformed)'`, and is
not a hash: an email's hash is dictionary-reversed in seconds. Every worker's logs are
persistent and searchable, so it matters.

**`bindLogFields(c, fields)`** puts something a route learned onto the
`request_complete` line, which `loggingMiddleware` emits here and so knows
nothing about any worker's domain; without it, a run of identical status codes
cannot be attributed to the caller that caused them. Bound fields land under
`metadata`, so they can never shadow an envelope key, and the key is absent
rather than `{}` when nothing bound anything: "this request had no stage" and
"nothing here binds fields yet" are different claims. Binding after `next()` is
impossible by construction, and `request_start` takes no fields, since it is emitted
before the handler exists.

**A quiet request leaves no line** (`@workers/shared/quiet`, a subpath because Hono's context
storage reads `node:async_hooks`, which the SPAs cannot load). `quietRequests(workerId, isQuiet)`,
mounted before the logging middleware, runs a request `isQuiet` picks with every `createLogger`
logger silent, and `quietHeaders()` marks the calls it makes with `X-Quiet-Request: 1`, which the
next hop trusts behind service auth (`markedQuiet`). A refused one is still logged, without its
path. No worker in this repository mounts it yet.

**`logSafeFields()` is the door, and the door decides.** Every value is checked
before it reaches a line: a number must be finite, and a string must be at most
`LOG_FIELD_MAX_CHARS` (64) characters of `[A-Za-z0-9._:/-]`: no whitespace, no
quotes, no `@`, ASCII only. At most `LOG_FIELD_MAX_KEYS` (12) fields, keys held
to the same shape. A refused value becomes `UNSAFE_LOG_FIELD` (`'(unsafe)'`) and
a refused key is counted under `logFieldsDropped`, because a silent drop teaches
the caller nothing.

The point of that shape is that it cannot carry a meaningful fragment of free
text: it admits slugs, ids, path templates and model names and refuses a sentence,
an email address and a note's body alike. What it does not catch is a secret already
shaped like an identifier; an API key looks exactly like a session id. That limit is
asserted in `src/utils/__tests__/structured-logger.test.ts`, so narrowing the
pattern is a contract change the test makes visible.

**`userContextSchema`** (`src/schemas/auth.ts`) is the runtime shape of
`X-User-Context`. `validateGatewayRequest` parses the header against it and
fails closed: a header that is present but unparseable or structurally
invalid is a 401. An absent header stays valid, since service-to-service calls with
no user behind them legitimately omit it.

### Also exported (not covered in detail here)

| Area               | Entry points                                             |
| ------------------ | -------------------------------------------------------- |
| Worker bootstrap   | `applyStandardWorkerMiddleware`, `envValidator`          |
| Structured logging | `createLogger`, `loggingMiddleware`                      |
| Tracing            | `tracingMiddleware` + trace-id propagation               |
| Feature flags      | `flagsMiddleware`, `FlagReader`                          |
| Request hardening  | `blockDirectHTTP`, `debugAuth`, `createDebugEndpoints`   |
| Errors             | `handleApiError`, `handleApiErrorWithTrace`, `ApiError`  |
| Identity signing   | `signIdentity`, `verifyIdentity`, `identitySignatureFor` |

There is no `successResponse` / `errorResponse` pair; use `c.json()` and the
named error helpers above.

### Endpoint Factories

Factory functions that create standardized Hono handlers for common patterns.

| Factory                         | Purpose       | Use When                           |
| ------------------------------- | ------------- | ---------------------------------- |
| `createHealthEndpointHandler()` | Health checks | All workers (standardized /health) |

```typescript
import { createHealthEndpointHandler, healthQuerySchema } from '@workers/shared';
import { zValidator } from '@hono/zod-validator';

app.get(
  '/health',
  zValidator('query', healthQuerySchema),
  createHealthEndpointHandler({
    getWorkerId: (env) => env.WORKER_ID,
    version: '1.0.0',
  })
);
```

The factory supplies the standardized response (`workerId`, `version`,
`timestamp`, `responseTimeMs`), the `depth=deep` / `includeExternal=true` query
parameters, and two optional probes: `checkExternalDependencies` for
third-party services (one `{ name, status, responseTimeMs, lastChecked }` entry
each, plus `error` when it threw) and `checkDownstreamWorkers` for service
bindings. `d1HealthProbe` is a ready-made probe for a D1 binding.

### OpenAPI & Documentation

| Export                  | Purpose                               |
| ----------------------- | ------------------------------------- |
| `createOpenApiRouter()` | Create OpenAPI-enabled Hono router    |
| `registerOpenApiSpec()` | Register `/openapi.json` endpoint     |
| `registerScalarUI()`    | Register `/docs` interactive UI       |
| `createRoute`           | Re-export from @hono/zod-openapi      |
| `z`                     | Re-export Zod with OpenAPI extensions |

Register the spec and the UI before any route; the wiring is in
[workers/README.md](../../workers/README.md#openapi-router). Every worker that does
serves `GET /openapi.json` and `GET /docs`.

### Test Helpers

| Export                       | Purpose                           |
| ---------------------------- | --------------------------------- |
| `TEST_GATEWAY_SECRET`        | Shared test gateway secret        |
| `createGatewayTestRequest()` | Gateway-token-signed test request |

`createGatewayTestRequest(url, method, workerId)` signs the request with
`TEST_GATEWAY_SECRET`; pass `{ GATEWAY_SECRET: TEST_GATEWAY_SECRET, WORKER_ID:
'test-worker', MY_KV: mockKv }` as the env, so a worker's `fetch` can be
exercised without a real gateway secret.

---

## Development

```bash
pnpm --filter @workers/shared run build      # emit dist/ (workers resolve through it)
pnpm --filter @workers/shared run test       # unit tests
pnpm --filter @workers/shared run test:coverage  # with its thresholds, as CI runs it
pnpm --filter @workers/shared run bench      # schema + auth-signing benchmarks
```

---

## Invariants and gotchas

### Where code goes

`src/` is organised by concern, and the barrel re-exports all of it but the subpaths
`package.json`'s `exports` names: `@workers/shared/notes` and `@workers/shared/quiet`. A
product's schema stays out of the barrel, so a change to it rebuilds only that
product's workers:

| Directory           | Contents               | When to use                            |
| ------------------- | ---------------------- | -------------------------------------- |
| `src/schemas/`      | Zod validation schemas | API request/response validation        |
| `src/types/`        | TypeScript interfaces  | Shared type definitions                |
| `src/utils/`        | Helper functions       | Auth signing, rate limiting, logging   |
| `src/middleware/`   | Hono middleware        | Service auth, maintenance, logging     |
| `src/factories/`    | Router and middleware  | A new worker's standard wiring         |
| `src/flags/`        | Feature flags          | Reading a flag in a request            |
| `src/integrations/` | OpenAPI and Scalar     | A worker's `/openapi.json` and `/docs` |

**`src/index.ts` must stay an explicit `export { … } from` list, never
`export *`.** Tooling parses that barrel to verify the symbols the docs name are
real: `check-doc-rot.mjs`'s D4 reads it, and a star re-export makes the export
set unresolvable without a type checker, so D4 would silently stop catching a
deleted symbol. A utility that is not in the barrel is unreachable, and the next
person writes it again.

**Every name the barrel exports needs an importer.** knip's entry-export check
(`includeEntryExports` in `knip.jsonc`) reports one that nothing in the repo
imports, so export a schema's inferred type when a caller uses it, not by
default, and write the test alongside the implementation. Two things break that
check:

- **`tsconfig.json`'s `"rootDir": null` becoming `"."`.** tsc reads both as this
  directory, but knip then maps dist/index.js to a nonexistent `./index.*`,
  credits no import of `@workers/shared`, and reports every barrel name.
- **Importing the barrel as a namespace** (`import * as x from '../index.js'`)
  marks every name in it used. Import the names you pin.

**No module runs code at import.** `"sideEffects": false` lets a bundler drop what a page never
uses, so a module with an import-time effect would be dropped or kept unpredictably.

### Anti-patterns

- **Never import from a worker into shared** — the dependency direction is what
  keeps this package importable from all of them.
- **Never add worker-specific logic** — if only one worker can use it, it is not
  shared code.
- **Never add an external dependency without review.** Everything here is
  imported by every worker, so a dependency added for one caller is paid for in
  every bundle, in every deploy.

### Related

- [SECURITY.md](../../SECURITY.md) — security architecture
- [Zod docs](https://zod.dev) · [Hono docs](https://hono.dev)
