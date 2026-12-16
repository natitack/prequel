# Troubleshooting

Symptom first, then the tools: health checks, request tracing, logs and debug mode. A failure
specific to one worker is in that worker's README, under **Invariants and gotchas**. Dev container
problems are in [devcontainer.md](./devcontainer.md#troubleshooting).

---

## Find the worker behind a 5xx

1. **Run a deep health check** through the product's origin:
   `curl 'http://notes.localhost:1910/api/health?depth=deep'` locally, or the deployed apex from
   `config/public-apps.json`. A service with `status: "unhealthy"` and its `error` name the failing
   worker ([Health checks](#health-checks)).
2. **Take the `X-Trace-Id`** from the response headers or the error body.
3. **Read the logs for that trace id**: every worker in the chain logs the same `traceId`
   ([Reading logs](#reading-logs)).
4. **Read the error's `chain` and `source`** to see which worker originated it
   ([Error responses](#error-responses)).
5. **Call that worker directly**, locally, with a debug token ([Debug mode](#debug-mode)).

## Auth: 401, 403, 421, and a 404 that should not be

| Symptom                           | Cause and fix                                                                                                                                                                       |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 403 from a backend                | No gateway token: the call did not go through the gateway's `forward()` or `callServiceBinding`                                                                                     |
| 401 "invalid gateway token"       | `GATEWAY_SECRET` differs between workers. Locally, a worker started some way other than `pnpm run dev`, which writes one value into every `.dev.vars`; restart the stack            |
| 401 deployed                      | A secret missing or different on a worker: run `pnpm run deploy` again, which sets them. `pnpm exec wrangler secret list --env production -c workers/<w>/wrangler.toml` lists names |
| 401 on a protected route          | No or expired session cookie for that product's realm: sign in on the product's own origin                                                                                          |
| 421 `{"error":"unknown_product"}` | The request reached the gateway with no `X-Forwarded-Host` naming a product. Go through the product's host (`notes.localhost:1910`), not a worker's own port                        |
| 404 on a subtree that exists      | The forwarded host names a product that does not declare that route group (`requireRouteGroup()`); the 404 is deliberate                                                            |
| 404 from every origin on a route  | Its first path segment is unclassified: add it to `PATH_SEGMENT_GROUP` or `UNGATED_SEGMENTS` in `workers/api-gateway-worker/src/middleware/route-group.ts`                          |
| Sign-in says nothing was sent     | The address is not in the product's owner variable and has no invitation. Invite-only answers every other address identically, by design                                            |

The forwarded host must include the port, since the gateway matches the full host, and on a dev
slot above 0 it carries the slot's label (`notes.s1.localhost:1910`); a gateway refuses a host on
any slot but its own. The gateway's rules are in its [README](../workers/api-gateway-worker/README.md).

## Service bindings and KV

- **A service-binding call times out**: the target is not running or not deployed, throws on the
  request, or loops. Locally, check its line in the `pnpm run dev` output; deployed, tail it
  ([Reading logs](#reading-logs)).
- **A KV or D1 binding is undefined**: the binding name in `wrangler.toml` differs from the code, or
  the worker was started outside `pnpm run dev`. Deployed, wrangler provisions every binding by name
  on first deploy ([kv-namespace-setup.md](./kv-namespace-setup.md)).
- **A table does not exist locally**: the migrations have not run. `pnpm run db:migrate:local`, or
  `pnpm run reset:local` for a clean slate ([d1-migrations.md](./d1-migrations.md)).

## Tests

- **Flaky when run together**: the Workers pool races across workers in parallel. Run one
  workspace: `pnpm --filter <worker> run test`.
- **"Cannot find module" or tests pass against old code**: `pnpm install` from the root, then build
  the packages workers resolve through `dist` (`pnpm run worktree:init` does both).
- **E2E fails only on one viewport**: a scenario that does not apply to a width needs the matching
  tag (`@wide`, `@narrow`), which that project's `grep` reads
  ([testing-conventions.md](./testing-conventions.md#e2e-tests-playwright)).

## Deploys

- **A deploy fails before uploading**: run `pnpm run typecheck`, then bundle one worker without
  uploading: `pnpm exec wrangler deploy --dry-run --env production -c workers/<worker>/wrangler.toml`.
- **"Not logged in" or an account error**: `pnpm exec wrangler whoami`; sign in again with
  `pnpm exec wrangler login --callback-host 0.0.0.0` in the dev container
  ([devcontainer.md](./devcontainer.md#sign-in)).
- **A product answers with its maintenance page**: its kill switch is on
  ([deployment-guide.md](./deployment-guide.md#maintenance-kill-switch)).
- **What is deployed**: `pnpm exec wrangler deployments list --env production -c workers/<worker>/wrangler.toml`.

The deploy itself is [deployment-guide.md](./deployment-guide.md).

## Local development

- **"Address already in use"**: `pnpm run dev:clean` kills this worktree's orphans and restarts.
  The base ports are in `config/product-topology.json`, shifted by 1000 per dev slot. Do not
  `kill -9` a process holding one: it may be another worktree's stack. `pnpm run dev:kill` stops
  only this worktree's processes, and `pnpm run dev` names the owning worktree, branch and pid
  rather than seizing a port.
- **No free dev slot**: `pnpm run dev:slots` lists the leases. A lease whose process or worktree is
  gone is reclaimed on the next start; `DEV_SLOT=<n>` picks one.
- **Every product's `/api` answers 421**: the front door on port 1910 is not running. `pnpm run dev`
  starts it; `node scripts/dev/front-door.mjs ensure` starts it alone.
- **`c.env` values undefined**: the name is not under the worker's `[secrets] required` (wrangler
  binds no other), or the worker was started by hand. `pnpm run dev` generates each worker's
  gitignored `.dev.vars` with `scripts/dev/dev-vars.mjs`; restart after adding a name. Never open
  `.dev.vars` to check a value: the agent guard refuses it
  ([agent-safety.md](./agent-safety.md#what-the-guard-refuses)).
- **Where is the magic link?** Locally, wrangler simulates the `send_email` binding: it writes each
  message to a file and prints its path in the `pnpm run dev` console. Open it and follow the link.
  Sign in as `owner@example.com`.
- **The stack looks up but something is off**: `pnpm run stack:check` probes it read-only and exits
  0 when nothing is running.

---

## Health checks

```
notes-app-worker  /api/health
└── API_GATEWAY (api-gateway-worker)  /health, the aggregate
    └── NOTES_WORKER (notes-worker)
```

The gateway's `/health` probes each binding in `DOWNSTREAM`
(`workers/api-gateway-worker/src/routes/health.ts`), and reports a binding absent from the deploy
rather than skipping it.

| Parameter         | Values            | Default   | Effect                                |
| ----------------- | ----------------- | --------- | ------------------------------------- |
| `depth`           | `shallow`, `deep` | `shallow` | `deep` also probes downstream workers |
| `includeExternal` | `true`, `false`   | `false`   | Also probe each worker's dependencies |

`healthy` and `degraded` answer 200; `unhealthy` answers 503. The aggregate carries
`services.<worker>.{status, responseTimeMs, error?}` and a `summary` of counts, and each check times
out after a few seconds.

A worker's `/health` is `createHealthEndpointHandler` from `@workers/shared`, behind
`zValidator('query', healthQuerySchema)`. Pass `checkExternalDependencies` for what it depends on
(notes-worker passes `d1HealthProbe`) and `checkDownstreamWorkers` for a worker that fronts others.
Keep `/health` in the middleware's `publicPaths`.

## Request tracing

Every request gets a trace id that propagates through every service-binding call:

| Header             | Purpose                                       |
| ------------------ | --------------------------------------------- |
| `X-Trace-Id`       | One id for the whole chain, on every response |
| `X-Span-Id`        | One id per worker in the chain                |
| `X-Parent-Span-Id` | The calling worker's span                     |

Logs are JSON lines carrying `level`, `timestamp`, `traceId`, `spanId`, `workerId`, `event` and
`message`, plus fields per event: `request_start`, `request_complete` (`method`, `path`,
`statusCode`, `durationMs`), `service_call_start`, `service_call_complete`, `service_call_error`.
`applyStandardWorkerMiddleware` mounts tracing before logging, so every line carries the trace.

### Error responses

`handleApiErrorWithTrace` returns the trace context with the error, and `ServiceBindingError` carries
the downstream's, so `chain` shows which worker failed:

```json
{
  "error": "Failed to load notes",
  "traceId": "550e8400-e29b-41d4-a716-446655440000",
  "source": "notes-worker",
  "chain": [
    { "worker": "api-gateway-worker", "error": null },
    { "worker": "notes-worker", "error": "D1 query timeout" }
  ]
}
```

No trace id in the logs means tracing is not mounted first; an empty `chain` means the worker does
not answer errors through `handleApiErrorWithTrace`.

### Reading logs

Locally, every worker logs to the `pnpm run dev` console. Deployed, Workers Logs are on
(`[observability] enabled = true`) and searchable in the Cloudflare dashboard, and a live tail uses
your `wrangler login`:

```bash
pnpm exec wrangler tail <worker-name> --format pretty
pnpm exec wrangler tail <worker-name> --status error     # or --method POST
```

Never paste a secret or a session cookie into chat, a commit, an issue or a pull request.

## Debug mode

A request carrying `X-Debug-Token: <DEBUG_AUTH_TOKEN>` skips the gateway-token and session checks,
locally against any worker's dev port. It arms only when the worker's `ENVIRONMENT` is exactly
`local` or `staging` and the token is set, and every use logs a warning. It sets the user context
`debug|admin-user`, which carries no permissions, and notes-worker refuses that identity on `/notes`,
so debug mode reaches health and the debug endpoints, not anyone's data.

```bash
curl -H "X-Debug-Token: $TOKEN" http://localhost:8797/debug/ping   # the gateway's base port
```

`/debug/ping` answers with the worker id and trace id; `/debug/echo` echoes the request with
sensitive headers redacted. The local token is in the worker's generated `.dev.vars`, which a person
reads; an agent asks for it rather than opening the file.
