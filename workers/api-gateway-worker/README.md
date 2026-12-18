# API Gateway Worker

The one API in front of every product. Each SPA's proxy forwards `/api/*` here with the product's
host in `X-Forwarded-Host`; the gateway resolves the product from the manifest, authenticates the
session in that product's own realm, enforces its route groups and maintenance flag, and forwards
product traffic to the backend workers over service bindings. It fronts one product, `notes`.

## Port

- **Development**: 8797
- **Inspector**: 9238

## Endpoints

### Public endpoints

| Endpoint                     | Method | Description                                         |
| ---------------------------- | ------ | --------------------------------------------------- |
| `/`                          | GET    | Service info and available endpoints                |
| `/config`                    | GET    | Client-safe feature flags                           |
| `/auth/*`                    | \*     | Better Auth (passkey, magic link) and `/auth/me`    |
| `/auth/config`               | GET    | The product's client-safe auth descriptor           |
| `/health`                    | GET    | Aggregate health of the gateway and its downstreams |
| `/client-errors`             | POST   | A SPA reporting its own render crash                |
| `/debug/ping`, `/debug/echo` | GET    | Debug helpers (debug mode only)                     |

### Session-gated subtrees

Mounted in `src/index.ts`; each is subject to **deny-by-default route-group gating** (below), so
what answers depends on the calling product as well as the session.

| Subtree        | Route group   | Description                                               |
| -------------- | ------------- | --------------------------------------------------------- |
| `/preferences` | `preferences` | The user's preferences, in `PREFERENCES_KV`               |
| `/notes/*`     | `notes`       | Passthrough to notes-worker, as the signed-in user        |
| `/invitations` | `invitations` | Sign-in invitations, owner-only, for invite-only products |

### Route groups (deny-by-default)

A subtree is reachable only if the resolved product declares its route group in the manifest. A
subtree mounted without a classification is denied for **every** product:
`test/middleware/route-group.test.ts` diffs the classification map against Hono's own route table
so neither can drift.

## Service bindings

| Binding        | Worker       | Purpose                                 |
| -------------- | ------------ | --------------------------------------- |
| `NOTES_WORKER` | notes-worker | `/notes/*`, and the `/health` aggregate |

## KV namespaces

Provisioned by name on first deploy, so `wrangler.toml` carries no ids:

- `PREFERENCES_KV`: user preferences (`prefs:*`)
- `CONTROL_KV`: control plane, `maintenance:*` and `flag:*`, written by `pnpm run maintenance`

## Durable Objects

`RATE_LIMITER` binds `RateLimitCounter` (`src/rate-limit-counter.ts`): one object per limiter and
caller, counting auth mutations, client errors and published APIs, and emptied when its window ends.

## Auth realm databases

Auth is **database-per-realm**, so a session in one realm cannot be read in another:

| Binding         | Realm   |
| --------------- | ------- |
| `AUTH_DB_NOTES` | `notes` |

A product declaring a realm with no binding is caught by `check:product-wiring -- --only C2` and,
at runtime, degrades to a 503 for that product's auth rather than a 500 for every route.

Every realm applies the single `migrations/` folder: locally through `scripts/db/migrate-local.mjs`,
which skips a realm whose migrations have not changed, and on deploy through
`scripts/deploy/deploy.mjs` ([d1-migrations.md](../../docs/d1-migrations.md)).

## Development

```bash
pnpm --filter api-gateway-worker run test            # tests
pnpm --filter api-gateway-worker run test:coverage   # with coverage thresholds
pnpm --filter api-gateway-worker run typecheck
pnpm --filter api-gateway-worker run dev             # dev server
```

## Environment variables

**`envValidator` (`src/env-schema.ts`) refuses every request, `/health` included, without these**,
so a forgotten secret reads as `Service misconfigured` rather than as a broken route:

| Variable             | Description                                     |
| -------------------- | ----------------------------------------------- |
| `GATEWAY_SECRET`     | Gateway token for service bindings              |
| `ENVIRONMENT`        | `local` / `staging` / `production`              |
| `BETTER_AUTH_SECRET` | Better Auth session secret; optional in `local` |

Optional:

| Variable or binding   | Description                                                            |
| --------------------- | ---------------------------------------------------------------------- |
| `NOTES_OWNER_EMAILS`  | Notes owners, comma-separated; unset, sign-in fails closed             |
| `EMAIL`, `EMAIL_FROM` | The `send_email` binding and sender; without them email sign-in is off |
| `DEBUG_AUTH_TOKEN`    | Debug mode token (staging and local)                                   |
| `E2E_TEST_SECRET`     | Arms `/auth/test-login` (staging and local)                            |
| `ALLOWED_ORIGINS`     | Extra CORS origins, comma-separated, matched exactly                   |
| `WORKER_ID`           | Worker identifier reported by `/health`                                |

Each product's manifest names its owner list (`auth.signIn.ownerEmailEnvVar`). Email is opt-in when
deployed and simulated locally: [docs/email.md](docs/email.md).

---

## Invariants and gotchas

> The rules that matter to whoever changes this next. Break one and something usually fails
> quietly rather than loudly.

### Secrets

- **Every env secret it reads is in `[secrets] required`**
  ([rule](../README.md#secrets-secrets-required)).
- **`X-Gateway-Secret` is redacted in Workers Logs**: the rule is
  [SECURITY.md](../../SECURITY.md#x-gateway-secret-in-workers-logs)'s.

### A host that names no product gets 421: there is no default product

`productContext()` refuses a request whose `X-Forwarded-Host` matches no product's apex with
**421** `{ "error": "unknown_product" }`, logged as `unknown-product`. Nothing falls back to a
default, so a misrouted host fails closed instead of landing in another product's realm, route
groups or maintenance key. Two consequences:

- **`/health` is the one exemption.** Deploy waits and probes call it with no product in mind, so
  it answers whatever host it carries, and carries a product only when its host names one. A layer
  that reads `c.var.product` on `/health` reads `undefined`.
- **A request with no header is refused too.** Tests and tools that call the gateway directly must
  stamp a product's host, as its SPA proxy would: `test/helpers.ts` has `productHost`,
  `fetchAs(productId)` and `productFetch`.

In `local`, `DEV_SLOT` (passed by `scripts/dev/dev-worker.mjs`) moves every product's local apex and
trusted origins to that slot's hosts (`<id>.s<n>.localhost:1910`), and a host on any other slot is
refused with 421. It is read with `parseDevSlot`, so a value that is not a number is a 500, not a
silent 0; staging and production never read it.

In `local`, `STACK_PUBLIC_BASE` (`--<stack>.<zone>`, a preview stack's public base) makes
`<id><base>` name a product beside `<id>.localhost:1910`, and binds that product's auth to
`https://<id><base>`: the only trusted origin, the rpID (the full host) and `__Host-` prefixed
`Secure` cookies (`localBaseOf`, `cookieNaming`). Every other public host is refused with 421. A
value that is not a base, or a base with `DEV_SLOT` above 0, is a 500; staging and production never
read it.

### `/notes/*` forwards the user, never the browser's headers

`src/routes/notes.ts` sits behind `requireAuth()`, so a request without a session is a 401 before
anything is forwarded. It builds a fresh request to `https://notes-worker/notes…` carrying only the
method, path, query and body (as JSON), signed with the gateway token and the session's user
context; the browser's cookie and headers never reach notes-worker. It aborts after 10 s, and the
answer keeps notes-worker's status and body but only `Content-Type` and `Cache-Control`
(`forward()`, `src/forward.ts`). notes-worker trusts the user context because only a gateway-signed
request carries one, so a header added on that path is a decision about what notes-worker believes.

### Test-login and debug mode are armed by an allow-list, not by "not production"

`isTestLoginEnabled` (`src/routes/auth.ts`) mounts `/auth/test-login` only when `ENVIRONMENT` is
exactly `staging` or `local` and `E2E_TEST_SECRET` is set; `debugAuth` from `@workers/shared` arms
`X-Debug-Token` on the same allow-list (`isTestSwitchEnvironment`). Anything else (`production`,
unset, `prod`, `Production`) leaves both off, matching product resolution, which reads an
unrecognised `ENVIRONMENT` as production. The auth rate limiter exempts `/test-login` through the
same `isTestLoginEnabled`, so the exemption cannot outlive the route.

### Every rate limiter needs its own name, and fails open

`createRateLimiter` counts under `<name>:<key>`, and most limiters key by IP, so two sharing a name
share one budget: crash reports would use up a visitor's sign-in attempts. When the counter cannot
be reached the request is allowed and `rate_limit_unavailable` is logged.

### Every realm gets the sign-in guard: no product signs up openly

`buildAuthOptions` installs the `hooks.before` sign-in guard on every instance: any auth request
carrying an `email` must be for an owner (or, invite-only, an invitee). The manifest schema accepts
only `allowlist` and `invite-only`, so there is no policy that skips it. An unset owner var resolves
to `[]`, and the guard then refuses everyone: it fails closed, never open. An invite-only realm
answers a magic-link send for a stranger exactly as it answers an owner, and sends nothing, so the
response never reveals who is a member (`SILENT_DROP_PATHS`). The email leaves through `waitUntil`,
and with no email configured every address gets the same 503.

A passkey assertion and a magic-link verify carry no `email`, so that guard passes them. The
`databaseHooks.session.create.before` hook is what stops a revoked invitee there. `session-mint.ts`
writes its rows directly and skips the hook: only the owner bootstrap and test-login may use it.

### Better Auth's origin check is CSRF-gated on the `Cookie` header

`validateOrigin` returns **early** unless the request carries a `Cookie` header, so a cookieless
`curl` at a misconfigured deployment gets a 200 while every real browser gets 403. The magic-link
and email-OTP sends are the one exception: `formCsrfMiddleware` also checks a cookieless request
that carries an `Origin`, `Referer` or `Sec-Fetch-*` header. `test/multi-origin-auth.test.ts` pins
both halves. **Any probe of an auth endpoint must send a `Cookie:` header**
(`-H 'Cookie: probe=1'`), or it is testing a code path no user takes. The 403 fires before any
handler, so it is safe to run against a live environment.

### Better Auth's async storage is seeded at isolate startup

`src/better-auth-storage.ts` fills `@better-auth/core`'s AsyncLocalStorage slots from a static
`node:async_hooks` import, and `auth.ts` calls it at module scope. Core otherwise creates them
lazily by awaiting a dynamic import, a promise that belongs to the first request that awaits it
([why that breaks the isolate](../README.md#a-promise-belongs-to-the-request-that-created-it);
[better-auth#10315](https://github.com/better-auth/better-auth/issues/10315)), which is why
`.syncpackrc.json` pins better-auth exactly. Never move the call into a request path; when an
upgrade renames or adds a slot, `test/better-auth-storage.test.ts` fails, so update the key list.

The import's types come from `src/node-async-hooks.d.ts`, which declares only what that file
constructs: the build config's `types` name no Node package, so a second `node:` import needs its
own declaration there.

By the same rule, `getAuth` caches an instance only once its `$context` and its first schema check
have settled; until then each request builds its own, and `test/auth-instance-cache.test.ts` pins
it.

### A product's trusted origins are its routed origins, not just its apex

`trustedOrigins` comes from `deriveAuthConfig`, and for a product whose domain declares a
`wildcard` with `trustSubdomainOrigins: true` it includes that wildcard in origin form
(`https://*.<zone>`), because that product serves its own SPA on those hosts.
`pnpm run auth-origins:check` is the gate; `packages/product-manifest/README.md`'s Domains section
is the reference. Do not fix a rejected origin by adding a literal host to `extraTrustedOrigins`:
wildcard hosts are unbounded, so an enumeration is always one host behind.

### `POST /client-errors` is unauthenticated on purpose

The errors most worth capturing include ones that fire before a session exists, and every product's
SPA posts here on its own origin, so it is ungated, like `/health`. It is bounded by a per-IP
limiter (30 a minute), a `.strict()` length-capped schema and email redaction, and logs the report
as a `client_error` warning. It answers 204 to every well-formed body: a client learns nothing about
what was kept, and a failure here must not become a second error on a page that is already broken.

### This worker's `dev` script must not migrate realms one process at a time

Local migrations run once, before the stack starts, through `scripts/db/migrate-local.mjs`, which
spawns nothing when no migration file has changed. A migrate step in this worker's `dev` would cost
one `wrangler d1 migrations apply` per realm, sequentially, before the gateway binds its port, and
the stack's health gate would absorb the wait, so the symptom reads as "the gateway is broken".

## Multi-origin auth (manifest-driven, keyed by product)

Better Auth is served for every product's origin, one instance per product, built from the
**product manifest** (`@workers/product-manifest`): `resolveAuthInstance(env, product)` builds every
instance the same way from `deriveAuthConfig`, `auth.plugins`, the realm's database and the sign-in
policy. Nothing branches on which product it is. `test/resolve-auth-instance.test.ts` pins the
resolved instance for every product in every environment.

**Realms are physically isolated, not just namespaced.** Each realm resolves to its own D1 database
_and_ its own cookie prefix: `authDbBindingName` and `authCookiePrefix` derive both from the realm
(`AUTH_DB_<REALM>` and the realm name), and `test/auth-realm-isolation.test.ts` proves both layers.
Products that intentionally share sign-in do so by declaring the same realm, which is the only path
to shared auth.

**Cookie names come from `cookieNaming` (`src/auth.ts`), and only from it.** The bare realm locally,
`__Secure-<realm>` in staging, `__Host-<realm>` in production for a host-only realm. Better Auth has
no `__Host-` option, so production carries the prefix in `cookiePrefix` with
`useSecureCookies: false` and takes `Secure` from `defaultCookieAttributes`; turning
`useSecureCookies` on there yields `__Secure-__Host-…`, which no browser sends back as a `__Host-`
cookie. The test-login setter reads the same rule, so the two cannot name a session differently.
Changing a name signs every user of that realm out once. `GET /auth/config` returns the client-safe
`authDescriptor` the SPA's sign-in screen configures itself from. See
[docs/adding-a-product.md](../../docs/adding-a-product.md).

## Product resolution: one decision per request

`productContext()` (`src/middleware/product.ts`) resolves the request's product once, right after
`secureHeaders`, by matching `X-Forwarded-Host` exactly against the manifest's apex hosts. Only the
SPA hosts write that header, after stripping any client value. Every product-scoped layer reads
`c.var.product`: the maintenance key, the route-group gate, the owner gate, the auth realm and
`GET /auth/config`. Never re-derive a product from the header elsewhere: two resolvers are how two
layers come to disagree about which product a request is. The `/auth/*` sub-app is its own Hono
app, so it mounts the same middleware.

## Route-group gating (manifest-driven)

`requireRouteGroup()` (`src/middleware/route-group.ts`) is mounted once, globally, between CORS and
CSRF. It maps the first path segment to a `ROUTE_GROUPS` value and 404s any subtree the request's
product does not declare in `product.routeGroups`.

**Adding a subtree means classifying it.** A first path segment in neither `PATH_SEGMENT_GROUP` nor
`UNGATED_SEGMENTS` is denied, so a subtree somebody forgot to gate is dead rather than silently
reachable from every product. `test/middleware/route-group.test.ts` diffs the map against Hono's
`app.routes` table and against `ROUTE_GROUPS`, so forgetting is a red unit test. Denial is
`c.notFound()` in both cases, so a gated path and a never-mounted path answer identically.

## Common patterns

```typescript
// This worker's own wrapper, not ./middleware/user-auth.ts's requireUserAuth(getSession):
// it resolves the request's realm first, since auth is database-per-realm.
import { requireAuth } from './middleware.js';

app.get('/protected', requireAuth(), handler);
```

A passthrough to a backend uses `forward()` (`src/forward.ts`): it signs the request, applies a
deadline or streams, and copies back only the response headers it is given.

## Testing

`vitest.config.ts` binds one fake downstream, `NOTES_WORKER` (`test/fakes/notes-worker.ts`), which
answers `/health` and echoes what the gateway forwarded, and a migrated `AUTH_DB_NOTES`.
`test/contract-mock-validation.test.ts` holds the fake's `/health` to the shared schema.
`test/fixtures.ts` builds synthetic products for properties a one-product registry cannot show on
its own, such as a product that lacks a route group. Coverage thresholds live in `vitest.config.ts`,
and `config/coverage-floors.json` records them.

## Related workers

- [notes-worker](../notes-worker/README.md)
