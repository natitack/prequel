# Adding a product

One Better Auth backend (`api-gateway-worker`) serves several public origins, each fronted by its
own SPA worker. Everything that makes a product distinct (its domains, auth realm, sign-in policy,
cookie and passkey strategy, route allow-list, maintenance switch and brand) is declared once in the
product manifest, [`@workers/product-manifest`](../packages/product-manifest/README.md). Auth wiring,
gateway routing, dev ports, deploy order and CI are derived from it. Adding a product is a scaffold,
a short checklist, and one oracle that names whatever is still missing.

`notes` (`packages/product-manifest/src/products/notes.ts`, `workers/notes-app-worker`) is the
worked example. A backend worker the product calls is
[creating-new-workers.md](./creating-new-workers.md).

## 1. Run the scaffolder

```bash
pnpm run gen:product -- --id atlas --name "Atlas" --dry-run              # print the plan
pnpm run gen:product -- --id atlas --name "Atlas"                        # allowlist sign-in
pnpm run gen:product -- --id atlas --name "Atlas" --mode invite-only     # owners invite others
```

It writes the manifest entry, regenerates the products barrel, and writes the whole
`workers/<id>-app-worker/` tree, then prints only what is left for a person, each step with the
command or paste that does it and the check that verifies it. The tree passes `typecheck`,
`tsconfig:check`, `syncpack:check` and `knip` as written: its dependency ranges are read from the
repo's workspaces at scaffold time. Re-running is a no-op, and `--check` exits non-zero if anything
is missing or has drifted.

| Flag          |                                                                         |
| ------------- | ----------------------------------------------------------------------- |
| `--id`        | Required. A lowercase slug; it names the realm and the worker directory |
| `--name`      | Required. Shown to people                                               |
| `--mode`      | `allowlist` (default) or `invite-only`                                  |
| `--owner-var` | The owner allow-list's env var; defaults to `<ID>_OWNER_EMAILS`         |
| `--dry-run`   | Print the plan, write nothing                                           |

**Ports are allocated, not chosen.** The scaffolder reads every `wrangler.toml` and
`vite.config.ts` and strides past the highest port of each kind, then threads the three it picks
into `wrangler.toml`, the manifest's `domains.local` and `vite.config.ts`. The product opens at
`http://<id>.localhost:1900` through the dev front door.

`gen:product --check` is not a gate: `App.tsx` grows a real UI and `package.json` grows
dependencies, so a byte comparison would go red the day after every scaffold. The durable
invariants are `check:product-wiring`'s.

## 2. What is still yours

The scaffolder prints these with the values filled in. In outline:

1. `pnpm install` for the new workspace, then regenerate the derived files:
   `pnpm run gen:public-apps`, `pnpm run gen:topology`, `pnpm run gen:spa-headers` and
   `pnpm run gen:app-icons`. The last writes the `public/` icons and web manifest from the built
   manifest, so it runs after the others; skipping it fails `app-icons:check` on the next push.
2. Add the worker to the type-aware block of `eslint.config.js`, and its `e2e/**/*.mjs` to the
   `@workers/spa-e2e` block.
3. Bind the realm's auth database, `AUTH_DB_<REALM>`, in each block of
   `workers/api-gateway-worker/wrangler.toml`, by name only: wrangler provisions it on the first
   deploy. Then `pnpm run gen:topology` again, since the topology lists every realm database.
4. Add the owner variable to the gateway's `[secrets] required` and its `Env`.
5. Add the worker's suites to the CI job that runs them (`pnpm run ci-test-split:check`).

Then:

```bash
pnpm run check:product-wiring   # names anything still missing, grouped by product, with the fix
```

## Access

A product's `auth.signIn` decides who may sign in: `allowlist` (only the addresses in the owner
variable) or `invite-only` (those addresses are the bootstrap owners, who sign in and invite others
through `/invitations`). There is no open sign-up; the schema rejects it. The modes and their
options are in the [manifest README](../packages/product-manifest/README.md#access-modes).

Only the name of the owner variable is in the manifest; the addresses never are. Locally,
`pnpm run dev` generates the gateway's gitignored `.dev.vars` (`scripts/dev/dev-vars.mjs`), and the
owner signs in as `owner@example.com` with the magic link from the message file whose path the dev
console prints. Deployed, `pnpm run deploy` asks for the owner's address the first time (or takes
`--owner <email>`), sets every product's owner variable, and prints a single-use link for the
owner's first sign-in
([deployment-guide.md](./deployment-guide.md#first-sign-in)). Until the variable is set,
the product fails closed and nobody can sign in. `pnpm run secrets:check` holds the gateway's
secret names to `requiredSecretsForEnv`, which derives them from the manifest.

## Key manifest fields

The generated entry is correct for the flags you passed. These are the ones to revisit:

- **`brand`**: a lucide glyph name, an OKLCH seed (`hue`, `lightness`, `chroma`) and a `shortName`
  for the home screen. The scaffolded glyph is a placeholder: pick one, then
  `pnpm run gen:app-icons`. This is not the app's theme. An OS snapshots a home-screen icon once,
  so `brand` is a frozen fact about the product, while the accent in `src/lib/theme.ts` is a
  preference that starts at the same values. `shortName` stays within 12 characters, where Android
  truncates launcher labels.
- **`themeStorage`**: the key and shape `src/lib/theme.ts` persists the theme under.
  `public/theme-boot.js` is generated from it by `gen:app-icons`, and `test/theme-boot.test.ts`
  fails while the two disagree.
- **`auth.plugins`**: the sign-in methods (`passkey`, `magicLink`). The SPA's `<SignIn>` reads them
  from `/auth/config`.
- **`auth.cookieStrategy` and `auth.rpIdRule`**: a `workers.dev` host is on the Public Suffix List,
  so its cookie is `host-only` and its passkey rpID is the `full-host`.
- **`routeGroups`**: the gateway subtrees this product may reach, enforced at runtime.
  `requireRouteGroup()` resolves the product from the forwarded host and 404s every subtree it does
  not declare, so a forgotten group shows as a 404 in the browser. An invite-only product must
  include `invitations`; the schema rejects it otherwise.
- **`maintenanceFlagKey`**: its kill switch in `CONTROL_KV`
  ([deployment-guide.md](./deployment-guide.md#maintenance-kill-switch)).
- **`domains`**: the local ports and each deployed apex, built from `workersDevApex(<worker
name>)` so the account's `workers.dev` subdomain lives in one place,
  `packages/product-manifest/src/account.ts`, which `pnpm run deploy` writes.

A new gateway subtree is a different job from a new product: classify its first path segment in
`PATH_SEGMENT_GROUP` (or `UNGATED_SEGMENTS`) in
`workers/api-gateway-worker/src/middleware/route-group.ts`, because the gate denies anything it
cannot classify ([creating-new-workers.md](./creating-new-workers.md#7-reach-it-through-the-gateway)).

## Realms

Auth is database-per-realm. Each product declares an `auth.realm`, and products with distinct realms
are isolated: their own auth database and cookie namespace. `gen:product` gives every new product
its own realm. To share an existing product's identities instead, give the new product that
product's `realm`; same-realm products must declare a coherent auth policy, which a load-time
invariant enforces.

Every realm applies the same `workers/api-gateway-worker/migrations/`. `pnpm run db:migrate:local`
reads the realms from `config/product-topology.json`, so a new realm is migrated locally with no
script edit; `pnpm run deploy` applies them remotely ([d1-migrations.md](./d1-migrations.md)). A
realm with no binding answers `503 realm_unconfigured` for that product alone, and the gateway's
`/health` reports it, without taking down the other products.

KV is shared by concern, not by product: products isolate at the key level, such as the manifest's
per-product `maintenanceFlagKey` ([kv-namespace-setup.md](./kv-namespace-setup.md)).

## Push

The pre-push gate runs the diff-gated manifest oracles: `public-apps:check`, `topology:check`,
`check:product-wiring`, `auth-origins:check`, `spa-headers:check` and `app-icons:check`
([oracles.md](./oracles.md)). Origins are derived from the manifest at runtime, so there is no
trusted-origins list to update.
