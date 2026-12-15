# KV Namespace Setup

KV namespaces are split by concern: one namespace per data class, never several unrelated concerns
sharing one store and told apart only by key prefix. Only `api-gateway-worker` binds KV; notes live
in D1.

**Bindings by name, no ids.** Each `[[kv_namespaces]]` block in a `wrangler.toml` names only its
`binding`. Locally, miniflare creates a namespace per binding name under `.wrangler/state`. On the
first `pnpm run deploy`, `wrangler deploy` provisions each namespace on the account and binds it, so
the repository carries no account's ids and a fork deploys to its own account unchanged.

[`config/kv-namespaces.json`](../config/kv-namespaces.json) is the registry: every binding, its
concern, and the workers that bind it. `pnpm run kv-namespaces:check` holds every `wrangler.toml` to
it, in the pre-push gate and CI ([oracles.md](./oracles.md)).

## Namespaces by concern

| Binding          | Concern                                                                                     | Bound by           |
| ---------------- | ------------------------------------------------------------------------------------------- | ------------------ |
| `PREFERENCES_KV` | User preferences (`prefs:*`): durable per-user data                                         | api-gateway-worker |
| `CONTROL_KV`     | Control plane: the maintenance kill switches (`maintenance:*`) and feature flags (`flag:*`) | api-gateway-worker |
| `RATE_LIMIT_KV`  | Auth-endpoint rate-limit counters                                                           | api-gateway-worker |

Products share these namespaces and isolate at the key level, such as each product's
`maintenanceFlagKey`. The gateway is one trust boundary that binds every product, so a namespace per
product would add bindings and buy no isolation.

## Adding a namespace

1. Add its entry to `config/kv-namespaces.json`: binding, concern and the workers that bind it.
2. Bind it by name in each block of each of those workers' `wrangler.toml`:

   ```toml
   [[kv_namespaces]]                  # local (the top-level block)
   binding = "MY_CACHE_KV"

   [[env.staging.kv_namespaces]]
   binding = "MY_CACHE_KV"

   [[env.production.kv_namespaces]]
   binding = "MY_CACHE_KV"
   ```

3. Type it on the worker's `Env`, and list it in the worker's `vitest.config.ts` under miniflare's
   `kvNamespaces`, so tests get a store.
4. `pnpm run kv-namespaces:check`. The next deploy creates the namespace.

## Reading and changing data

Remote commands use your `wrangler login`. Find the namespace id the deploy created, then pass
`--remote`: wrangler's `kv key` commands default to the local store, so without it a command reads
or changes only local dev.

```bash
pnpm exec wrangler kv namespace list
pnpm exec wrangler kv key list --namespace-id=<id> --remote
pnpm exec wrangler kv key get --namespace-id=<id> --remote "key-name"
```

The maintenance switches in `CONTROL_KV` have their own command, `pnpm run maintenance`
([deployment-guide.md](./deployment-guide.md#maintenance-kill-switch)). Keep a sensitive value out
of KV unless it is encrypted. A KV failure is diagnosed in
[troubleshooting.md](./troubleshooting.md#service-bindings-and-kv).
