# @workers/product-manifest

The declarative **single source of truth** for every product (frontend client)
in the repository. A `ProductManifest` describes a product's domains, auth
audience policy, tenancy model, enabled backend route-groups, maintenance
kill-switch key, and feature-flag defaults.

Dependency-light (zod only) and isomorphic — importable from the worker
runtime, Node codegen scripts, and the browser SPA.

One product is registered: `notes` (`src/products/notes.ts`), the example. It is
invite-only (`NOTES_OWNER_EMAILS` may sign in and invite), and is served on
workers.dev, so its cookie is host-only and its passkey rpID is the full host.

## Why

Without it, a product is an emergent property of scattered, hand-wired config:
maintenance-key literals, env-presence flag checks, and unconditional worker
bindings. This package makes it one typed record, so every subsystem is a pure
function of `(resolvedProduct, env)`.

## Key API

```ts
import {
  matchProduct, // (forwardedHost, env, { localSlot, localBase }) -> ProductManifest | null — the one seam
  deriveAuthConfig, // (product, env, secrets, { localSlot, localBase }) -> baseURL/rpID/cookieDomain/owners/email/…
  authDescriptor, // (product) -> client-safe { realm, productName, methods, signInMode, … }
  requiredSecretsForEnv, // (env, products?) -> the auth secrets the gateway must have set
  getProduct, // (id) -> ProductManifest
  localDomainSet, // (domainSet, slot) -> the set with its `.localhost` origins on a dev slot
  productDomainSet, // (product, env, localSlot, localBase) -> domains[env], on the slot or the base in local only
  publicDomainSet, // (domainSet, base) -> the set with the apex https://<label><base> and no other origin
  parseDevSlot, // (DEV_SLOT) -> number; throws on anything but digits
  parsePublicBase, // (STACK_PUBLIC_BASE) -> `--<stack>.<zone>` | null; throws on any other shape
  parsePublicHost, // (host, base) -> { slotZeroHost } | null — `<label><base>`, exactly
  publicOrigin, // (label, base) -> https://<label><base>
  withPublicBase, // (url, base) -> a slot-0 `.localhost` origin moved to the base
  localOrigin, // (label, slot) -> http://<label>[.s<n>].localhost:1900
  ROUTE_GROUP_WORKERS, // route group -> the backend workers the gateway calls for it
  workersDevApex, // (workerName) -> https://<workerName>.<WORKERS_DEV_SUBDOMAIN>.workers.dev
  PRODUCTS,
  PRODUCT_IDS,
} from '@workers/product-manifest';
```

`matchProduct` matches the forwarded host against every product's apex host for
the environment — an allow-list — and returns null for anything else; apex hosts
are unique per environment, so the answer never depends on registry order.
There is no default product and no fallback: a caller that gets null refuses
the request (the gateway answers 421). `deriveAuthConfig` collapses the origin-derived
auth config into a pure function of the product's `domains[env]` block plus
`cookieStrategy` / `rpIdRule` — including the resolved **per-product email
sender** (`auth.email` env-var names, falling back to the global `EMAIL_FROM`).
`authDescriptor` is the client-safe view the SPA's `<SignIn>` self-configures
from (served by the gateway's `GET /auth/config`). `src/local-host.ts` holds the
rest of the local naming: `localHostname`, `parseLocalHost`, `withLocalSlot`,
`viteLabel`, `LOCAL_FRONT_DOOR_PORT` and `LOCAL_DEV_SLOTS`, the dev slot count, which
`scripts/dev/__tests__/front-door.test.mjs` holds equal to `MAX_SLOTS` in
`scripts/lib/dev-ports.mjs`.

## Domains

`domains` has one block per environment (`local` / `staging` / `production`), and
its fields answer different questions, which are easy to confuse, so they are
spelled out here.

| Field                   | Answers                                 | Read by                                              |
| ----------------------- | --------------------------------------- | ---------------------------------------------------- |
| `apex`                  | what is the product's canonical origin? | `baseURL`, `rpID`, cookie `Domain`, `trustedOrigins` |
| `wildcard`              | which other hosts route here?           | wrangler routes                                      |
| `trustSubdomainOrigins` | may those hosts sign in?                | `deriveAuthConfig` → `trustedOrigins`                |
| `extraTrustedOrigins`   | which unrelated origins may sign in?    | `deriveAuthConfig` → `trustedOrigins`                |
| `zoneName`              | which Cloudflare zone owns the routes?  | wrangler routes, `ownedZones()`                      |

**`wildcard` is routing; `trustSubdomainOrigins` is auth.** A product that routes
a wildcard but trusts only its apex has better-auth answer its own subdomain SPA
with 403 `INVALID_ORIGIN`; a product whose users sign in on those
subdomains needs the two sets to be the same. Declaring `wildcard` therefore obliges you to
**state** `trustSubdomainOrigins`, `true` or `false`; leaving it out fails
`pnpm run auth-origins:check` (A1) rather than defaulting to either answer.

When it is `true`, the derived `trustedOrigins` gains
`` `${new URL(apex).protocol}//${wildcard}` `` — the **origin** form,
`https://*.example.com`. That is not cosmetic: better-auth's `matchesOriginPattern`
matches a pattern containing `://` against the request's origin and one without
it against the bare **host**, so `*.example.com` would trust `http://` as well.
A3 forbids the bare form anywhere in the list.

`extraTrustedOrigins` stays the way to trust a specific unrelated origin. In
`local` it is derived, not declared: it holds the product's Vite dev server,
`http://<id>-vite.localhost:1900`, whose `Origin` differs from the forwarded host
during `pnpm run dev`.

**`local` declares ports, not origins.** A product file is a `ProductManifestInput`
whose `domains.local` is `{ port, vitePort }`; the
registry derives the apex `http://<id>.localhost:1900` from the id, so a local
URL is never spelled by hand.

The full list handed to better-auth is `[apex, ...subdomainWildcard,
...extraTrustedOrigins]`, assigned straight through by the gateway
(`api-gateway-worker/src/auth.ts`). There is no union with an env base list and
no cross-product union: each product trusts only its own origins.

## Access modes

`auth.signIn` is a discriminated union of exactly two modes, and both restrict
sign-in — there is no open sign-up:

- `{ mode: 'allowlist', ownerEmailEnvVar }` — only the address(es) in the named
  env var may sign in. One address or a CSV of many — the manifest is identical;
  only the env value differs. (`owner-only` is a deprecated alias, normalized on
  parse.)
- `{ mode: 'invite-only', ownerEmailEnvVar: 'X_OWNER_EMAILS' }` — the named
  addresses are the **bootstrap owners**: they may always sign in, and they are
  the ones who issue invitations. The var is required, not optional: without a
  first account nobody can send the first invitation. Optional `inviteTtlHours` bounds how long an unredeemed
  invitation stays acceptable (default 168 = 7 days).

## Per-product email

Add `auth.email` to send auth mail (magic link / OTP) from a product's own
sending domain — env-var _names_ only, so addresses stay out of source:

```ts
auth: {
  // …
  email: { fromEnvVar: 'MYAPP_EMAIL_FROM', replyToEnvVar: 'MYAPP_EMAIL_REPLY_TO' },
}
```

There is deliberately no per-product API key. Delivery goes through the
account-level Cloudflare `send_email` binding, so a product's sending _domain_
is whatever its From address says — it just has to be onboarded on the account.

## Required-secrets doctor

`requiredSecretsForEnv(env, products = PRODUCTS)` derives the secrets the gateway
must have — base secrets plus each product's owner var and email From var, each
listed once. Consumed by
`scripts/oracles/check-secrets.mjs` (`pnpm secrets:check` local / `--remote` deploy gate,
names only). Every product names an owner var, so adding one automatically makes
its owner secret required, and it can't be silently forgotten.

## Adding a product

**Do not hand-edit anything, including the barrel.** Run:

```bash
pnpm run gen:product          # scaffolds the product; ports are allocated, not chosen
pnpm run gen:product --provision   # ...and wires the realm's auth store
```

That writes `src/products/<id>.ts` plus the product's other files across the
repo, and regenerates `src/products/index.ts` — which is **generated** by
`renderProductsBarrel` (`src/scaffold/manifest.ts`), and exports `ALL_PRODUCTS`. `src/registry.ts` just imports it. Registering a product by hand
in `registry.ts` fights a wiring check: `check:product-wiring --only C1`
fails on barrel drift, and `pnpm run gen:product --sync-barrel` is the fix.

See [docs/adding-a-product.md](../../docs/adding-a-product.md) for the full walk-through.

## `publicSurfaces()`

`publicSurfaces()` is every product as the deployable surface shared tooling
reads — the public-apps list, topology, SPA headers, icons — as
`{ id, name, worker, brand, apex: Record<EnvName, string>, zoneName, healthPath, maintenanceKey }`,
in registry order. `healthPath` is `/api/health?includeExternal=true` (`APP_HEALTH_PATH`).
`assertDistinctSurfaces` runs at load and refuses any products sharing an id, a
frontend worker or a host in any environment. `ownedZones()` is every deployed
surface's zone and the account's workers.dev subdomain, which a fetch of an
address someone typed refuses. Wrangler worker names are not in it: they live
in each `wrangler.toml`, and `config/product-topology.json` is the join that
carries them.

`src/account.ts` holds `WORKERS_DEV_SUBDOMAIN`, the account's workers.dev
subdomain (a placeholder until the first deploy writes the real one), and
`workersDevApex(name)`, which every workers.dev apex is built from, the
scaffolder's included.

## Realms — the identity-isolation boundary

A **realm** is the unit of auth isolation: one auth D1 database plus one cookie
namespace plus one sign-in policy. Products in different realms cannot see each
other's sessions; products that _want_ shared auth declare the **same** realm,
which is the only supported path to it.

| Export                   | Returns                                                   |
| ------------------------ | --------------------------------------------------------- |
| `realmsInUse()`          | Every realm any product declares                          |
| `productsByRealm()`      | Realm → products, i.e. who shares auth with whom          |
| `authDbBindingName()`    | Realm → `AUTH_DB_<REALM>`                                 |
| `authCookiePrefix()`     | Product → its realm                                       |
| `assertCoherentRealms()` | Throws if products sharing a realm disagree on its policy |

Both names derive from the realm, so two realms never share a D1 binding or a cookie
namespace.

A realm with no provisioned binding fails `check:product-wiring --only C2`; what the gateway
does with one at runtime is in its
[README](../../workers/api-gateway-worker/README.md#auth-realm-databases).

## The `./scaffold` subpath

`@workers/product-manifest/scaffold` exports the scaffolder's internals —
`allocatePorts`, `PORT_RANGES`, `RESERVED_PORTS`, `deriveProductSpec`,
`renderProductManifest`, `renderProductsBarrel`, `scaffoldPlan`, `renderProduct`,
`renderSpaWorker`, `d1Block`, the toml-surgery helpers, `collectDependencyRanges` /
`alignRanges` (the scaffold's ranges, from the repo's), `residualSteps` (the printed
checklist), and `renderDeployStep` / `renderAuthMigrationStep` (the workflow YAML
the checklist prints).

It is **deliberately not re-exported from the package's main entry**, and must
stay that way: the main entry is bundled into every worker, and there is a
bundle-size oracle. Only `scripts/gen/gen-product.mjs` should import this subpath.

## The `./icons` subpath

`@workers/product-manifest/icons` holds the pure renderers behind each product's
favicon, home-screen icon set, web manifest and first-paint theme script:
`ICON_ASSETS` (the file set as data), `renderIconSvg`, `renderWebmanifest`,
`renderIconHeadBlock` / `injectIconHeadBlock`, `readPngHeader`, `encodeIco`,
`renderThemeBoot`, and `rasterIsCurrent` (when a write may keep a raster rather
than re-render it).

Everything here is isomorphic — no lucide import, no `node:*`, no DOM — which is
what lets `scripts/gen/gen-app-icons.mjs`, this package's vitest suite and
`scripts/gen/gen-spa-headers.mjs` all read the same list. The rule that keeps it that
way: `renderIconSvg` takes glyph **geometry**, never a glyph **name**. Resolving
a name needs a module loader, so that lives in
`scripts/lib/lucide-geometry.mjs`, and rasterization (`sharp`) lives in the
generator.

Like `./scaffold`, it is **not** re-exported from the main entry — the main entry
is bundled into every worker and there is a bundle-size oracle.

The `brand` block on each product is its input. Note what `brand` is _not_: an
OS snapshots a home-screen icon at "Add to Home Screen" time and never re-fetches
it, so an icon cannot track a live theme. `brand` is frozen product identity; the
accent in each app's default `ThemeState` is a user preference that merely starts
at the same numbers.

`themeStorage` is the input to `renderThemeBoot`, which `gen-app-icons.mjs`
writes to each app's `public/theme-boot.js` and `--check` byte-compares:
`storageKey` and `persist` (`'mode-only'` for a bare mode string, `'json'` for a
blob whose `.mode` is read), plus an optional `legacyModeKey` read when the blob
is absent. It must describe what the app's theme adapter writes, and
nothing here can see the adapter, so each app's `test/theme-boot.test.ts` runs
the generated script against what the adapter saves.

`edgeToEdge: true` gives the app's head a `black-translucent` iOS
status bar. A home-screen app then draws under the clock and the home
indicator, so those edges follow its light/dark mode instead of the web
manifest's fixed `theme_color`/`background_color`. `--check` refuses it unless
the hand-written viewport carries `viewport-fit=cover`, and every surface at the
app's top edge must pad by `env(safe-area-inset-top)`. Its web manifest also
leaves out `theme_color` and `background_color`. Android browsers paint an
installed app's system bars themselves, from the manifest rather than the page,
so a fixed colour can paint a light bar under a dark app. With neither colour
set, the bars follow the device's own mode.

## Consumers

- **product resolution** — the gateway's `productContext()` reads
  `matchProduct` once per request, and refuses a request it names no product
  for with 421 `unknown_product`.
- **auth** (`resolveAuthInstance(env, product)`) reads `deriveAuthConfig`,
  `auth.plugins`, `authDbBindingName`, `authCookiePrefix` and the audience
  policy; `GET /auth/config` reads `authDescriptor`.
- **maintenance** reads `product.maintenanceFlagKey`
  ([docs/maintenance-mode.md](docs/maintenance-mode.md): the kill-switch and how to flip it).
- **a published API** — `product.publishedApi` (a prefix, `publicCors`,
  `maintenanceExempt`, `rateLimit`) is read by
  `workers/api-gateway-worker/src/middleware/published-api.ts`, which gives that
  prefix alone public CORS, a maintenance exemption and a per-token limit.
- **feature flags** overlay `product.featureFlags`.
- **route-group gating** — `requireRouteGroup()` in
  `workers/api-gateway-worker/src/middleware/route-group.ts` reads
  `product.routeGroups`, mounted once globally. A subtree a product does not
  declare 404s for that product, and a first path segment the gate cannot
  classify is denied outright.
- **provisioning + codegen** — the generators (`gen-product.mjs`,
  `gen-product-topology.mjs`, `gen-public-apps.js`) and the wiring and secrets
  oracles, among others. List them with `git grep -l product-manifest -- scripts/`.
- **ops** (`src/ops.ts`) — `MAINTENANCE_ACTIONS`, `isMaintenanceAction`,
  `isEnvName`, `maintenanceCommand`; this is where `pnpm maintenance` gets its
  per-product KV key.
- **lite dev stacks** — `gen-product-topology.mjs` joins `routeGroups` with
  `ROUTE_GROUP_WORKERS` and the local `[[services]]` graph into
  `spaWorkers[].localStack`, what `pnpm run dev --mode lite --product <id>`
  starts.

## Invariants and gotchas

- **No product may sign up openly.** `SignInPolicySchema` accepts only
  `allowlist` and `invite-only`, both of which name an owner var, and the
  gateway installs the sign-in guard on every realm. Every product is a private
  app, so a mode that admitted strangers would make one manifest edit enough to publish a private app's
  realm. `gen:product` defaults to `allowlist`, with an owner var named
  `<ID>_OWNER_EMAILS`; an unset var fails closed, so nobody signs in until it is
  provisioned.
- **Product resolution and auth read `PRODUCTS` alone.** `matchProduct`,
  `deriveAuthConfig` and every realm helper iterate the registry;
  `publicSurfaces()` is read by surface-wide tooling only. Apex hosts are
  unique per environment (`assertDistinctApexHosts`, at load), so a forwarded
  host names one product or none.
- **`domains.local` names slot-0 origins.** On a dev slot above 0 the same
  stack answers at `<id>.s<n>.localhost:1900`, and `scripts/dev/dev-worker.mjs`
  passes every worker its slot as a `DEV_SLOT` var. Read a local origin through
  `localDomainSet(domains.local, parseDevSlot(raw))`, never from a second list
  of hosts: a list matched to products by position re-aims every entry after
  the first product removed. `parseDevSlot` throws on anything but digits,
  because reading garbage as 0 aims at slot 0's stack, which belongs to another
  worktree.
- **`matchProduct` and `deriveAuthConfig` take the slot (`localSlot`), and apply
  it in `local` only.** A slot's hosts, baseURL, passkey rpID (the full host)
  and trusted origins all move together, so any slot can run every product, and
  `matchProduct` refuses a local host on any slot but the one it is given.
  Staging and production ignore it, so a stray `DEV_SLOT` there moves nothing.
- **A preview stack's public base (`localBase`) is a trust root.** With
  `parsePublicBase(STACK_PUBLIC_BASE)` given, `matchProduct` also accepts
  `<id><base>` — that exact base, no port, no extra label — and
  `deriveAuthConfig` moves the apex to `https://<id><base>`, trusts that origin
  alone, and forces a full-host rpID and a host-only cookie whatever the product
  declares, because the host is a sibling of the private apps on its zone.
  `parsePublicBase` throws on anything but `--<stack>.<zone>`; never make it
  lenient. A base with a slot above 0 throws, and staging and production ignore
  it. `scripts/lib/public-base.mjs` is a copy of the rule for code that cannot
  import this package, and `scripts/lib/__tests__/public-base.test.mjs` holds
  the two to one table. The variable is `STACK_PUBLIC_BASE`, read by `scripts/dev/dev-worker.mjs`
  and the local front door (`scripts/dev/front-door.mjs`).
- **There is no default product.** A host that names no product matches
  nothing, and every caller must refuse it rather than pick a product: picking
  one would hand that product's realm, route groups and maintenance key to a
  host it does not own.
- **A scaffold is held to the gates the push that adds it runs.**
  `test/scaffold-gates.test.ts` holds the rules this package can check alone,
  and `residualSteps` must name every `check:product-wiring` check a fresh
  scaffold fails. What reads other workspaces — compiling a rendered tree with
  its own `typecheck` against a live SPA worker's installed dependencies, the
  pins to every live SPA, `syncpack:check`'s and `knip`'s rules against the repo —
  is `scripts/gen/__tests__/gen-product-scaffold.test.mjs`. **This package's
  suite must read nothing outside it**, so it passes wherever the package is tested alone.
  The template's dependency ranges are only a fallback: `gen:product` takes the
  highest range the repo declares for each package.
- **`ROUTE_GROUP_WORKERS` names only workers the gateway binds.** Each worker it
  lists for a group must be a local `[[services]]` target of api-gateway-worker,
  or `gen:topology` throws; a group with no backend lists none.
