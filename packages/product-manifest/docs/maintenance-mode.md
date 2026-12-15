# Maintenance mode (production kill-switch)

A live-flippable switch that takes a **public app** down for maintenance — every API action (auth,
data reads and writes) returns `503` — while health checks keep passing, so the deploy pipeline
stays green. The static SPA shell still loads from the asset layer (Workers+Assets serves matching
static files _before_ the worker), so the app frame appears and every API call fails.

There is **one independent flag per product**: the key is the product's `maintenanceFlagKey` in this
package, and both the runtime gate and the operator command read it from here, so a new product gets
its own kill-switch with no code change.

| Product | KV key                      |
| ------- | --------------------------- |
| Notes   | `maintenance:notes:enabled` |

## How it works

Each flag is a key in **`CONTROL_KV`** (the operational control plane: `maintenance:*` and
`flag:*`; ids in [`config/kv-namespaces.json`](../../../config/kv-namespaces.json)), read by
`@workers/shared`'s `maintenanceGate()` mounted early in **api-gateway-worker**, which every public
app's API traffic reaches. The SPA hosts have no gate of their own.

- **The flag is chosen per request.** The key is the `maintenanceFlagKey` of the request's product,
  which `productContext()` resolves once from `X-Forwarded-Host` (route-group gating and the owner
  gate read the same product). Traffic naming no product reads no key: the gateway refuses it with
  421 `unknown_product` before the maintenance gate.
- **A published API can stay up.** A product's `publishedApi` with `maintenanceExempt: true`
  (a prefix such as `/<product>/v1`) is passed to the gate as an allowed prefix, so third-party clients keep
  working while the product's own UI is down.
- **The gate's own behaviour** — `503 { "error": "maintenance" }` with `X-Maintenance: true`,
  `/health` allow-listed so the deploy health-wait is never gated, fail-open on a KV error, cached
  in-isolate for about 10 s — is
  [`maintenanceGate`'s](../../shared/README.md#maintenance-mode) in `@workers/shared`.
- **No deploy in either direction.** The gate ships default-off, and the state lives in KV, so a
  flip neither needs nor triggers a deploy, and a deploy while a surface is in maintenance still
  goes green: you do not have to flip maintenance off to deploy.

## Operating it

One command covers every product; the key is resolved from the manifest:

```bash
pnpm maintenance <product-id|--all> <on|off|status> [--env <name>]

pnpm maintenance notes on              # take Notes production down for the public
pnpm maintenance notes off             # bring it back up (deletes the key)
pnpm maintenance notes on --env staging
pnpm run maintenance:status            # every product's current state, one table (--all status)
```

`off` **deletes** the key rather than setting `false`, so "absent = off" is the single source of
truth, matching the fail-open default. `--all` is accepted only with `status`: flipping every
product at once is never intentional.

It wraps `wrangler kv key … --remote` against the `CONTROL_KV` binding in
`workers/api-gateway-worker/wrangler.toml`, defaulting to `--env production`. **`--remote` is
required**: wrangler v4 `kv key` commands default to the local miniflare store, so without it a flip
would silently change only local dev. (`--env local` drops it, so a local flip stays local.) A
deployed environment needs `wrangler login` first.

The command is built by `maintenanceCommand()` (`src/ops.ts`), which holds the per-product key
lookup and is what the unit tests pin.
