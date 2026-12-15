# Deployment guide

Deploying is opt-in: everything else in the repository works without a Cloudflare account. One
command deploys every worker to your account's `workers.dev` subdomain; another makes every push to
`main` do the same.

## Before the first deploy

- `pnpm exec wrangler login` in the dev container (`--callback-host 0.0.0.0` or `--device`; see
  [devcontainer.md](./devcontainer.md#sign-in)). Nothing else holds a Cloudflare credential.
- The account has a workers.dev subdomain. A new account chooses one in the dashboard under
  **Workers & Pages**; the deploy stops and says so when there is none.
- With several accounts on one login, set `CLOUDFLARE_ACCOUNT_ID` to pick one.

## `pnpm run deploy`

```bash
pnpm run deploy                                # production, the default
pnpm run deploy -- --env staging               # the staging workers, side by side
pnpm run deploy -- --owner you@example.com     # name the owner without a prompt
pnpm run deploy -- --bootstrap                 # a fresh first-sign-in link
```

`scripts/deploy/deploy.mjs` runs these steps. Each is idempotent, so a re-run finishes a failed one:

1. **Account.** Reads the account and its workers.dev subdomain from the Cloudflare API and writes
   the subdomain into `packages/product-manifest/src/account.ts` (`WORKERS_DEV_SUBDOMAIN`). It then
   regenerates what derives from the manifest's apexes (`gen:topology`, `gen:public-apps`,
   `gen:spa-headers`). Commit those changes: CI's drift oracles compare against them.
2. **Build.** `turbo run build` over every workspace.
3. **Per worker, in dependency order** (`topoOrder()`: a service binding's target deploys first,
   since Cloudflare rejects a binding to a worker that does not exist yet):
   - remote D1 migrations on a database that already exists;
   - `wrangler deploy --env <env>`, which provisions any D1 database or KV namespace the worker binds
     by name and that does not exist yet. No resource id is committed anywhere;
   - migrations on a database that deploy just created.
4. **Secrets.** Sets each `[secrets] required` name a worker lacks:

   | Secret                                                                        | Value                                                      |
   | ----------------------------------------------------------------------------- | ---------------------------------------------------------- |
   | `GATEWAY_SECRET`, `BETTER_AUTH_SECRET`, `DEBUG_AUTH_TOKEN`, `E2E_TEST_SECRET` | Random, and one value shared by every worker that needs it |
   | `ALLOWED_ORIGINS`                                                             | Derived from the manifest's apexes                         |
   | `NOTES_OWNER_EMAILS`                                                          | Asked for once, or `--owner`                               |

   A generated secret missing on any worker is regenerated on every worker that requires it, so
   `GATEWAY_SECRET` never differs between the gateway and a backend.

5. **First sign-in link**, on the deploy that first sets the owner list or with `--bootstrap`
   ([below](#first-sign-in)).

The Notes app is then at `https://notes-app.<subdomain>.workers.dev`. The gateway and notes-worker
have no public origin: only a service binding reaches them ([SECURITY.md](../SECURITY.md)).

## First sign-in

Notes is invite-only, and a fresh deployment has no email service, so the deploy prints a
single-use link for the owner:

```
https://notes-app.<subdomain>.workers.dev/api/auth/owner-bootstrap?token=…
```

It is valid for 15 minutes and once. The gateway stores only the token's SHA-256 (the
`OWNER_BOOTSTRAP` secret), marks it spent in `CONTROL_KV`, signs in the first owner email and
redirects to `/`. Register a passkey there: it is how you sign in from then on. A lost or expired
link is replaced by `pnpm run deploy -- --bootstrap`.

To let someone else in, an owner invites them through the gateway's `/invitations` routes, or you add
their address to `NOTES_OWNER_EMAILS` (`wrangler secret put NOTES_OWNER_EMAILS --env production` on
the gateway).

## Email

Magic-link sign-in and invitation email need a way to send. Locally, wrangler simulates the
`send_email` binding and logs the path of each message file, which is how the magic link reaches
the dev console. A deployed gateway has no email binding, so email is off until you turn it on:

1. Onboard a domain you control on the same Cloudflare account for email sending (the dashboard's
   **Email** section). The domain's DNS must be on Cloudflare.
2. In `workers/api-gateway-worker/wrangler.toml`, add to the environment you deploy:

   ```toml
   [[env.production.send_email]]
   name = "EMAIL"

   [env.production.vars]
   EMAIL_FROM = "notes@your-domain.example"
   ```

3. `pnpm run deploy`. Magic links and invitations now leave through the binding, which
   authenticates itself, so no API key is involved.

The transport and its call sites are in [email.md](../workers/api-gateway-worker/docs/email.md).

## Deploy on push: `pnpm run deploy:ci`

```bash
pnpm run deploy:ci
```

`scripts/deploy/deploy-ci.mjs` checks `gh auth status`, then prints a Cloudflare API-token page
prefilled with the permissions a deploy needs (Workers Scripts edit, D1 edit, Workers KV edit,
Account Settings read). Create the token and paste it into the hidden prompt of
`gh secret set CLOUDFLARE_API_TOKEN`; the script sets `CLOUDFLARE_ACCOUNT_ID` too. From then on,
`.github/workflows/deploy.yml` runs `pnpm run deploy` each time CI passes on a push to `main`
([CI_CD.md](./CI_CD.md#deploy-on-push)). While either secret is absent the workflow skips.

CI never prompts and never prints a bootstrap link, so run one deploy from a terminal first: it sets
the owner list. To disarm, `gh secret delete CLOUDFLARE_API_TOKEN`.

## Maintenance kill-switch

Each product has a flag in `CONTROL_KV`, named by its manifest's `maintenanceFlagKey`. While it is
on, the gateway answers every API call for that product with `503` and keeps `/health` up; the SPA
shell still loads. Flipping it needs no deploy.

```bash
pnpm run maintenance -- notes on                  # production, the default
pnpm run maintenance -- notes off                 # deletes the key
pnpm run maintenance -- notes on --env staging
pnpm run maintenance:status                       # every product
```

How the gate works: [maintenance-mode.md](../packages/product-manifest/docs/maintenance-mode.md).

## Rotating a secret, removing a deployment

- Rotate with `pnpm exec wrangler secret put <NAME> --env production` on every worker whose
  `[secrets] required` names it. `GATEWAY_SECRET` and `BETTER_AUTH_SECRET` must match across
  workers; rotating `BETTER_AUTH_SECRET` signs everyone out.
- To remove a deployment, delete the workers, D1 databases and KV namespaces in the dashboard. The
  agent guard refuses destructive wrangler commands, so a person does this
  ([agent-safety.md](./agent-safety.md)).

## When a deploy fails

Re-run it: each step skips what is already done. A migration failure stops before that worker
deploys ([d1-migrations.md](./d1-migrations.md)). For the rest, see
[troubleshooting.md](./troubleshooting.md).
