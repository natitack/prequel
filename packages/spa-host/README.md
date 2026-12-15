# @workers/spa-host

The reusable Cloudflare Worker **SPA host**. Every frontend client does the same two jobs: proxy
`/api/*` to the api-gateway, and serve a React SPA from `ASSETS` with an index.html fallback. This
package is that skeleton, as one `createSpaHost(config)` call.

## Usage

```ts
// workers/notes-app-worker/worker/index.ts
import { createSpaHost, forwardedHostStrategy, type SpaHostEnv } from '@workers/spa-host';

export default createSpaHost<SpaHostEnv>({
  workerId: 'notes-app-worker',
  headerStrategy: forwardedHostStrategy(),
});
```

## Config

`createSpaHost<E>(config)` is parameterized on the axes that differ between clients:

- **`headerStrategy`** — mutates the outgoing proxy headers. Built-in:
  `stripAllProxyHeaders` (default) and `forwardedHostStrategy()` (stamps
  `X-Forwarded-Host/Proto` so the gateway picks this origin's Better Auth
  instance). Every strategy strips client-supplied trust headers first,
  `X-Tenant-*` included. The gateway refuses a request whose forwarded host
  names no product with 421 `unknown_product`, so a product's SPA must use
  `forwardedHostStrategy()`; the default stamps none.
- **`securityHeaders`** — the origin's CSP tuning (`scriptSrc`, `frameSrc`, `enforce`); omitted
  means a report-only CSP. `spaSecurityHeaders` and `spaCsp` build the same record that
  `scripts/gen/gen-spa-headers.mjs` writes to `_headers`, and `SPA_SCRIPT_SRC` and
  `SPA_ENFORCE_CSP` hold the per-product values.
- **`maintenance`** — optional KV-backed kill-switch (fail-open, `/api/health` exempt); reuses the
  shared `maintenanceGate`.
- **`cors`** — optional Hono CORS layer.
- **`loggingSkipPaths`** and **`loggingSkipPrefixes`** — exact paths and path prefixes no request
  log line is written for.

## Testing a host

`@workers/spa-host/testing` exports `describeSpaProxy`, the proxy suite every SPA
worker runs against itself in workerd: the forwarded-host stamp and its
sole-writer rule, tenant-header stripping, cookie pass-through, the `/api` strip,
302 pass-through and the index.html fallback for `deepLinks`. A worker's
`test/proxy.test.ts` is one call, which `gen:product` writes:

```ts
import { exports } from 'cloudflare:workers';
import { describeSpaProxy } from '@workers/spa-host/testing';

describeSpaProxy({
  product: 'notes',
  fetch: (url, init) => exports.default.fetch(url, init),
  port: 8811,
  cookie: '__Secure-notes.session_token',
  spaMarker: 'NOTES SPA',
});
```

It expects the gateway and `ASSETS` mocks the scaffolded `vitest.config.ts`
declares. It imports vitest, so no `worker/` entry may import it.

## Invariants and gotchas

- **Middleware order is load-bearing:**
  `tracing → security headers → secureHeaders → [maintenance] → [cors] → logging → /api → SPA fallback`.
  The SPA's security headers are registered before Hono's `secureHeaders()`, so they win.
- **A response that carries its own CSP keeps it; the SPA's policy is added beside it.** A proxied
  `/api` answer with a `Content-Security-Policy` reaches the browser with both, and a browser
  enforces every policy it is sent, so the answer's own can only narrow the SPA's. Every other
  security header is overwritten with the SPA's value.
- **It is built to `dist`**, as a workerd runtime dependency, so it must be built before
  `wrangler deploy`.
