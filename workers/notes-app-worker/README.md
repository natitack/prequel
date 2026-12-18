# notes-app-worker

The Notes SPA: a React app for signing in and keeping notes, served by a thin
[`@workers/spa-host`](../../packages/spa-host/README.md) worker that proxies `/api/*` to
api-gateway-worker. Every backend capability is the gateway's; this worker holds no data and decides
no access.

## Quick reference

- **Worker**: `notes-app` (staging: `notes-app-staging`)
- **Local**: <http://notes.localhost:1910> through the front door; worker 8811 · inspector 9256 ·
  Vite 5179 (slot 0)
- **Deployed**: `https://notes-app.<subdomain>.workers.dev`
  ([deployment-guide.md](../../docs/deployment-guide.md))
- **Auth realm**: `notes`, with its own D1 (`AUTH_DB_NOTES`) and cookie prefix
- **Manifest entry**: `packages/product-manifest/src/products/notes.ts`

## What the app does

| State      | Screen                                                                           |
| ---------- | -------------------------------------------------------------------------------- |
| Loading    | A spinner until the session resolves, so the sign-in form never flashes          |
| Signed out | `LoginForm`: magic link or passkey, from `@workers/client-runtime/auth-ui`       |
| Signed in  | `NotesPage` (list, add, edit, delete) and `PasskeyManager` (register and remove) |

Notes are server state in React Query (`src/lib/notes-api.ts`); each mutation refetches the list, so
the order is always the server's. Requests and responses are validated against
`@workers/shared/notes`.

**Sign-in is invite-only.** `NOTES_OWNER_EMAILS` names the owners, who may invite others through the
gateway's `invitations` route group. Every other address gets the same answer as a real one, so the
form reveals nothing. Locally the owner is `owner@example.com` and the magic link is in the message
file whose path the dev console prints.

## Development

```bash
pnpm --filter notes-app-worker run dev           # worker + Vite together
pnpm --filter notes-app-worker run test          # the proxy suite, then the React suite
pnpm --filter notes-app-worker run test:react    # the React suite alone (happy-dom)
pnpm --filter notes-app-worker run test:e2e:stack # the unmocked journey; the stack must be up
pnpm --filter notes-app-worker run screenshots   # route-mocked screenshots; Vite must be running
```

Open the app through the front door, not on port 8811 or 5179: the gateway resolves the product from
the forwarded host, and a call from a bare port answers `421 unknown_product`
([workers/README.md](../README.md#a-product-is-its-hostname)).

## Invariants and gotchas

### The proxy is what names the product

`worker/index.ts` is `createSpaHost()` with `forwardedHostStrategy()`, which stamps this worker's
public host as `X-Forwarded-Host` on every `/api` call. That header selects the `notes` Better Auth
instance and the product's `routeGroups` allow-list at the gateway, so a request that bypasses the
proxy names no product and is refused.

### Adding a capability starts in the manifest

1. Add the backend route group to `routeGroups` in the manifest entry. A group it omits answers 404
   for this origin, whatever the gateway mounts.
2. Add the UI under `src/`, with its schemas in `@workers/shared`.
3. Run `pnpm run check:product-wiring`.

### Security headers come from two places

The worker sets them on proxied and fallback responses; `public/_headers` sets them on assets the
platform serves before the worker runs. Both come from `@workers/spa-host`'s constants, and
`pnpm run spa-headers:check` fails when `_headers` is stale. Regenerate with
`pnpm run gen:spa-headers`; never edit it by hand.

### Coverage floors are a starting point

`vitest.config.react.ts` holds the React suite's floors; raise them as the app grows, never lower
them to land a change.

### Two Playwright suites

`test:e2e` mocks every route over the built app. `test:e2e:stack` mocks nothing and needs
`pnpm run dev` up; on dev slot N, set `NOTES_STACK_URL=http://notes.sN.localhost:1910`. It reads the
sign-in link from the email file the gateway's log names, and deletes only the note it made
([testing-conventions.md](../../docs/testing-conventions.md#e2e-tests-playwright)).
